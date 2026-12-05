<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * Admin product shape (doc 05 §2) = the public shape (doc 04 §1.1) plus `costPrice`.
 * PublicProductResource drops `costPrice` (golden rule 12).
 *
 * @mixin \App\Models\Product
 */
class ProductResource extends JsonResource
{
    protected bool $withCostPrice = true;

    public function toArray(Request $request): array
    {
        $data = [
            'id' => (int) $this->id,
            'slug' => $this->slug,
            'name' => $this->name,
            'shortName' => $this->short_name ?? '',
            'sku' => $this->sku ?? '',
            'brand' => $this->brand ?? '',
            'categoryId' => $this->category_id === null ? null : (int) $this->category_id,
            'categoryIds' => array_map('intval', $this->category_ids ?? []),
            'concerns' => $this->concerns ?? [],
            'ritualStep' => $this->ritual_step,
            'heroHeadline' => $this->hero_headline ?? '',
            'heroSubtext' => $this->hero_subtext ?? '',
            'heroOrder' => $this->hero_order === null ? null : (int) $this->hero_order,
            'heroBackground' => $this->hero_background,
            'promise' => $this->promise ?? '',
            'shortDescription' => $this->short_description ?? '',
            'description' => $this->description ?? '',
            'price' => $this->price === null ? null : (float) $this->price,
            'priceSource' => $this->price_source,
            'priceTBA' => (bool) $this->price_tba,
            'comparePrice' => (float) $this->compare_price,
        ];

        if ($this->withCostPrice) {
            $data['costPrice'] = (float) $this->cost_price;
        }

        return $data + [
            'currency' => $this->currency ?? 'INR',
            'size' => $this->size ?? '',
            'stock' => (int) $this->stock,
            'lowStockThreshold' => (int) $this->low_stock_threshold,
            'weight' => (float) $this->weight,
            'dimensions' => $this->dimensions,
            'variants' => $this->variants ?? [],
            'badges' => $this->badges ?? [],
            'keyIngredients' => $this->key_ingredients ?? [],
            'benefits' => $this->benefits ?? [],
            'howToUse' => $this->how_to_use ?? [],
            'ingredientsList' => $this->ingredients_list ?? '',
            'packClaims' => $this->pack_claims ?? [],
            'fragranceNote' => $this->fragrance_note ?? '',
            'caution' => $this->caution ?? '',
            'suitableFor' => $this->suitable_for ?? [],
            'media' => $this->media ?? [],
            'images' => $this->images ?? [],
            'image' => $this->image ?? '',
            'faqs' => $this->faqs ?? [],
            'tags' => $this->tags ?? [],
            'relatedProductIds' => array_map('intval', $this->related_product_ids ?? []),
            'frequentlyBoughtTogetherIds' => array_map('intval', $this->frequently_bought_together_ids ?? []),
            'featured' => (bool) $this->featured,
            'trending' => (bool) $this->trending,
            'hot' => (bool) $this->hot,
            'isNew' => (bool) $this->is_new,
            'isActive' => (bool) $this->is_active,
            'rating' => (float) $this->rating,
            'totalReviews' => (int) $this->total_reviews,
            'metaTitle' => $this->meta_title ?? '',
            'metaDescription' => $this->meta_description ?? '',
            'createdAt' => $this->created_at?->toISOString(),
            'updatedAt' => $this->updated_at?->toISOString(),
        ];
    }
}
