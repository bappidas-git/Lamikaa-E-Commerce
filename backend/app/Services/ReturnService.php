<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\OrderReturn;
use App\Models\Payment;
use App\Support\Identifier;
use App\Support\Input;
use App\Support\Money;
use App\Support\Timeline;
use Illuminate\Support\Facades\DB;

/**
 * Returns (doc 06 §7).
 */
class ReturnService
{
    public const STATUSES = ['requested', 'approved', 'pickup_scheduled', 'in_transit', 'received', 'refunded', 'rejected'];
    public const REASONS = ['defective', 'wrong_item', 'not_as_described', 'size_issue', 'changed_mind', 'other'];
    public const CUSTOMER_METHODS = ['original_payment', 'store_credit'];

    public function __construct(
        private readonly RefundService $refunds,
        private readonly CouponService $coupons,
        private readonly StockService $stock,
        private readonly WalletService $wallet,
    ) {
    }

    /**
     * §7.1 — create a return. $customerId set = customer path (POST /returns);
     * null = admin path (POST /admin/returns).
     */
    public function create(array $input, string $actor, ?int $customerId = null): OrderReturn
    {
        $byCustomer = $customerId !== null;

        return DB::transaction(function () use ($input, $actor, $customerId, $byCustomer) {
            $query = Order::query()->lockForUpdate();
            if (isset($input['orderId']) && is_numeric($input['orderId'])) {
                $query->whereKey((int) $input['orderId']);
            } else {
                $query->where('order_number', (string) ($input['orderNumber'] ?? ''));
            }
            if ($byCustomer) {
                $query->where('user_id', $customerId);
            }
            $order = $query->firstOrFail();

            if ($order->fulfillment_status === 'cancelled') {
                throw new BusinessRuleException('This order was cancelled, so it cannot be returned.');
            }

            if ($byCustomer) {
                if ($order->shipping_status !== 'delivered') {
                    throw new BusinessRuleException('This order has not been delivered yet.');
                }
                $from = $order->delivered_at ?? $order->updated_at;
                if ($from === null || $from->copy()->addDays((int) config('store.return_window_days', 7))->isPast()) {
                    throw new BusinessRuleException('The return window for this order has closed.');
                }
            }

            $method = (string) ($input['refundMethod'] ?? 'original_payment');
            $allowedMethods = $byCustomer ? self::CUSTOMER_METHODS : RefundService::METHODS;
            if (! in_array($method, $allowedMethods, true)) {
                throw new BusinessRuleException('Please choose a valid refund method.');
            }

            // Quantities already on other (non-rejected) returns of this order.
            $taken = [];
            $others = OrderReturn::query()->where('order_id', $order->id)->where('status', '!=', 'rejected')->get();
            foreach ($others as $other) {
                foreach ($other->items ?? [] as $line) {
                    $key = $this->lineKey($line['productId'] ?? null, $line['variantId'] ?? null);
                    $taken[$key] = ($taken[$key] ?? 0) + (int) ($line['quantity'] ?? 0);
                }
            }

            $orderLines = [];
            foreach ($order->items ?? [] as $line) {
                $key = $this->lineKey($line['productId'] ?? null, $line['variantId'] ?? null);
                if (! isset($orderLines[$key])) {
                    $orderLines[$key] = $line + ['__ordered' => 0];
                }
                $orderLines[$key]['__ordered'] += (int) ($line['quantity'] ?? 0);
            }

            $items = [];
            $gross = 0.0;
            $requested = [];
            foreach (array_values($input['items']) as $item) {
                $key = $this->lineKey($item['productId'] ?? null, $item['variantId'] ?? null);
                $line = $orderLines[$key] ?? null;
                $label = $line['name'] ?? (is_string($item['name'] ?? null) && $item['name'] !== '' ? $item['name'] : 'This item');

                if ($line === null) {
                    throw new BusinessRuleException("{$label} is not on this order.");
                }

                $quantity = (int) $item['quantity'];
                $requested[$key] = ($requested[$key] ?? 0) + $quantity;
                $returnable = max(0, $line['__ordered'] - ($taken[$key] ?? 0));
                if ($requested[$key] > $returnable) {
                    throw new BusinessRuleException(
                        $returnable === 0
                            ? "{$label} has already been returned."
                            : "Only {$returnable} of {$label} can still be returned."
                    );
                }

                $price = (float) ($line['price'] ?? 0);
                $entry = [
                    'productId' => $line['productId'] ?? null,
                    'variantId' => $line['variantId'] ?? null,
                    'name' => $line['name'] ?? '',
                    'sku' => $line['sku'] ?? '',
                    'price' => $price,
                    'quantity' => $quantity,
                    'subtotal' => Money::round2($price * $quantity),
                ];
                if (array_key_exists('image', $line)) {
                    $entry['image'] = $line['image'];
                }
                $items[] = $entry;
                $gross += $price * $quantity;
            }

            $refundAmount = $this->refundAmount($order, $gross);
            $reason = (string) $input['reason'];

            return OrderReturn::query()->create([
                'return_number' => Identifier::reference('RET', 'returns', 'return_number'),
                'order_id' => $order->id,
                'order_number' => $order->order_number,
                'user_id' => $order->user_id,
                'items' => $items,
                'reason' => $reason,
                'reason_details' => is_string($input['reasonDetails'] ?? null) ? $input['reasonDetails'] : '',
                'status' => 'requested',
                'refund_status' => 'pending',
                'refund_method' => $method,
                'refund_amount' => $refundAmount,
                'deduction_amount' => 0,
                'restocked' => false,
                'store_credit_credited' => false,
                'return_tracking_number' => null,
                'return_tracking_url' => null,
                'return_carrier' => null,
                'pickup_scheduled_at' => null,
                'images' => [],
                'notes' => '',
                'status_history' => [Timeline::entry(
                    $byCustomer ? 'Return requested' : 'Return created',
                    'Reason: '.$reason,
                    $actor
                )],
            ])->fresh();
        });
    }

