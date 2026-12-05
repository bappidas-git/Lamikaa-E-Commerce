<?php

namespace Database\Seeders;

use App\Models\Order;
use App\Models\Payment;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class PaymentSeeder extends TableSeeder
{
    public function run(): void
    {
        $orderIds = Order::query()->pluck('id')->all();

        foreach ($this->rows('payments') as $row) {
            $orderId = Input::nullableInt($row['orderId'] ?? null);
            if (! in_array($orderId, $orderIds, true)) {
                $this->warn("Skipped payment #{$row['id']}: order #".($row['orderId'] ?? '?').' is not seeded.');

                continue;
            }

            $this->insert(new Payment, $row, [
                'id' => (int) $row['id'],
                'order_id' => $orderId,
                'order_number' => Input::text($row['orderNumber'] ?? ''),
                'user_id' => DbJson::userId($row['userId'] ?? null),
                'amount' => Input::number($row['amount'] ?? 0),
                'currency' => Input::text($row['currency'] ?? null, 'INR'),
                'payment_method' => Input::text($row['paymentMethod'] ?? ''),
                'gateway' => Input::text($row['gateway'] ?? ''),
                'transaction_id' => Input::nullableText($row['transactionId'] ?? null),
                'gateway_order_id' => Input::nullableText($row['gatewayOrderId'] ?? null),
                'status' => Input::text($row['status'] ?? null, 'pending'),
                'store_credit_applied' => Input::number($row['storeCreditApplied'] ?? 0),
                'gateway_response' => Input::objectOrNull($row['gatewayResponse'] ?? null) ?? [],
                'pending_refund' => Input::objectOrNull($row['pendingRefund'] ?? null),
                'refund_amount' => Input::number($row['refundAmount'] ?? 0),
                'refund_reason' => Input::text($row['refundReason'] ?? ''),
                'refunds' => Input::list($row['refunds'] ?? []),
            ]);
        }
    }
}
