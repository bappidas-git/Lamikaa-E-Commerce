<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\RitualResource;
use App\Models\Ritual;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RitualController extends AdminController
{
    private const FIELDS = [
        'name' => ['name', 'text'],
        'slug' => ['slug', 'text'],
        'tagline' => ['tagline', 'text'],
        'story' => ['story', 'text'],
        'image' => ['image', 'text'],
        'duration' => ['duration', 'text'],
        'categoryId' => ['category_id', 'nullableInt'],
        'steps' => ['steps', 'list'],
        'isActive' => ['is_active', 'bool'],
        'sortOrder' => ['sort_order', 'int'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(RitualResource::collection(Ritual::query()->orderBy('sort_order')->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);
        $ritual = Fields::apply(new Ritual, $request->all(), self::FIELDS);
        $this->assertSlugFree($ritual->slug);
        $ritual->save();

        return ApiResponse::created(new RitualResource($ritual->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);
        $ritual = Ritual::query()->findOrFail($id);
        Fields::apply($ritual, $request->all(), self::FIELDS);
        $this->assertSlugFree($ritual->slug, $ritual->id);
        $ritual->save();

        return ApiResponse::ok(new RitualResource($ritual->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Ritual::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    /** PUT /admin/rituals/reorder */
    public function reorder(Request $request): JsonResponse
    {
        $request->validate(['order' => ['required', 'array']]);
        Fields::reorder(Ritual::class, $request->input('order'));

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';
        $request->validate([
            'name' => [$presence, 'string', 'regex:/\S/', 'max:255'],
            'slug' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'categoryId' => ['nullable', 'integer', 'exists:categories,id'],
            'steps' => ['nullable', 'array'],
        ], [
            'categoryId.exists' => 'That category no longer exists.',
        ]);
    }

    private function assertSlugFree(?string $slug, ?int $ignoreId = null): void
    {
        if (Ritual::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists()) {
            throw new BusinessRuleException('That slug is already in use.');
        }
    }
}
