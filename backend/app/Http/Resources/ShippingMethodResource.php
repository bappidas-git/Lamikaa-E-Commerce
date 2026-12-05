<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\ShippingMethod */
class ShippingMethodResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'name' => $this->name,
            'carrier' => $this->carrier ?? '',
            'description' => $this->description ?? '',
            'rateType' => $this->rate_type,
            'flatRate' => (float) $this->flat_rate,
            'freeAbove' => $this->free_above === null ? null : (float) $this->free_above,
            'estimatedDays' => $this->estimated_days ?? '',
            'isActive' => (bool) $this->is_active,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
