<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\RitualResource;
use App\Models\Ritual;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class RitualController extends Controller
{
    /** GET /rituals — active, by sortOrder. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(RitualResource::collection(
            Ritual::query()->where('is_active', true)->orderBy('sort_order')->orderBy('id')->get()
        ));
    }

    /** GET /rituals/slug/{slug} — unknown → 200 with data null. */
    public function showBySlug(string $slug): JsonResponse
    {
        $ritual = Ritual::query()->where('is_active', true)->where('slug', $slug)->first();

        return ApiResponse::ok($ritual ? new RitualResource($ritual) : null);
    }
}
