<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\CouponResource;
use App\Models\Coupon;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin coupons (doc 05 §3). usedCount starts at 0 and is never changed by an edit.
 */
class CouponController extends AdminController
{
    private const FIELDS = [
        'description' => ['description', 'text'],
        'type' => ['type', 'text'],
        'value' => ['value', 'number'],
        'minOrderAmount' => ['min_order_amount', 'number'],
        'maxDiscount' => ['max_discount', 'nullableNumber'],
        'usageLimit' => ['usage_limit', 'nullableInt'],
        'perUserLimit' => ['per_user_limit', 'nullableInt'],
        'isActive' => ['is_active', 'bool'],
        'expiresAt' => ['expires_at', 'date'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(CouponResource::collection(Coupon::query()->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $this->validateBody($request);

        $coupon = Fields::apply(new Coupon, $request->all(), self::FIELDS);
        $coupon->code = Coupon::normalizeCode($request->input('code'));
        $this->assertCodeFree($coupon->code);
        $coupon->used_count = 0;
        $coupon->save();

        return ApiResponse::created(new CouponResource($coupon->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $this->validateBody($request, partial: true);

        $coupon = Coupon::query()->findOrFail($id);
        $usedCount = $coupon->used_count;
        Fields::apply($coupon, $request->all(), self::FIELDS);
        if ($request->has('code')) {
            $coupon->code = Coupon::normalizeCode($request->input('code'));
            $this->assertCodeFree($coupon->code, $coupon->id);
        }
        $coupon->used_count = $usedCount;
        $coupon->save();

        return ApiResponse::ok(new CouponResource($coupon->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Coupon::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    private function validateBody(Request $request, bool $partial = false): void
    {
        $presence = $partial ? 'sometimes' : 'required';
        $request->validate([
            'code' => [$presence, 'string', 'regex:/\S/', 'max:50'],
            'type' => [$presence, 'in:percentage,fixed'],
            'value' => [$presence, 'numeric', 'gt:0'],
            'minOrderAmount' => ['nullable', 'numeric', 'min:0'],
            'maxDiscount' => ['nullable', 'numeric', 'min:0'],
            'usageLimit' => ['nullable', 'integer', 'min:0'],
            'perUserLimit' => ['nullable', 'integer', 'min:0'],
            'expiresAt' => ['nullable', 'date'],
        ]);
    }

    private function assertCodeFree(string $code, ?int $ignoreId = null): void
    {
        if (Coupon::query()->where('code', $code)->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists()) {
            throw new BusinessRuleException('Coupon code "'.$code.'" already exists');
        }
    }
}
