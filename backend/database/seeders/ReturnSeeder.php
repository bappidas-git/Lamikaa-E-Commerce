<?php

namespace Database\Seeders;

use App\Models\Order;
use App\Models\OrderReturn;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class ReturnSeeder extends TableSeeder
{
    public function run(): void
    {
        $orderIds = Order::query()->pluck('id')->all();

        foreach ($this->rows('returns') as $row) {
            $orderId = Input::nullableInt($row['orderId'] ?? null);
            if (! in_array($orderId, $orderIds, true)) {
                $this->warn("Skipped return #{$row['id']}: order #".($row['orderId'] ?? '?').' is not seeded.');

                continue;
            }

            $this->insert(new OrderReturn, $row, [
                'id' => (int) $row['id'],
                'return_number' => Input::text($row['returnNumber'] ?? ''),
                'order_id' => $orderId,
                'order_number' => Input::text($row['orderNumber'] ?? ''),
                'user_id' => DbJson::userId($row['userId'] ?? null),
                'items' => Input::list($row['items'] ?? []),
                'reason' => Input::text($row['reason'] ?? ''),
                'reason_details' => Input::text($row['reasonDetails'] ?? ''),
                'status' => Input::text($row['status'] ?? null, 'requested'),
                'refund_status' => Input::text($row['refundStatus'] ?? null, 'pending'),
                'refund_method' => Input::text($row['refundMethod'] ?? null, 'original_payment'),
                'refund_amount' => Input::number($row['refundAmount'] ?? 0),
                'deduction_amount' => Input::number($row['deductionAmount'] ?? 0),
                'restocked' => Input::bool($row['restocked'] ?? false),
                'store_credit_credited' => Input::bool($row['storeCreditCredited'] ?? false),
                'return_tracking_number' => Input::nullableText($row['returnTrackingNumber'] ?? null),
                'return_tracking_url' => Input::nullableText($row['returnTrackingUrl'] ?? null),
                'return_carrier' => Input::nullableText($row['returnCarrier'] ?? null),
                'pickup_scheduled_at' => Input::date($row['pickupScheduledAt'] ?? null),
                'reject_reason' => Input::nullableText($row['rejectReason'] ?? null),
                'images' => Input::list($row['images'] ?? []),
                'notes' => Input::text($row['notes'] ?? ''),
                'status_history' => Input::list($row['statusHistory'] ?? []),
            ]);
        }
    }
}
