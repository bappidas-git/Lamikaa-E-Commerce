<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\ProductResource;
use App\Models\Product;
use App\Services\ProductPayload;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin products (doc 05 §2) — drafts included, with costPrice.
 */
class ProductController extends AdminController
{
    public function index(): JsonResponse
    {
        return ApiResponse::ok(ProductResource::collection(Product::query()->orderBy('id')->get()));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new ProductResource(Product::query()->findOrFail($id)));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);

        $product = ProductPayload::apply(new Product, $request->all());
        $this->assertSlugFree($product->slug);
        $product->rating = 0;
        $product->total_reviews = 0;
        $product->save();

        return ApiResponse::created(new ProductResource($product->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        // Admin_Users_API_Guideline.md §8.5 — a role with `hero` but not `products` (the
        // Home & Hero screen sends the whole product back) saves the hero copy only.
        if (! $request->user()->hasModule('products')) {
            $product = Product::query()->findOrFail($id);
            foreach (['heroHeadline' => 'hero_headline', 'heroSubtext' => 'hero_subtext'] as $key => $column) {
                if ($request->has($key)) {
                    $product->{$column} = Input::text($request->input($key));
                }
            }
            $product->save();

            return ApiResponse::ok(new ProductResource($product->fresh()));
        }

        $this->validateBody($request, partial: true);

        $product = Product::query()->findOrFail($id);
        ProductPayload::apply($product, $request->all());
        $this->assertSlugFree($product->slug, $product->id);
        $product->save();

        return ApiResponse::ok(new ProductResource($product->fresh()));
    }

    /** Hard delete; cart lines, wishlist rows and reviews cascade. */
    public function destroy(int $id): JsonResponse
    {
        $product = Product::query()->findOrFail($id);

        DB::transaction(function () use ($product) {
            $product->delete();
        });

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';

        $request->validate([
            'name' => [$presence, 'string', 'regex:/\S/', 'max:255'],
            'slug' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'price' => ['nullable', 'numeric', 'min:0'],
            'categoryId' => ['nullable', 'integer', 'exists:categories,id'],
            'stock' => ['nullable', 'integer'],
            'heroOrder' => ['nullable', 'integer'],
        ], [
            'categoryId.exists' => 'That category no longer exists.',
        ]);
    }

    private function assertSlugFree(?string $slug, ?int $ignoreId = null): void
    {
        $exists = Product::query()->where('slug', $slug)
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))
            ->exists();

        if ($exists) {
            throw new BusinessRuleException('That slug is already in use.');
        }
    }
}
