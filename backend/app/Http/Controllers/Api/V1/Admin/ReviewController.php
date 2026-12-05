<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\ReviewResource;
use App\Models\Review;
use App\Services\ReviewImageStore;
use App\Services\ReviewRatingService;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin reviews (doc 05 §8). Every write recomputes the product rating.
 */
class ReviewController extends AdminController
{
    private const FIELDS = [
        'productId' => ['product_id', 'int'],
        'userName' => ['user_name', 'text'],
        'rating' => ['rating', 'int'],
        'title' => ['title', 'text'],
        'body' => ['body', 'text'],
        'status' => ['status', 'text'],
        'isVerifiedPurchase' => ['is_verified_purchase', 'bool'],
        'featured' => ['featured', 'bool'],
    ];

    public function __construct(
        private readonly ReviewImageStore $images,
        private readonly ReviewRatingService $ratings,
    ) {
    }

    /** All statuses, all sources, sample rows included. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(ReviewResource::collection(
            Review::query()->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);

        $review = Fields::apply(new Review, $request->all(), self::FIELDS);
        if (! $request->has('status') || ! in_array($review->status, ['pending', 'approved', 'rejected'], true)) {
            $review->status = 'approved';
        }
        $review->user_id = null;
        $review->source = 'admin';
        $review->helpful_count = 0;
        $review->user_name = (string) ($review->user_name ?? '');
        $review->photos = $this->images->photos($request->input('photos'));
        $review->avatar = $this->images->avatar($request->input('avatar'));
        $review->save();

        $this->ratings->recompute($review->product_id);

        return ApiResponse::created(new ReviewResource($review->fresh()));
    }

    /** Partial; isSample, source and userId are preserved. */
    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);

        $review = Review::query()->findOrFail($id);
        $previousProductId = $review->product_id;

        Fields::apply($review, $request->all(), self::FIELDS);
        if ($request->has('photos')) {
            $review->photos = $this->images->photos($request->input('photos'));
        }
        if ($request->has('avatar')) {
            $review->avatar = $this->images->avatar($request->input('avatar'));
        }
        $review->save();

        $this->ratings->recompute($review->product_id);
        if ($previousProductId !== $review->product_id) {
            $this->ratings->recompute($previousProductId);
        }

        return ApiResponse::ok(new ReviewResource($review->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        $review = Review::query()->findOrFail($id);
        $productId = $review->product_id;
        $review->delete();

        $this->ratings->recompute($productId);

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';
        $request->validate([
            'productId' => [$presence, 'integer', 'exists:products,id'],
            'userName' => ['sometimes', 'nullable', 'string', 'max:191'],
            'rating' => [$presence, 'integer', 'between:1,5'],
            'title' => ['sometimes', 'nullable', 'string', 'max:255'],
            'body' => ['sometimes', 'nullable', 'string'],
            'status' => ['sometimes', 'nullable', 'in:pending,approved,rejected'],
            'photos' => ['sometimes', 'nullable', 'array', 'max:'.ReviewImageStore::MAX_PHOTOS],
            'avatar' => ['sometimes', 'nullable', 'string'],
        ], [
            'productId.exists' => 'That product no longer exists.',
            'photos.max' => 'You can add up to '.ReviewImageStore::MAX_PHOTOS.' photos.',
        ]);
    }
}
