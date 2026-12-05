<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Coupon */
class CouponResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'code' => $this->code,
            'description' => $this->description ?? '',
            'type' => $this->type,
            'value' => (float) $this->value,
            'minOrderAmount' => (float) $this->min_order_amount,
            'maxDiscount' => $this->max_discount === null ? null : (float) $this->max_discount,
            'usageLimit' => $this->usage_limit === null ? null : (int) $this->usage_limit,
            'usedCount' => (int) $this->used_count,
            'perUserLimit' => $this->per_user_limit === null ? null : (int) $this->per_user_limit,
            'isActive' => (bool) $this->is_active,
            'expiresAt' => $this->expires_at?->toISOString(),
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
