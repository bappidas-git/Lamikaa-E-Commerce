<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Refund;
use App\Support\Identifier;
use App\Support\Money;
use App\Support\Timeline;
use Illuminate\Support\Facades\DB;

/**
 * Refunds on an order (doc 06 §6): initiate → complete | fail, plus the
 * immediately-settled direct refund from the Payments screen and the shared
 * "book a payment refund" helper.
 */
class RefundService
{
    public const METHODS = ['original_payment', 'store_credit', 'bank_transfer', 'upi'];

    public function __construct(private readonly WalletService $wallet)
    {
    }

    /** §6.1 — POST /admin/orders/{id}/refund/initiate */
    public function initiate(int $orderId, array $input, string $actor): Order
    {
        return DB::transaction(function () use ($orderId, $input, $actor) {
            $order = Order::query()->lockForUpdate()->findOrFail($orderId);
            $payment = Payment::query()->where('order_id', $order->id)->lockForUpdate()->first();

            $amount = Money::round2((float) ($input['amount'] ?? 0));
            $method = (string) ($input['method'] ?? '');
            $reason = trim((string) ($input['reason'] ?? ''));
            $reference = isset($input['reference']) && $input['reference'] !== '' ? (string) $input['reference'] : null;

            if (! in_array($method, self::METHODS, true)) {
                throw new BusinessRuleException('Please choose how the refund will be paid.');
            }
            if ($amount <= 0) {
                throw new BusinessRuleException('The refund amount must be more than zero.');
            }
            if (! $payment || ! in_array($payment->status, ['captured', 'partially_refunded'], true)) {
                throw new BusinessRuleException('Nothing has been captured for this order');
            }
            if ($amount > $payment->remaining() + 0.001) {
                throw new BusinessRuleException('Refund exceeds the remaining '.Money::format($payment->remaining()));
            }
            if ($order->refund_status === 'processing') {
                throw new BusinessRuleException('A refund is already in progress for this order.');
            }

            $now = now()->toISOString();
            $reasonText = $reason !== '' ? $reason : 'Refund';

            $order->refund_status = 'processing';
            $order->refund_method = $method;
            $order->pending_refund = [
                'amount' => $amount,
                'method' => $method,
                'reason' => $reasonText,
                'reference' => $reference,
                'initiatedAt' => $now,
                'by' => $actor,
            ];
            $order->addEvents(Timeline::entry(
                'Refund initiated',
                Money::format($amount).' via '.Money::methodLabel($method)
                    .($reference ? ' · ref '.$reference : '').' — settlement pending',
                $actor
            ));
            $order->save();

            $payment->status = 'refund_pending';
            $payment->pending_refund = [
                'amount' => $amount,
                'method' => $method,
                'reason' => $reasonText,
                'initiatedAt' => $now,
                'by' => $actor,
            ];
            $payment->save();

            $this->ledger([
                'type' => 'order_refund',
                'order_id' => $order->id,
                'order_number' => $order->order_number,
                'payment_id' => $payment->id,
                'amount' => $amount,
                'method' => $method,
                'reason' => $reasonText,
                'reference' => $reference,
                'status' => 'pending',
                'coupon_restored' => (bool) $order->coupon_restored,
                'actor' => $actor,
            ]);

            return $order->fresh();
        });
    }

    /** §6.2 — POST /admin/orders/{id}/refund/complete */
    public function complete(int $orderId, string $actor): Order
    {
        return DB::transaction(function () use ($orderId, $actor) {
            $order = Order::query()->lockForUpdate()->findOrFail($orderId);
            $pending = $order->pending_refund;

            if (! is_array($pending) || $order->refund_status !== 'processing') {
                throw new BusinessRuleException('There is no pending refund on this order.');
            }

            $payment = Payment::query()->where('order_id', $order->id)->lockForUpdate()->first();

            $amt = Money::round2((float) ($pending['amount'] ?? 0));
            $method = (string) ($pending['method'] ?? $order->refund_method ?? 'original_payment');
            $settle = 0.0;

            if ($payment) {
                $settle = Money::round2(min($amt, $payment->remaining()));
                if ($settle > 0) {
                    $reason = trim((string) ($pending['reason'] ?? ''));
                    $this->bookPaymentRefund($payment, $settle, $reason !== '' ? $reason : 'Refund completed', $actor);
                }
            }

            $order->refund_status = 'completed';
            $order->payment_status = (! $payment || $payment->isFullyRefunded()) ? 'refunded' : 'partially_refunded';
            $order->refunded_amount = Money::round2((float) $order->refunded_amount + $amt);
            $order->refund_completed_at = now();
            $order->pending_refund = null;
            $order->addEvents(Timeline::entry(
                'Refund completed',
                Money::format($amt).' via '.Money::methodLabel($method).' settled to customer',
                $actor
            ));
            $order->save();

            $row = Refund::query()->where('order_id', $order->id)->where('status', 'pending')
                ->orderByDesc('id')->lockForUpdate()->first();
            if ($row) {
                $row->status = 'completed';
                $row->amount = $amt;
                $row->settled_at = now();
                $row->save();
            }

            if ($method === 'store_credit' && $settle > 0) {
                $this->wallet->credit($order->user_id, $settle, 'Refund for order '.$order->order_number, [
                    'orderId' => $order->id,
                    'orderNumber' => $order->order_number,
                    'refundId' => $row?->id,
                    'refundNumber' => $row?->refund_number,
                ]);
            }

            return $order->fresh();
        });
    }

