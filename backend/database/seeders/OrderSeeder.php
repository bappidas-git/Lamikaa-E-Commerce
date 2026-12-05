<?php

namespace Database\Seeders;

use App\Models\Coupon;
use App\Models\Order;
use App\Models\User;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class OrderSeeder extends TableSeeder
{
    public function run(): void
    {
        $userIds = User::query()->pluck('id')->all();

        foreach ($this->rows('orders') as $row) {
            $userId = DbJson::userId($row['userId'] ?? null);
            if (! in_array($userId, $userIds, true)) {
                $this->warn("Skipped order #{$row['id']}: user #".($row['userId'] ?? '?').' is not seeded.');

                continue;
            }

            $couponCode = Coupon::normalizeCode($row['couponCode'] ?? '');
            $shipping = Input::objectOrNull($row['shippingAddress'] ?? null) ?? [];

            $this->insert(new Order, $row, [
                'id' => (int) $row['id'],
                'order_number' => Input::text($row['orderNumber'] ?? ''),
                'user_id' => $userId,
                'items' => Input::list($row['items'] ?? []),
                'shipping_address' => $shipping,
                'billing_address' => Input::objectOrNull($row['billingAddress'] ?? null) ?? $shipping,
                'subtotal' => Input::number($row['subtotal'] ?? 0),
                'discount_amount' => Input::number($row['discountAmount'] ?? 0),
                'coupon_code' => $couponCode !== '' ? $couponCode : null,
                'coupon_restored' => Input::bool($row['couponRestored'] ?? false),
                'shipping_amount' => Input::number($row['shippingAmount'] ?? 0),
                'tax_amount' => Input::number($row['taxAmount'] ?? 0),
                'cod_fee' => Input::number($row['codFee'] ?? 0),
                'total' => Input::number($row['total'] ?? 0),
                'store_credit_used' => Input::number($row['storeCreditUsed'] ?? 0),
                'store_credit_returned' => Input::bool($row['storeCreditReturned'] ?? false),
                'amount_payable' => Input::number($row['amountPayable'] ?? $row['total'] ?? 0),
                'payment_method' => Input::text($row['paymentMethod'] ?? ''),
                'payment_status' => Input::text($row['paymentStatus'] ?? null, 'pending'),
                'fulfillment_status' => Input::text($row['fulfillmentStatus'] ?? null, 'unfulfilled'),
                'shipping_status' => Input::text($row['shippingStatus'] ?? null, 'pending'),
                'tracking_number' => Input::nullableText($row['trackingNumber'] ?? null),
                'tracking_url' => Input::nullableText($row['trackingUrl'] ?? null),
                'shiprocket_order_id' => Input::nullableText($row['shiprocketOrderId'] ?? null),
                'notes' => Input::text($row['notes'] ?? ''),
                'status_history' => Input::list($row['statusHistory'] ?? []),
                'delivered_at' => Input::date($row['deliveredAt'] ?? null),
                'cancelled_at' => Input::date($row['cancelledAt'] ?? null),
                'cancel_reason' => Input::nullableText($row['cancelReason'] ?? null),
                'recall' => Input::objectOrNull($row['recall'] ?? null),
                'refund_status' => Input::nullableText($row['refundStatus'] ?? null),
                'refund_method' => Input::nullableText($row['refundMethod'] ?? null),
                'pending_refund' => Input::objectOrNull($row['pendingRefund'] ?? null),
                'refunded_amount' => Input::number($row['refundedAmount'] ?? 0),
                'refund_completed_at' => Input::date($row['refundCompletedAt'] ?? null),
            ]);
        }

        // usedCount = orders that still hold the coupon (placement +1, restore −1 — doc 06).
        foreach (Coupon::query()->get() as $coupon) {
            $coupon->used_count = Order::query()
                ->where('coupon_code', $coupon->code)
                ->where('coupon_restored', false)
                ->count();
            $coupon->timestamps = false;
            $coupon->save();
        }
    }
}
