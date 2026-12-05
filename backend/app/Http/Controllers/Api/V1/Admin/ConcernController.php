<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\ConcernResource;
use App\Models\Concern;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ConcernController extends AdminController
{
    private const FIELDS = [
        'slug' => ['slug', 'text'],
        'name' => ['name', 'text'],
        'order' => ['sort_order', 'int'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(ConcernResource::collection(Concern::query()->orderBy('sort_order')->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);
        $concern = Fields::apply(new Concern, $request->all(), self::FIELDS);
        $this->assertSlugFree($concern->slug);
        $concern->save();

        return ApiResponse::created(new ConcernResource($concern->fresh()));
    }

    /** The slug may change; products are not rewritten. */
    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);
        $concern = Concern::query()->findOrFail($id);
        Fields::apply($concern, $request->all(), self::FIELDS);
        $this->assertSlugFree($concern->slug, $concern->id);
        $concern->save();

        return ApiResponse::ok(new ConcernResource($concern->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Concern::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';
        $request->validate([
            'slug' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'name' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'order' => ['nullable', 'integer'],
        ]);
    }

    private function assertSlugFree(?string $slug, ?int $ignoreId = null): void
    {
        if (Concern::query()->where('slug', $slug)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists()) {
            throw new BusinessRuleException('That slug is already in use.');
        }
    }
}
