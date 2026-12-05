<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/** @mixin \App\Models\Review */
class ReviewResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => (int) $this->id,
            'productId' => (int) $this->product_id,
            'userId' => $this->user_id === null ? null : (int) $this->user_id,
            'userName' => $this->user_name,
            'rating' => (int) $this->rating,
            'title' => $this->title ?? '',
            'body' => $this->body ?? '',
            'status' => $this->status,
            'source' => $this->source,
            'isSample' => (bool) $this->is_sample,
            'isVerifiedPurchase' => (bool) $this->is_verified_purchase,
            'featured' => (bool) $this->featured,
            'helpfulCount' => (int) $this->helpful_count,
            'avatar' => $this->avatar,
            'photos' => $this->photos ?? [],
            'orderId' => $this->order_id === null ? null : (int) $this->order_id,
            'orderNumber' => $this->order_number,
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
