<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * Product (doc 03 §3.5). A wide, self-contained row: arrays live in JSON columns.
 */
class Product extends Model
{
    protected $table = 'products';

    protected $fillable = [
        'slug', 'name', 'short_name', 'sku', 'brand', 'category_id', 'category_ids', 'concerns',
        'ritual_step', 'hero_headline', 'hero_subtext', 'hero_order', 'hero_background', 'promise',
        'short_description', 'description', 'price', 'price_tba', 'price_source', 'compare_price',
        'cost_price', 'currency', 'size', 'stock', 'low_stock_threshold', 'weight', 'dimensions',
        'variants', 'badges', 'key_ingredients', 'benefits', 'how_to_use', 'ingredients_list',
        'pack_claims', 'fragrance_note', 'caution', 'suitable_for', 'media', 'images', 'image',
        'faqs', 'tags', 'related_product_ids', 'frequently_bought_together_ids', 'featured',
        'trending', 'hot', 'is_new', 'is_active', 'rating', 'total_reviews', 'meta_title',
        'meta_description',
    ];

    protected $attributes = [
        'short_name' => '',
        'sku' => '',
        'brand' => '',
        'category_ids' => '[]',
        'concerns' => '[]',
        'hero_headline' => '',
        'hero_subtext' => '',
        'promise' => '',
        'short_description' => '',
        'description' => '',
        'price_tba' => false,
        'compare_price' => 0,
        'cost_price' => 0,
        'currency' => 'INR',
        'size' => '',
        'stock' => 0,
        'low_stock_threshold' => 10,
        'weight' => 0,
        'variants' => '[]',
        'badges' => '[]',
        'key_ingredients' => '[]',
        'benefits' => '[]',
        'how_to_use' => '[]',
        'ingredients_list' => '',
        'pack_claims' => '[]',
        'fragrance_note' => '',
        'caution' => '',
        'suitable_for' => '[]',
        'media' => '[]',
        'images' => '[]',
        'image' => '',
        'faqs' => '[]',
        'tags' => '[]',
        'related_product_ids' => '[]',
        'frequently_bought_together_ids' => '[]',
        'featured' => false,
        'trending' => false,
        'hot' => false,
        'is_new' => false,
        'is_active' => true,
        'rating' => 0,
        'total_reviews' => 0,
        'meta_title' => '',
        'meta_description' => '',
    ];

    protected function casts(): array
    {
        return [
            'category_id' => 'integer',
            'category_ids' => 'array',
            'concerns' => 'array',
            'ritual_step' => 'array',
            'hero_order' => 'integer',
            'hero_background' => 'array',
            'price' => 'float',
            'price_tba' => 'boolean',
            'compare_price' => 'float',
            'cost_price' => 'float',
            'stock' => 'integer',
            'low_stock_threshold' => 'integer',
            'weight' => 'float',
            'dimensions' => 'array',
            'variants' => 'array',
            'badges' => 'array',
            'key_ingredients' => 'array',
            'benefits' => 'array',
            'how_to_use' => 'array',
            'pack_claims' => 'array',
            'suitable_for' => 'array',
            'media' => 'array',
            'images' => 'array',
            'faqs' => 'array',
            'tags' => 'array',
            'related_product_ids' => 'array',
            'frequently_bought_together_ids' => 'array',
            'featured' => 'boolean',
            'trending' => 'boolean',
            'hot' => 'boolean',
            'is_new' => 'boolean',
            'is_active' => 'boolean',
            'rating' => 'float',
            'total_reviews' => 'integer',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(Review::class);
    }

    /** Storefront visibility (golden rule 12). */
    public function scopeActive(Builder $query): Builder
    {
        return $query->where('is_active', true);
    }

    /**
     * Products whose primary category is in $ids or whose category_ids[] holds any of them.
     *
     * @param  array<int, int>  $ids
     */
    public function scopeInCategories(Builder $query, array $ids): Builder
    {
        $ids = array_values(array_unique(array_map('intval', $ids)));

        return $query->where(function (Builder $q) use ($ids) {
            $q->whereIn('category_id', $ids);
            foreach ($ids as $id) {
                $q->orWhereJsonContains('category_ids', $id);
            }
        });
    }

    /** The variant row whose (string) id matches, or null. */
    public function findVariant(mixed $variantId): ?array
    {
        if ($variantId === null || $variantId === '') {
            return null;
        }

        foreach ($this->variants ?? [] as $variant) {
            if (is_array($variant) && isset($variant['id']) && (string) $variant['id'] === (string) $variantId) {
                return $variant;
            }
        }

        return null;
    }
}
