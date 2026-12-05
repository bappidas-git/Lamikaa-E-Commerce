<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class CategoryController extends Controller
{
    /** GET /categories — active, by sortOrder. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(CategoryResource::collection(
            Category::query()->where('is_active', true)->orderBy('sort_order')->orderBy('id')->get()
        ));
    }

    /** GET /categories/{id} */
    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new CategoryResource(Category::query()->findOrFail($id)));
    }

    /** GET /categories/slug/{slug} */
    public function showBySlug(string $slug): JsonResponse
    {
        return ApiResponse::ok(new CategoryResource(Category::query()->where('slug', $slug)->firstOrFail()));
    }
}
