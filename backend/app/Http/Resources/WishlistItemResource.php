<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Wishlist row (doc 04 §7). Every field except id, userId, productId and
 * addedAt is read from the live product, so a wishlist never shows a stale price.
 *
 * @mixin \App\Models\WishlistItem
 */
class WishlistItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $product = $this->relationLoaded('product') ? $this->product : $this->product()->first();

        return [
            'id' => (int) $this->id,
            'userId' => (int) $this->user_id,
            'productId' => (int) $this->product_id,
            'slug' => $product?->slug,
            'name' => $product?->name,
            'image' => $product?->image ?? '',
            'brand' => $product?->brand ?? '',
            'price' => $product?->price === null ? null : (float) $product->price,
            'comparePrice' => (float) ($product?->compare_price ?? 0),
            'rating' => (float) ($product?->rating ?? 0),
            'totalReviews' => (int) ($product?->total_reviews ?? 0),
            'shortDescription' => $product?->short_description ?? '',
            'variants' => $product?->variants ?? [],
            'stock' => (int) ($product?->stock ?? 0),
            // Every merchant flag the storefront card prints (Featured, New,
            // Trending, Hot), not only the last two.
            'featured' => (bool) ($product?->featured ?? false),
            'isNew' => (bool) ($product?->is_new ?? false),
            'trending' => (bool) ($product?->trending ?? false),
            'hot' => (bool) ($product?->hot ?? false),
            'addedAt' => $this->created_at?->toISOString(),
        ];
    }
}
