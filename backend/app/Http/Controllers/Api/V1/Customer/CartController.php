<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Resources\CartItemResource;
use App\Models\CartItem;
use App\Models\Product;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Server copy of the cart (doc 04 §6). Stock is not checked here.
 */
class CartController extends Controller
{
    /** GET /cart — live overlay; skip lines whose product is gone or inactive. */
    public function index(Request $request): JsonResponse
    {
        $lines = CartItem::query()->with('product')
            ->where('user_id', $request->user()->id)
            ->orderBy('id')
            ->get()
            ->filter(fn (CartItem $line) => $line->product && $line->product->is_active)
            ->values();

        return ApiResponse::ok(CartItemResource::collection($lines));
    }

    /** POST /cart — upsert by productId + variantId. */
    public function store(Request $request): JsonResponse
    {
        $data = $request->validate([
            'productId' => ['required', 'integer'],
            'variantId' => ['nullable'],
            'variantName' => ['nullable', 'string', 'max:191'],
            'name' => ['nullable', 'string', 'max:255'],
            'image' => ['nullable', 'string'],
            'price' => ['nullable', 'numeric'],
            'comparePrice' => ['nullable', 'numeric'],
            'currency' => ['nullable', 'string', 'size:3'],
            'quantity' => ['required', 'integer', 'min:1'],
        ]);

        $product = Product::query()->find((int) $data['productId']);
        if (! $product) {
            throw new BusinessRuleException('This product is no longer available.');
        }

        $userId = $request->user()->id;
        $variantId = isset($data['variantId']) && $data['variantId'] !== '' ? (string) $data['variantId'] : null;

        $line = CartItem::query()->where('user_id', $userId)->where('product_id', $product->id)
            ->when($variantId === null, fn ($q) => $q->whereNull('variant_id'), fn ($q) => $q->where('variant_id', $variantId))
            ->first();

        if ($line) {
            $line->quantity = (int) $data['quantity'];
            $line->save();

            return ApiResponse::ok(new CartItemResource($line->load('product')));
        }

        $line = CartItem::query()->create([
            'user_id' => $userId,
            'product_id' => $product->id,
            'variant_id' => $variantId,
            'variant_name' => $data['variantName'] ?? null,
            'name' => ($data['name'] ?? '') !== '' ? $data['name'] : $product->name,
            'image' => $data['image'] ?? ($product->image ?? ''),
            'price' => (float) ($data['price'] ?? $product->price ?? 0),
            'compare_price' => (float) ($data['comparePrice'] ?? $product->compare_price ?? 0),
            'currency' => $data['currency'] ?? 'INR',
            'quantity' => (int) $data['quantity'],
        ]);

        return ApiResponse::created(new CartItemResource($line->load('product')));
    }

    /** PATCH /cart/{id} — 404 when not the caller's. */
    public function update(Request $request, int $id): JsonResponse
    {
        $data = $request->validate(['quantity' => ['required', 'integer', 'min:1']]);

        $line = CartItem::query()->where('user_id', $request->user()->id)->findOrFail($id);
        $line->quantity = (int) $data['quantity'];
        $line->save();

        return ApiResponse::ok(new CartItemResource($line->load('product')));
    }

    /** DELETE /cart/{id} — already gone is still 200. */
    public function destroy(Request $request, int $id): JsonResponse
    {
        CartItem::query()->where('user_id', $request->user()->id)->whereKey($id)->delete();

        return ApiResponse::ok(true);
    }

    /** DELETE /cart */
    public function clear(Request $request): JsonResponse
    {
        CartItem::query()->where('user_id', $request->user()->id)->delete();

        return ApiResponse::ok(true);
    }
}
