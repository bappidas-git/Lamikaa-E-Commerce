<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\User;
use App\Support\Money;
use App\Support\Timeline;

/**
 * Coupons (doc 04 §4, doc 06 §4).
 */
class CouponService
{
    /**
     * The five checks of POST /coupons/validate, in order — first failure wins.
     *
     * @param  int  $unknownStatus  404 on /coupons/validate, 422 inside POST /orders
     */
    public function check(mixed $code, float $orderAmount, ?User $user, bool $lock = false, int $unknownStatus = 404): Coupon
    {
        $normalized = Coupon::normalizeCode($code);

        $query = Coupon::query()->where('code', $normalized)->where('is_active', true);
        if ($lock) {
            $query->lockForUpdate();
        }

        /** @var Coupon|null $coupon */
        $coupon = $normalized === '' ? null : $query->first();

        // 1 — no active coupon with that code
        if (! $coupon) {
            throw new BusinessRuleException('Invalid coupon code', $unknownStatus);
        }

        // 2 — expired
        if ($coupon->expires_at !== null && $coupon->expires_at->isPast()) {
            throw new BusinessRuleException('Coupon has expired');
        }

        // 3 — global usage limit (null/0 = unlimited)
        if ((int) $coupon->usage_limit > 0 && (int) $coupon->used_count >= (int) $coupon->usage_limit) {
            throw new BusinessRuleException('Coupon usage limit reached');
        }

        // 4 — per-customer limit (null/0 = unlimited)
        $perUser = (int) $coupon->per_user_limit;
        if ($user && $perUser > 0 && $this->redemptionsBy($user->id, $coupon->code) >= $perUser) {
            throw new BusinessRuleException(
                $perUser === 1
                    ? 'You have already used this coupon'
                    : "You have already used this coupon {$perUser} times"
            );
        }

        // 5 — minimum order amount
        if ($orderAmount < (float) $coupon->min_order_amount) {
            throw new BusinessRuleException('Minimum order amount is '.Money::format($coupon->min_order_amount));
        }

        return $coupon;
    }

    /**
     * A customer's redemptions = their orders with this couponCode where
     * couponRestored = false (a fully cancelled/returned order gives it back).
     */
    public function redemptionsBy(int $userId, string $code): int
    {
        return Order::query()
            ->where('user_id', $userId)
            ->where('coupon_code', Coupon::normalizeCode($code))
            ->where('coupon_restored', false)
            ->count();
    }

    /** Doc 06 §2.1 step 4. */
    public function discountFor(Coupon $coupon, float $subtotal): float
    {
        $raw = $coupon->type === 'percentage'
            ? Money::whole($subtotal * (float) $coupon->value / 100)
            : (float) $coupon->value;

        $cap = (float) $coupon->max_discount > 0 ? (float) $coupon->max_discount : INF;

        return Money::round2(max(0, min($raw, $cap, $subtotal)));
    }

    /** Order placed with the coupon → usedCount + 1. */
    public function redeem(Coupon $coupon): void
    {
        $coupon->used_count = (int) $coupon->used_count + 1;
        $coupon->save();
    }

    /**
     * Give a redemption back (full cancellation / full return): usedCount − 1
     * (not below 0), order.couponRestored = true, at most once per order.
     * Returns the timeline entry to append, or null when nothing was restored.
     * The caller saves the order.
     */
    public function restoreForOrder(Order $order, string $actor): ?array
    {
        if (! $order->coupon_code || $order->coupon_restored) {
            return null;
        }

        $coupon = Coupon::query()->where('code', Coupon::normalizeCode($order->coupon_code))->lockForUpdate()->first();
        if ($coupon) {
            $coupon->used_count = max(0, (int) $coupon->used_count - 1);
            $coupon->save();
        }

        $order->coupon_restored = true;

        return Timeline::entry('Coupon usage restored', $order->coupon_code.' freed for reuse', $actor);
    }
}
