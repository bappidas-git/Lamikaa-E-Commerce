<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Resources\ReviewResource;
use App\Models\Order;
use App\Models\Product;
use App\Models\Review;
use App\Models\User;
use App\Services\ReviewImageStore;
use App\Services\ReviewRatingService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Customer reviews (doc 04 §10).
 */
class ReviewController extends Controller
{
    /** GET /reviews/mine — any status. */
    public function mine(Request $request): JsonResponse
    {
        return ApiResponse::ok(ReviewResource::collection(
            Review::query()->where('user_id', $request->user()->id)
                ->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    /** POST /products/{productId}/reviews — one review per customer per product. */
    public function submit(Request $request, int $id, ReviewImageStore $images, ReviewRatingService $ratings): JsonResponse
    {
        $data = $request->validate([
            'rating' => ['required', 'integer', 'between:1,5'],
            'title' => ['nullable', 'string', 'max:255'],
            'body' => ['nullable', 'string'],
            'orderId' => ['nullable', 'integer'],
            'photos' => ['nullable', 'array', 'max:'.ReviewImageStore::MAX_PHOTOS],
            'avatar' => ['nullable', 'string'],
        ], [
            'photos.max' => 'You can add up to '.ReviewImageStore::MAX_PHOTOS.' photos.',
        ]);

        /** @var User $user */
        $user = $request->user();
        $product = Product::query()->findOrFail($id);

        // Purchase gate: a delivered, not-cancelled order containing this product.
        $orders = Order::query()->where('user_id', $user->id)
            ->where('shipping_status', 'delivered')
            ->where('fulfillment_status', '!=', 'cancelled')
            ->orderByDesc('id')
            ->get()
            ->filter(fn (Order $o) => collect($o->items ?? [])->contains(fn ($l) => (int) ($l['productId'] ?? 0) === $product->id))
            ->values();

        if ($orders->isEmpty()) {
            throw new BusinessRuleException('You can review a product after it has been delivered.', 403);
        }

        $order = isset($data['orderId']) ? $orders->firstWhere('id', (int) $data['orderId']) : null;
        $order ??= $orders->first();

        $review = DB::transaction(function () use ($user, $product, $data, $request, $images, $order) {
            $review = Review::query()->where('user_id', $user->id)->where('product_id', $product->id)->lockForUpdate()->first();
            $isNew = $review === null;
            $review ??= new Review(['user_id' => $user->id, 'product_id' => $product->id, 'source' => 'customer']);

            $review->fill([
                'user_name' => $this->displayName($user),
                'rating' => (int) $data['rating'],
                'title' => $data['title'] ?? '',
                'body' => $data['body'] ?? '',
                'status' => 'pending',
                'source' => 'customer',
                'is_verified_purchase' => true,
                'order_id' => $order->id,
                'order_number' => $order->order_number,
            ]);

            if ($request->has('photos') || $isNew) {
                $review->photos = $images->photos($request->input('photos'));
            }
            if ($request->has('avatar') || $isNew) {
                $review->avatar = $images->avatar($request->input('avatar'));
            }

            $review->save();

            return $review;
        });

        $ratings->recompute($product->id);

        return ApiResponse::ok(new ReviewResource($review->fresh()), $review->wasRecentlyCreated ? 201 : 200);
    }

    /** "First L.", or the first name, or the part of the email before @. */
    private function displayName(User $user): string
    {
        $first = trim((string) $user->first_name);
        $last = trim((string) $user->last_name);

        if ($first !== '' && $last !== '') {
            return $first.' '.mb_strtoupper(mb_substr($last, 0, 1)).'.';
        }
        if ($first !== '') {
            return $first;
        }

        return explode('@', (string) $user->email)[0];
    }
}
