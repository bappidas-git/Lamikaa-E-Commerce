<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\Payment;
use App\Support\Money;
use App\Support\Timeline;
use Illuminate\Support\Facades\DB;

/**
 * Cancelling an order (doc 06 §5). One service for both
 * POST /orders/{id}/cancel (customer) and POST /admin/orders/{id}/cancel (admin).
 */
class OrderCancellationService
{
    public function __construct(
        private readonly RefundService $refunds,
        private readonly CouponService $coupons,
        private readonly StockService $stock,
        private readonly WalletService $wallet,
    ) {
    }

    /**
     * @param  array{reason?: mixed, restock?: mixed, refund?: mixed, recall?: mixed}  $options
     * @param  bool  $byAdmin  false on the customer path
     * @param  int|null  $customerId  when set, the order must belong to this user (404 otherwise)
     */
    public function cancel(int $orderId, array $options, string $actor, bool $byAdmin, ?int $customerId = null): Order
    {
        return DB::transaction(function () use ($orderId, $options, $actor, $byAdmin, $customerId) {
            $query = Order::query()->lockForUpdate();
            if ($customerId !== null) {
                $query->where('user_id', $customerId);
            }
            $order = $query->findOrFail($orderId);

            // 5.1 — who may cancel what.
            if ($order->fulfillment_status === 'cancelled') {
                throw new BusinessRuleException('This order has already been cancelled.', 409);
            }
            if ($order->fulfillment_status === 'returned') {
                throw new BusinessRuleException('This order has already been returned.', 409);
            }
            if ($order->shipping_status === 'delivered') {
                throw new BusinessRuleException('A delivered order is handled through Returns.');
            }
            if (! $byAdmin && ($order->fulfillment_status !== 'unfulfilled' || $order->shipping_status !== 'pending')) {
                throw new BusinessRuleException('This order has already shipped and can no longer be cancelled.');
            }

            $reason = trim((string) ($options['reason'] ?? ''));
            $restock = $byAdmin ? (bool) ($options['restock'] ?? false) : true;
            $refundBody = is_array($options['refund'] ?? null) ? $options['refund'] : [];
            $recallBody = is_array($options['recall'] ?? null) ? $options['recall'] : [];
            $withRecall = $byAdmin && $order->shipping_status === 'shipped';

            $payment = Payment::query()->where('order_id', $order->id)->lockForUpdate()->first();

            // 5.2 — decide from the order's own state.
            $external = (float) $order->amount_payable;
            $captured = in_array($order->payment_status, ['paid', 'partially_refunded'], true);
            $online = ! in_array($order->payment_method, ['cod', 'store_credit'], true);
            $path = $external > 0 ? ($captured ? 'refund' : 'void') : 'none';

            $events = [];

            // 1. Cancel.
            $order->fulfillment_status = 'cancelled';
            $order->cancel_reason = $reason !== '' ? $reason : null;
            $order->cancelled_at = now();
            $events[] = Timeline::entry('Order cancelled', $reason, $actor);

            // 2. Recall (admin, parcel had shipped).
            if ($withRecall) {
                $trackingNumber = $this->stringOrNull($recallBody['trackingNumber'] ?? null);
                $order->recall = [
                    'trackingNumber' => $trackingNumber,
                    'trackingUrl' => $this->stringOrNull($recallBody['trackingUrl'] ?? null),
                    'carrier' => $this->stringOrNull($recallBody['carrier'] ?? null),
                    'scheduledAt' => now()->toISOString(),
                    'by' => $actor,
                ];
                $order->shipping_status = 'recalled';
                $events[] = Timeline::entry(
                    'Shipment recall initiated',
                    $trackingNumber ? 'Return tracking '.$trackingNumber : 'Parcel recalled to warehouse',
                    $actor
                );
            }

            $refundMethod = null;
            $refundAmount = 0.0;
            $refundReference = null;
            $refundReason = $reason !== '' ? $reason : 'Order cancelled';

            if ($path === 'refund') {
                // 3a. Refund path — initiated now, settled later through §6.2.
                $refundMethod = (is_string($refundBody['method'] ?? null) && in_array($refundBody['method'], RefundService::METHODS, true))
                    ? $refundBody['method']
                    : ($online ? 'original_payment' : 'bank_transfer');
                $bodyAmount = is_numeric($refundBody['amount'] ?? null) ? (float) $refundBody['amount'] : 0.0;
                $refundAmount = Money::round2($bodyAmount > 0 ? $bodyAmount : max(0, $external - (float) $order->refunded_amount));
                $refundReference = $this->stringOrNull($refundBody['reference'] ?? null);
                $now = now()->toISOString();

                $order->refund_status = 'processing';
                $order->refund_method = $refundMethod;
                $order->pending_refund = [
                    'amount' => $refundAmount,
                    'method' => $refundMethod,
                    'reason' => $refundReason,
                    'reference' => $refundReference,
                    'initiatedAt' => $now,
                    'by' => $actor,
                ];
                $events[] = Timeline::entry(
                    'Refund initiated',
                    Money::format($refundAmount).' via '.Money::methodLabel($refundMethod).' — settlement pending',
                    $actor
                );

                if ($payment && in_array($payment->status, ['captured', 'partially_refunded'], true)) {
                    $payment->status = 'refund_pending';
                    $payment->pending_refund = [
                        'amount' => $refundAmount,
                        'method' => $refundMethod,
                        'reason' => $refundReason,
                        'initiatedAt' => $now,
                        'by' => $actor,
                    ];
                    $payment->save();
                }
            } elseif ($path === 'void') {
                // 3b. Void path.
                $order->payment_status = 'voided';
                $events[] = Timeline::entry(
                    'Payment voided',
                    $order->payment_method === 'cod' ? 'Cash on delivery not collected' : 'No captured payment to refund',
                    $actor
                );
                if ($payment && $payment->status === 'pending') {
                    $payment->status = 'voided';
                    $payment->refund_reason = $refundReason;
                    $payment->save();
                }
            }

            // 4. Store credit.
            if ((float) $order->store_credit_used > 0 && ! $order->store_credit_returned) {
                $spent = $this->wallet->debitedForOrder($order->user_id, $order->id);
                if ($spent > 0) {
                    $creditReason = 'Store credit returned — '.$order->order_number.' cancelled';
                    $this->wallet->credit($order->user_id, $spent, $creditReason, [
                        'orderId' => $order->id,
                        'orderNumber' => $order->order_number,
                    ]);
                    $order->store_credit_returned = true;
                    $events[] = Timeline::entry(
                        'Store credit returned',
                        Money::format($spent).' added back to your wallet',
                        $actor
                    );

                    if ($payment && $payment->payment_method === 'store_credit'
                        && in_array($payment->status, ['captured', 'partially_refunded'], true)) {
                        $this->refunds->bookPaymentRefund($payment, $spent, $creditReason, $actor);
                    }
                }
            }

            // 5. Coupon.
            $couponEvent = $this->coupons->restoreForOrder($order, $actor);
            if ($couponEvent) {
                $events[] = $couponEvent;
            }

            // 6. Timeline + save.
            $order->addEvents(...$events);
            $order->save();

            // 7. Restock.
            if ($restock) {
                $this->stock->restock($order->items ?? []);
            }

            // 8. Ledger (refund path only).
            if ($path === 'refund') {
                $this->refunds->ledger([
                    'type' => $withRecall ? 'recall_refund' : 'order_cancellation',
                    'order_id' => $order->id,
                    'order_number' => $order->order_number,
                    'payment_id' => $payment?->id,
                    'amount' => $refundAmount,
                    'method' => $refundMethod,
                    'reason' => $refundReason,
                    'reference' => $refundReference,
                    'status' => 'pending',
                    'coupon_restored' => (bool) $order->coupon_restored,
                    'actor' => $actor,
                ]);
            }

            return $order->fresh();
        });
    }

    private function stringOrNull(mixed $value): ?string
    {
        if (! is_string($value) && ! is_numeric($value)) {
            return null;
        }
        $value = trim((string) $value);

        return $value === '' ? null : $value;
    }
}