    /** §6.3 — POST /admin/orders/{id}/refund/fail */
    public function fail(int $orderId, ?string $note, string $actor): Order
    {
        return DB::transaction(function () use ($orderId, $note, $actor) {
            $order = Order::query()->lockForUpdate()->findOrFail($orderId);

            if (! is_array($order->pending_refund) || $order->refund_status !== 'processing') {
                throw new BusinessRuleException('There is no pending refund on this order.');
            }

            // pendingRefund is kept so the admin can see what failed.
            $order->refund_status = 'failed';
            $note = trim((string) $note);
            $order->addEvents(Timeline::entry(
                'Refund failed',
                $note !== '' ? $note : 'Settlement failed — re-initiate the refund',
                $actor
            ));
            $order->save();

            $payment = Payment::query()->where('order_id', $order->id)->lockForUpdate()->first();
            if ($payment && $payment->status === 'refund_pending') {
                $payment->status = (float) $payment->refund_amount > 0 ? 'partially_refunded' : 'captured';
                $payment->pending_refund = null;
                $payment->save();
            }

            $row = Refund::query()->where('order_id', $order->id)->where('status', 'pending')
                ->orderByDesc('id')->lockForUpdate()->first();
            if ($row) {
                $row->status = 'failed';
                $row->save();
            }

            return $order->fresh();
        });
    }

    /** §6.4 — POST /admin/payments/{id}/refund (immediately settled). */
    public function direct(int $paymentId, float $amount, ?string $reason, string $actor): Payment
    {
        return DB::transaction(function () use ($paymentId, $amount, $reason, $actor) {
            $payment = Payment::query()->lockForUpdate()->findOrFail($paymentId);
            $amount = Money::round2($amount);
            $reason = trim((string) $reason);

            if ($amount <= 0) {
                throw new BusinessRuleException('The refund amount must be more than zero.');
            }
            if (! in_array($payment->status, ['captured', 'partially_refunded'], true)) {
                throw new BusinessRuleException('Nothing has been captured for this order');
            }
            if ($amount > $payment->remaining() + 0.001) {
                throw new BusinessRuleException('Refund exceeds the remaining '.Money::format($payment->remaining()));
            }

            $this->bookPaymentRefund($payment, $amount, $reason, $actor);

            $order = Order::query()->lockForUpdate()->find($payment->order_id);
            if ($order) {
                $order->payment_status = $payment->isFullyRefunded() ? 'refunded' : 'partially_refunded';
                $order->addEvents(Timeline::entry('Refund issued ('.Money::format($amount).')', $reason, $actor));
                $order->save();
            }

            $this->ledger([
                'type' => 'payment_refund',
                'order_id' => $payment->order_id,
                'order_number' => $payment->order_number,
                'payment_id' => $payment->id,
                'amount' => $amount,
                'method' => 'original_payment',
                'reason' => $reason !== '' ? $reason : 'Refund',
                'status' => 'completed',
                'coupon_restored' => (bool) ($order?->coupon_restored),
                'settled_at' => now(),
                'actor' => $actor,
            ]);

            return $payment->fresh();
        });
    }

    /**
     * §6.5 — "Book a payment refund" (shared helper). The caller holds the row lock.
     */
    public function bookPaymentRefund(Payment $payment, float $amount, string $reason, string $actor): void
    {
        $amount = Money::round2($amount);

        $payment->refund_amount = Money::round2((float) $payment->refund_amount + $amount);
        $payment->status = $payment->isFullyRefunded() ? 'refunded' : 'partially_refunded';
        if (trim($reason) !== '') {
            $payment->refund_reason = $reason;
        }

        $refunds = $payment->refunds ?? [];
        $refunds[] = [
            'id' => Identifier::paymentRefundId(),
            'amount' => $amount,
            'reason' => $reason,
            'at' => now()->toISOString(),
            'by' => $actor,
        ];
        $payment->refunds = $refunds;
        $payment->pending_refund = null;
        $payment->save();
    }

    /** Insert a refund-ledger row with a fresh REF-YYYYMMDD-XXXX number. */
    public function ledger(array $attributes): Refund
    {
        return Refund::query()->create($attributes + [
            'refund_number' => Identifier::reference('REF', 'refunds', 'refund_number'),
            'initiated_at' => now(),
        ]);
    }
}
