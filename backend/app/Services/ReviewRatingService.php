<?php

namespace App\Services;

use App\Models\Product;
use App\Models\Review;

/**
 * products.rating / total_reviews are a server-maintained aggregate (doc 06 §9):
 *
 *   rows         = approved reviews of the product (sample rows only when REVIEWS_INCLUDE_SAMPLE)
 *   totalReviews = count(rows)
 *   rating       = totalReviews > 0 ? round(avg(rows.rating), 1) : 0
 */
class ReviewRatingService
{
    public function recompute(?int $productId): void
    {
        if (! $productId) {
            return;
        }

        $query = Review::query()->where('product_id', $productId)->where('status', 'approved');

        if (! config('store.reviews_include_sample')) {
            $query->where('is_sample', false);
        }

        $total = (clone $query)->count();
        $average = $total > 0 ? round((float) (clone $query)->avg('rating'), 1) : 0;

        Product::query()->whereKey($productId)->update([
            'rating' => $average,
            'total_reviews' => $total,
        ]);
    }
}
