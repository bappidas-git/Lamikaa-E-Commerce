<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;

/**
 * Admin order = customer shape + two computed keys taken from the order's
 * user (null if the user no longer exists) — doc 05 §5.
 *
 * @mixin \App\Models\Order
 */
class AdminOrderResource extends OrderResource
{
    public function toArray(Request $request): array
    {
        $user = $this->relationLoaded('user') ? $this->user : $this->user()->first();

        return parent::toArray($request) + [
            'customerEmail' => $user?->email,
            'customerName' => $user ? $user->fullName() : null,
        ];
    }
}
