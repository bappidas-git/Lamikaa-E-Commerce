<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\ReviewResource;
use App\Models\Review;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

/**
 * Public reviews (doc 04 §2, §3): approved only; sample rows only with includeSample=1.
 */
class ReviewController extends Controller
{
    /** GET /products/{productId}/reviews?includeSample=0|1 */
    public function forProduct(Request $request, int $id): JsonResponse
    {
        $query = Review::query()->where('product_id', $id)->where('status', 'approved');
        if (! $this->includeSample($request)) {
            $query->where('is_sample', false);
        }

        return ApiResponse::ok(ReviewResource::collection(
            $query->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    /** GET /reviews/testimonials?limit=60&includeSample=0|1 — must never error. */
    public function testimonials(Request $request): JsonResponse
    {
        try {
            $limit = (int) $request->query('limit', 60);
            $limit = $limit < 1 ? 60 : min($limit, 200);

            $query = Review::query()->where('status', 'approved');
            if (! $this->includeSample($request)) {
                $query->where('is_sample', false);
            }

            return ApiResponse::ok(ReviewResource::collection(
                $query->orderByDesc('created_at')->orderByDesc('id')->limit($limit)->get()
            ));
        } catch (\Throwable $e) {
            Log::warning('Testimonials failed: '.$e->getMessage());

            return ApiResponse::ok([]);
        }
    }

    private function includeSample(Request $request): bool
    {
        return (string) $request->query('includeSample', '0') === '1';
    }
}
