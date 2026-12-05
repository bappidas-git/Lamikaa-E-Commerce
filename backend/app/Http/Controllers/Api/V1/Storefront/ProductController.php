<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\CategoryResource;
use App\Http\Resources\PublicProductResource;
use App\Models\Category;
use App\Models\Product;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Public catalogue (doc 04 §2). Active products only; never `costPrice`.
 */
class ProductController extends Controller
{
    /** GET /products — none, ?search= or ?concern= */
    public function index(Request $request): JsonResponse
    {
        $query = Product::query()->active()->orderBy('id');

        $concern = $request->query('concern');
        $search = $request->query('search');

        if (is_string($concern) && $concern !== '') {
            $query->whereJsonContains('concerns', $concern);
        } elseif (is_string($search) && trim($search) !== '') {
            $term = '%'.addcslashes(mb_strtolower(trim($search)), '%_\\').'%';
            $query->where(function ($q) use ($term) {
                foreach (['name', 'short_name', 'tags', 'concerns', 'key_ingredients', 'benefits', 'description'] as $column) {
                    $q->orWhereRaw("LOWER(CAST({$column} AS CHAR)) LIKE ?", [$term]);
                }
            });
        }

        return ApiResponse::ok(PublicProductResource::collection($query->get()));
    }

    /** GET /products/{id} — 404 for unknown or draft. */
    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new PublicProductResource(Product::query()->active()->findOrFail($id)));
    }

    /** GET /products/slug/{slug} */
    public function showBySlug(string $slug): JsonResponse
    {
        return ApiResponse::ok(new PublicProductResource(
            Product::query()->active()->where('slug', $slug)->firstOrFail()
        ));
    }

    /** GET /products/featured?limit=10 */
    public function featured(Request $request): JsonResponse
    {
        return $this->flagged('featured', $request);
    }

    /** GET /products/trending?limit=10 */
    public function trending(Request $request): JsonResponse
    {
        return $this->flagged('trending', $request);
    }

    /** GET /products/hero — heroOrder != null, by heroOrder. */
    public function hero(): JsonResponse
    {
        $products = Product::query()->active()->whereNotNull('hero_order')
            ->orderBy('hero_order')->orderBy('id')->get();

        return ApiResponse::ok(PublicProductResource::collection($products));
    }

    /** GET /products/category/{categoryId} */
    public function byCategory(int $id): JsonResponse
    {
        $products = Product::query()->active()->inCategories([$id])->orderBy('id')->get();

        return ApiResponse::ok(PublicProductResource::collection($products));
    }

    /** GET /products/category/slug/{slug} — the category and all its descendants. */
    public function byCategorySlug(string $slug): JsonResponse
    {
        $category = Category::query()->where('slug', $slug)->firstOrFail();

        $parents = Category::query()->get(['id', 'parent_id'])->groupBy('parent_id');
        $scope = [$category->id];
        $queue = [$category->id];
        while ($queue !== []) {
            $current = array_shift($queue);
            foreach ($parents->get($current, collect()) as $child) {
                if (! in_array($child->id, $scope, true)) {
                    $scope[] = $child->id;
                    $queue[] = $child->id;
                }
            }
        }

        $products = Product::query()->active()->inCategories($scope)->orderBy('id')->get();

        return ApiResponse::ok([
            'category' => new CategoryResource($category),
            'products' => PublicProductResource::collection($products),
        ]);
    }

    private function flagged(string $column, Request $request): JsonResponse
    {
        $limit = (int) $request->query('limit', 10);
        if ($limit < 1) {
            $limit = 10;
        }

        $products = Product::query()->active()->where($column, true)->orderBy('id')->limit($limit)->get();

        return ApiResponse::ok(PublicProductResource::collection($products));
    }
}
