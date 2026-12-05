<?php

namespace Database\Seeders;

use App\Models\Refund;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class RefundSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('refunds') as $row) {
            $this->insert(new Refund, $row, [
                'id' => (int) $row['id'],
                'refund_number' => Input::text($row['refundNumber'] ?? ''),
                'type' => Input::text($row['type'] ?? ''),
                'order_id' => Input::nullableInt($row['orderId'] ?? null),
                'order_number' => Input::nullableText($row['orderNumber'] ?? null),
                'return_id' => Input::nullableInt($row['returnId'] ?? null),
                'return_number' => Input::nullableText($row['returnNumber'] ?? null),
                'payment_id' => Input::nullableInt($row['paymentId'] ?? null),
                'amount' => Input::number($row['amount'] ?? 0),
                'method' => Input::text($row['method'] ?? ''),
                'reason' => Input::text($row['reason'] ?? ''),
                'reference' => Input::nullableText($row['reference'] ?? null),
                'status' => Input::text($row['status'] ?? null, 'pending'),
                'coupon_restored' => Input::bool($row['couponRestored'] ?? false),
                'initiated_at' => Input::date($row['initiatedAt'] ?? null) ?? Input::date($row['createdAt'] ?? null) ?? now(),
                'settled_at' => Input::date($row['settledAt'] ?? null),
                'actor' => Input::text($row['by'] ?? ''),
            ]);
        }
    }
}
