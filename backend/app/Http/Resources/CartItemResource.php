<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Cart line (doc 04 §6). `price`, `comparePrice`, `stock` and `image` are
 * overlaid live from the product — or the variant when `variantId` is set.
 *
 * @mixin \App\Models\CartItem
 */
class CartItemResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        $product = $this->relationLoaded('product') ? $this->product : $this->product()->first();
        $variant = $product?->findVariant($this->variant_id);

        $price = (float) $this->price;
        $comparePrice = (float) $this->compare_price;
        $stock = null;
        $image = $this->image ?? '';

        if ($product) {
            $livePrice = $variant !== null ? ($variant['price'] ?? null) : $product->price;
            if ($livePrice !== null && $livePrice !== '') {
                $price = (float) $livePrice;
            }
            $comparePrice = (float) $product->compare_price;
            $stock = (int) ($variant !== null ? ($variant['stock'] ?? 0) : $product->stock);
            if (($product->image ?? '') !== '') {
                $image = $product->image;
            }
        }

        return [
            'id' => (int) $this->id,
            'userId' => (int) $this->user_id,
            'productId' => (int) $this->product_id,
            'variantId' => $this->variant_id,
            'variantName' => $this->variant_name,
            'name' => $this->name,
            'image' => $image,
            'price' => $price,
            'comparePrice' => $comparePrice,
            'currency' => $this->currency ?? 'INR',
            'quantity' => (int) $this->quantity,
            'stock' => $stock ?? 0,
        ];
    }
}
