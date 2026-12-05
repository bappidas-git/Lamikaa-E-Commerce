<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\CouponResource;
use App\Models\Coupon;
use App\Services\CouponService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CouponController extends Controller
{
    /** GET /coupons — active and not expired. */
    public function index(): JsonResponse
    {
        $coupons = Coupon::query()
            ->where('is_active', true)
            ->where(fn ($q) => $q->whereNull('expires_at')->orWhere('expires_at', '>', now()))
            ->orderBy('id')
            ->get();

        return ApiResponse::ok(CouponResource::collection($coupons));
    }

    /** POST /coupons/validate — returns the Coupon itself. Uses the token's user when present. */
    public function validateCode(Request $request, CouponService $coupons): JsonResponse
    {
        $user = auth('customer')->user();
        if ($user && ! $user->is_active) {
            $user = null;
        }

        $amount = is_numeric($request->input('orderAmount')) ? (float) $request->input('orderAmount') : 0.0;
        $coupon = $coupons->check($request->input('code'), $amount, $user);

        return ApiResponse::ok(new CouponResource($coupon));
    }
}
