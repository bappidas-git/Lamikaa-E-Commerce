<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\OrderReturn */
class ReturnResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'returnNumber' => $this->return_number,
            'orderId' => (int) $this->order_id,
            'orderNumber' => $this->order_number,
            'userId' => $this->user_id === null ? null : (int) $this->user_id,
            'items' => $this->items ?? [],
            'reason' => $this->reason,
            'reasonDetails' => $this->reason_details ?? '',
            'status' => $this->status,
            'refundStatus' => $this->refund_status,
            'refundMethod' => $this->refund_method,
            'refundAmount' => (float) $this->refund_amount,
            'deductionAmount' => (float) $this->deduction_amount,
            'restocked' => (bool) $this->restocked,
            'storeCreditCredited' => (bool) $this->store_credit_credited,
            'returnTrackingNumber' => $this->return_tracking_number,
            'returnTrackingUrl' => $this->return_tracking_url,
            'returnCarrier' => $this->return_carrier,
            'pickupScheduledAt' => $this->pickup_scheduled_at?->toISOString(),
            'rejectReason' => $this->reject_reason,
            'images' => $this->images ?? [],
            'notes' => $this->notes ?? '',
            'statusHistory' => $this->status_history ?? [],
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
