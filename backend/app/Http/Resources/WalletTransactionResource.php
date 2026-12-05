<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\WalletTransaction */
class WalletTransactionResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'userId' => (int) $this->user_id,
            'type' => $this->type,
            'amount' => (float) $this->amount,
            'reason' => $this->reason ?? '',
            'orderId' => $this->order_id === null ? null : (int) $this->order_id,
            'orderNumber' => $this->order_number,
            'refundId' => $this->refund_id === null ? null : (int) $this->refund_id,
            'refundNumber' => $this->refund_number,
            'balanceBefore' => (float) $this->balance_before,
            'balanceAfter' => (float) $this->balance_after,
            'createdAt' => $this->created_at?->toISOString(),
        ];
    }
}
