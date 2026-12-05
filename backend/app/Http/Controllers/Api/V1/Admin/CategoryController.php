<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use App\Models\Product;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin categories (doc 05 §3).
 */
class CategoryController extends AdminController
{
    private const FIELDS = [
        'name' => ['name', 'text'],
        'slug' => ['slug', 'text'],
        'displayName' => ['display_name', 'text'],
        'description' => ['description', 'text'],
        'image' => ['image', 'text'],
        'heroImage' => ['hero_image', 'text'],
        'kind' => ['kind', 'text'],
        'parentId' => ['parent_id', 'nullableInt'],
        'isActive' => ['is_active', 'bool'],
        'sortOrder' => ['sort_order', 'int'],
        'showInMainMenu' => ['show_in_main_menu', 'bool'],
        'menuOrder' => ['menu_order', 'int'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(CategoryResource::collection(
            Category::query()->orderBy('sort_order')->orderBy('id')->get()
        ));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);

        $category = Fields::apply(new Category, $request->all(), self::FIELDS);
        $this->normalise($category);
        $this->assertSlugFree($category->slug);
        $category->save();

        return ApiResponse::created(new CategoryResource($category->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);

        $category = Category::query()->findOrFail($id);
        Fields::apply($category, $request->all(), self::FIELDS);
        $this->normalise($category);
        $this->assertSlugFree($category->slug, $category->id);

        if ($category->parent_id !== null && in_array((int) $category->parent_id, $this->selfAndDescendants($category->id), true)) {
            throw new BusinessRuleException('A category cannot be placed under itself or one of its sub-categories.');
        }

        $category->save();

        return ApiResponse::ok(new CategoryResource($category->fresh()));
    }

    /** Refuse (409) while sub-categories or products reference the category. */
    public function destroy(int $id): JsonResponse
    {
        $category = Category::query()->findOrFail($id);

        $children = Category::query()->where('parent_id', $category->id)->count();
        $products = Product::query()->inCategories([$category->id])->count();

        if ($children > 0 || $products > 0) {
            $parts = [];
            if ($children > 0) {
                $parts[] = $children.' '.($children === 1 ? 'subcategory' : 'subcategories');
            }
            if ($products > 0) {
                $parts[] = $products.' '.($products === 1 ? 'product' : 'products');
            }
            $single = ($children + $products) === 1;

            throw new BusinessRuleException(
                'Cannot delete this category — '.implode(' and ', $parts)
                .($single ? ' still references it. Reassign or remove it first.' : ' still reference it. Reassign or remove them first.'),
                409
            );
        }

        // Rituals pointing at it get categoryId = null (FK ON DELETE SET NULL).
        $category->delete();

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';

        $request->validate([
            'name' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'slug' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'kind' => ['nullable', 'in:products,rituals'],
            'parentId' => ['nullable', 'integer', 'exists:categories,id'],
        ], [
            'parentId.exists' => 'The parent category no longer exists.',
        ]);
    }

    private function normalise(Category $category): void
    {
        $category->name = trim((string) $category->name);
        if (! in_array($category->kind, ['products', 'rituals'], true)) {
            $category->kind = 'products';
        }
    }

    private function assertSlugFree(?string $slug, ?int $ignoreId = null): void
    {
        if (Category::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists()) {
            throw new BusinessRuleException('That slug is already in use.');
        }
    }

    /** @return array<int, int> */
    private function selfAndDescendants(int $id): array
    {
        $byParent = Category::query()->get(['id', 'parent_id'])->groupBy('parent_id');
        $ids = [$id];
        $queue = [$id];
        while ($queue !== []) {
            $current = array_shift($queue);
            foreach ($byParent->get($current, collect()) as $child) {
                if (! in_array($child->id, $ids, true)) {
                    $ids[] = $child->id;
                    $queue[] = $child->id;
                }
            }
        }

        return $ids;
    }
}
