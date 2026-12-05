<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Refund */
class RefundResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'refundNumber' => $this->refund_number,
            'type' => $this->type,
            'orderId' => $this->order_id === null ? null : (int) $this->order_id,
            'orderNumber' => $this->order_number,
            'returnId' => $this->return_id === null ? null : (int) $this->return_id,
            'returnNumber' => $this->return_number,
            'paymentId' => $this->payment_id === null ? null : (int) $this->payment_id,
            'amount' => (float) $this->amount,
            'method' => $this->method,
            'reason' => $this->reason ?? '',
            'reference' => $this->reference,
            'status' => $this->status,
            'couponRestored' => (bool) $this->coupon_restored,
            'initiatedAt' => $this->initiated_at?->toISOString(),
            'settledAt' => $this->settled_at?->toISOString(),
            'by' => $this->actor,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
