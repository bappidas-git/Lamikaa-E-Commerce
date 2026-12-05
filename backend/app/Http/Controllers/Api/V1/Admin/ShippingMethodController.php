<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\ShippingMethodResource;
use App\Models\ShippingMethod;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin shipping methods — note the hyphen: /admin/shipping-methods.
 */
class ShippingMethodController extends AdminController
{
    private const FIELDS = [
        'name' => ['name', 'text'],
        'carrier' => ['carrier', 'text'],
        'description' => ['description', 'text'],
        'rateType' => ['rate_type', 'text'],
        'flatRate' => ['flat_rate', 'number'],
        'freeAbove' => ['free_above', 'nullableNumber'],
        'estimatedDays' => ['estimated_days', 'text'],
        'isActive' => ['is_active', 'bool'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(ShippingMethodResource::collection(ShippingMethod::query()->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);
        $method = Fields::apply(new ShippingMethod, $request->all(), self::FIELDS);
        $this->normalise($method);
        $method->save();

        return ApiResponse::created(new ShippingMethodResource($method->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);
        $method = ShippingMethod::query()->findOrFail($id);
        Fields::apply($method, $request->all(), self::FIELDS);
        $this->normalise($method);
        $method->save();

        return ApiResponse::ok(new ShippingMethodResource($method->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        ShippingMethod::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    private function normalise(ShippingMethod $method): void
    {
        if (! in_array($method->rate_type, ['flat', 'free', 'calculated'], true)) {
            $method->rate_type = 'flat';
        }
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';
        $request->validate([
            'name' => [$presence, 'string', 'regex:/\S/', 'max:191'],
            'rateType' => ['nullable', 'in:flat,free,calculated'],
            'flatRate' => ['nullable', 'numeric', 'min:0'],
            'freeAbove' => ['nullable', 'numeric', 'min:0'],
        ]);
    }
}
