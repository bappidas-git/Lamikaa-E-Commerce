<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\ShippingMethodResource;
use App\Models\ShippingMethod;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class ShippingController extends Controller
{
    /** GET /shipping/methods — active, by id. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(ShippingMethodResource::collection(
            ShippingMethod::query()->where('is_active', true)->orderBy('id')->get()
        ));
    }
}
