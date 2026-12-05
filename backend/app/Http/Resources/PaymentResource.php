<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Payment */
class PaymentResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'orderId' => (int) $this->order_id,
            'orderNumber' => $this->order_number,
            'userId' => $this->user_id === null ? null : (int) $this->user_id,
            'amount' => (float) $this->amount,
            'currency' => $this->currency ?? 'INR',
            'paymentMethod' => $this->payment_method,
            'gateway' => $this->gateway,
            'transactionId' => $this->transaction_id,
            'gatewayOrderId' => $this->gateway_order_id,
            'status' => $this->status,
            'storeCreditApplied' => (float) $this->store_credit_applied,
            // An object — an empty one must print as {} (doc 02 §7).
            'gatewayResponse' => (object) ($this->gateway_response ?? []),
            'pendingRefund' => $this->pending_refund,
            'refundAmount' => (float) $this->refund_amount,
            'refundReason' => $this->refund_reason ?? '',
            'refunds' => $this->refunds ?? [],
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