    /** §7.2 — refund amount from the order's own line prices. */
    public function refundAmount(Order $order, float $gross): float
    {
        $gross = Money::round2($gross);
        $subtotal = (float) $order->subtotal;
        $discount = (float) $order->discount_amount;

        $discountShare = ($subtotal > 0 && $discount > 0)
            ? min($gross, Money::whole($gross / $subtotal * $discount))
            : 0;

        return Money::round2(max(0, $gross - $discountShare));
    }

    /** PATCH /admin/returns/{id} — doc 05 §6, doc 06 §7.3–7.4. */
    public function update(int $returnId, array $input, string $actor): OrderReturn
    {
        return DB::transaction(function () use ($returnId, $input, $actor) {
            $return = OrderReturn::query()->lockForUpdate()->findOrFail($returnId);

            if (in_array($return->status, ['refunded', 'rejected'], true)) {
                throw new BusinessRuleException('This return is already '.$return->status.' and can no longer be changed.');
            }

            $changed = false;

            if (array_key_exists('status', $input)) {
                $return->status = (string) $input['status'];
                $changed = true;
            }
            if (array_key_exists('refundStatus', $input)) {
                $return->refund_status = (string) $input['refundStatus'];
                $changed = true;
            }
            if (array_key_exists('refundMethod', $input)) {
                $return->refund_method = (string) $input['refundMethod'];
                $changed = true;
            }
            if (array_key_exists('deductionAmount', $input)) {
                $return->deduction_amount = Money::round2(Input::number($input['deductionAmount']));
                $changed = true;
            }
            foreach ([
                'notes' => 'notes',
                'rejectReason' => 'reject_reason',
                'returnTrackingNumber' => 'return_tracking_number',
                'returnTrackingUrl' => 'return_tracking_url',
                'returnCarrier' => 'return_carrier',
            ] as $key => $column) {
                if (array_key_exists($key, $input)) {
                    $value = $input[$key];
                    $return->{$column} = $column === 'notes'
                        ? (is_string($value) ? $value : '')
                        : (is_string($value) || is_numeric($value) ? (string) $value : null);
                    $changed = true;
                }
            }
            if (array_key_exists('pickupScheduledAt', $input)) {
                $return->pickup_scheduled_at = Input::date($input['pickupScheduledAt']);
                $changed = true;
            }

            $event = is_array($input['event'] ?? null) ? $input['event'] : null;
            if ($event !== null && is_string($event['action'] ?? null) && trim($event['action']) !== '') {
                $return->addEvents(Timeline::entry(
                    $event['action'],
                    is_string($event['note'] ?? null) ? $event['note'] : null,
                    $actor
                ));
                $changed = true;
            }

            if (! $changed) {
                throw new BusinessRuleException('Nothing to update.');
            }

            $wantsRefund = $return->status === 'refunded' || ($input['refundStatus'] ?? null) === 'processed';
            $alreadyProcessed = $return->getOriginal('refund_status') === 'processed';

            if ($wantsRefund && ! $alreadyProcessed) {
                $this->refundCascade($return, (bool) ($input['restock'] ?? false), $actor);
            } else {
                $return->save();
            }

            return $return->fresh();
        });
    }

