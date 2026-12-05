<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Customer (doc 04 §1.4). Never includes `password`.
 *
 * @mixin \App\Models\User
 */
class UserResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'email' => $this->email,
            'firstName' => $this->first_name ?? '',
            'lastName' => $this->last_name ?? '',
            'phone' => $this->phone ?? '',
            'avatar' => $this->avatar,
            'addresses' => $this->addresses ?? [],
            'isActive' => (bool) $this->is_active,
            'storeCredit' => (float) $this->store_credit,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
