<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\ConcernResource;
use App\Models\Concern;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class ConcernController extends Controller
{
    /** GET /concerns — all, by order. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(ConcernResource::collection(
            Concern::query()->orderBy('sort_order')->orderBy('id')->get()
        ));
    }
}