    /** §7.4 — runs once per return, inside the caller's transaction. */
    private function refundCascade(OrderReturn $return, bool $restock, string $actor): void
    {
        $refundAmount = (float) $return->refund_amount;
        $deduction = (float) $return->deduction_amount;
        if ($deduction < 0 || $deduction > $refundAmount + 0.001) {
            throw new BusinessRuleException('The deduction must be between ₹0 and the refund amount.');
        }
        $payable = Money::round2(max(0, $refundAmount - $deduction));
        $reason = 'Return '.$return->return_number;

        $order = Order::query()->lockForUpdate()->find($return->order_id);
        $payment = $order ? Payment::query()->where('order_id', $order->id)->lockForUpdate()->first() : null;

        // 1. Payment.
        $newPaymentStatus = 'refunded';
        if ($payment) {
            if ($payable > 0) {
                $this->refunds->bookPaymentRefund($payment, $payable, $reason, $actor);
            }
            $newPaymentStatus = $payment->isFullyRefunded() ? 'refunded' : 'partially_refunded';
        }

        // 2. Coupon — only when this one return covers every unit of the order.
        $couponEvent = null;
        if ($order) {
            $returnedUnits = array_sum(array_map(fn ($i) => (int) ($i['quantity'] ?? 0), $return->items ?? []));
            $orderedUnits = array_sum(array_map(fn ($i) => (int) ($i['quantity'] ?? 0), $order->items ?? []));
            if ($orderedUnits > 0 && $returnedUnits >= $orderedUnits) {
                $couponEvent = $this->coupons->restoreForOrder($order, $actor);
            }
        }

        // 3. Order.
        if ($order) {
            $order->payment_status = $newPaymentStatus;
            $order->fulfillment_status = 'returned';
            $events = [];
            if ($couponEvent) {
                $events[] = $couponEvent;
            }
            $events[] = Timeline::entry(
                'Return refund processed ('.$return->return_number.')',
                Money::format($payable).' refunded',
                $actor
            );
            $order->addEvents(...$events);
            $order->save();
        }

        // 4. Ledger.
        $row = $this->refunds->ledger([
            'type' => 'return_refund',
            'order_id' => $return->order_id,
            'order_number' => $return->order_number,
            'return_id' => $return->id,
            'return_number' => $return->return_number,
            'payment_id' => $payment?->id,
            'amount' => $payable,
            'method' => $return->refund_method,
            'reason' => $reason,
            'status' => 'completed',
            'coupon_restored' => (bool) ($order?->coupon_restored),
            'settled_at' => now(),
            'actor' => $actor,
        ]);

        // 5. Store credit.
        if ($return->refund_method === 'store_credit' && $payable > 0 && ! $return->store_credit_credited && $return->user_id) {
            $this->wallet->credit($return->user_id, $payable, 'Refund for return '.$return->return_number, [
                'orderId' => $return->order_id,
                'orderNumber' => $return->order_number,
                'refundId' => $row->id,
                'refundNumber' => $row->refund_number,
            ]);
            $return->store_credit_credited = true;
        }

        // 6. Restock.
        if ($restock && ! $return->restocked) {
            $this->stock->restock($return->items ?? []);
            $return->restocked = true;
        }

        $return->refund_status = 'processed';
        $return->save();
    }

    private function lineKey(mixed $productId, mixed $variantId): string
    {
        $variant = ($variantId === null || $variantId === '') ? '' : (string) $variantId;

        return ((int) $productId).'|'.$variant;
    }
}
