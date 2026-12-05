<?php

namespace App\Services;

use App\Models\Product;
use App\Support\Input;

/**
 * Maps the admin product form (doc 05 §2) onto a Product. Only the editable
 * fields are read; id, images, image, rating, totalReviews, createdAt and
 * updatedAt in the body are ignored. On PUT a key that is not in the body
 * keeps its stored value.
 */
final class ProductPayload
{
    private const TEXT = [
        'name' => 'name', 'shortName' => 'short_name', 'slug' => 'slug', 'sku' => 'sku', 'brand' => 'brand',
        'heroHeadline' => 'hero_headline', 'heroSubtext' => 'hero_subtext', 'promise' => 'promise',
        'shortDescription' => 'short_description', 'description' => 'description', 'currency' => 'currency',
        'size' => 'size', 'ingredientsList' => 'ingredients_list', 'fragranceNote' => 'fragrance_note',
        'caution' => 'caution', 'metaTitle' => 'meta_title', 'metaDescription' => 'meta_description',
    ];

    private const LISTS = [
        'concerns' => 'concerns', 'variants' => 'variants', 'badges' => 'badges',
        'keyIngredients' => 'key_ingredients', 'benefits' => 'benefits', 'howToUse' => 'how_to_use',
        'packClaims' => 'pack_claims', 'suitableFor' => 'suitable_for', 'media' => 'media',
        'faqs' => 'faqs', 'tags' => 'tags',
    ];

    private const ID_LISTS = [
        'categoryIds' => 'category_ids', 'relatedProductIds' => 'related_product_ids',
        'frequentlyBoughtTogetherIds' => 'frequently_bought_together_ids',
    ];

    private const OBJECTS = ['ritualStep' => 'ritual_step', 'heroBackground' => 'hero_background', 'dimensions' => 'dimensions'];

    private const BOOLS = [
        'priceTBA' => 'price_tba', 'featured' => 'featured', 'trending' => 'trending', 'hot' => 'hot',
        'isNew' => 'is_new', 'isActive' => 'is_active',
    ];

    private const NUMBERS = [
        'comparePrice' => 'compare_price', 'costPrice' => 'cost_price', 'weight' => 'weight',
    ];

    private const INTS = ['stock' => 'stock', 'lowStockThreshold' => 'low_stock_threshold'];

    public static function apply(Product $product, array $body): Product
    {
        foreach (self::TEXT as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::text($body[$key]);
            }
        }
        if (array_key_exists('priceSource', $body)) {
            $product->price_source = Input::nullableText($body['priceSource']);
        }
        foreach (self::LISTS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::list($body[$key]);
            }
        }
        foreach (self::ID_LISTS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::intList($body[$key]);
            }
        }
        foreach (self::OBJECTS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::objectOrNull($body[$key]);
            }
        }
        foreach (self::BOOLS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::bool($body[$key], $column === 'is_active');
            }
        }
        foreach (self::NUMBERS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::number($body[$key]);
            }
        }
        foreach (self::INTS as $key => $column) {
            if (array_key_exists($key, $body)) {
                $product->{$column} = Input::int($body[$key], $column === 'low_stock_threshold' ? 10 : 0);
            }
        }
        if (array_key_exists('price', $body)) {
            $product->price = Input::nullableNumber($body['price']);
        }
        if (array_key_exists('categoryId', $body)) {
            $product->category_id = Input::nullableInt($body['categoryId']);
        }
        if (array_key_exists('heroOrder', $body)) {
            $product->hero_order = Input::nullableInt($body['heroOrder']);
        }

        // Variant ids are strings.
        $variants = [];
        foreach ($product->variants ?? [] as $variant) {
            if (! is_array($variant)) {
                continue;
            }
            if (isset($variant['id']) && ! is_string($variant['id']) && is_scalar($variant['id'])) {
                $variant['id'] = (string) $variant['id'];
            }
            $variants[] = $variant;
        }
        $product->variants = $variants;

        // categoryIds: unique ints that include categoryId.
        $categoryIds = Input::intList($product->category_ids ?? []);
        if ($product->category_id !== null && ! in_array((int) $product->category_id, $categoryIds, true)) {
            $categoryIds[] = (int) $product->category_id;
        }
        $product->category_ids = $categoryIds;

        // images / image mirror media (legacy payload: images without media).
        $media = Input::list($product->media ?? []);
        if ($media === [] && ! array_key_exists('media', $body) && isset($body['images']) && is_array($body['images'])) {
            $media = ProductMedia::mediaFromImages($body['images']);
        }
        $product->media = $media;
        $product->images = ProductMedia::imagesOf($media);
        $product->image = $product->images[0] ?? '';

        return $product;
    }
}
