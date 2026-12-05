<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Resources\WishlistItemResource;
use App\Models\Product;
use App\Models\WishlistItem;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Wishlist (doc 04 §7). Rows are built from the live product.
 */
class WishlistController extends Controller
{
    /** GET /wishlist — oldest first; skip rows whose product was deleted. */
    public function index(Request $request): JsonResponse
    {
        $rows = WishlistItem::query()->with('product')
            ->where('user_id', $request->user()->id)
            ->orderBy('created_at')->orderBy('id')
            ->get()
            ->filter(fn (WishlistItem $row) => $row->product !== null)
            ->values();

        return ApiResponse::ok(WishlistItemResource::collection($rows));
    }

    /** POST /wishlist — only productId is used; an existing row comes back with 200. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate(['productId' => ['required', 'integer']]);

        $product = Product::query()->find((int) $data['productId']);
        if (! $product) {
            throw new BusinessRuleException('This product is no longer available.');
        }

        $userId = $request->user()->id;
        $existing = WishlistItem::query()->where('user_id', $userId)->where('product_id', $product->id)->first();
        if ($existing) {
            return ApiResponse::ok(new WishlistItemResource($existing->setRelation('product', $product)));
        }

        $row = WishlistItem::query()->create(['user_id' => $userId, 'product_id' => $product->id]);

        return ApiResponse::created(new WishlistItemResource($row->fresh()->setRelation('product', $product)));
    }

    /** DELETE /wishlist/{id} — only the caller's rows. */
    public function destroy(Request $request, int $id): JsonResponse
    {
        WishlistItem::query()->where('user_id', $request->user()->id)->whereKey($id)->delete();

        return ApiResponse::ok(true);
    }
}
