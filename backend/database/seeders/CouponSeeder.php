<?php

namespace Database\Seeders;

use App\Models\Coupon;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class CouponSeeder extends TableSeeder
{
    /**
     * @param  list<string>|null  $codes  only these codes (the staging profile seeds SAMPLE10 alone)
     */
    public function run(?array $codes = null): void
    {
        $codes = $codes === null ? null : array_map(Coupon::normalizeCode(...), $codes);

        foreach ($this->rows('coupons') as $row) {
            $code = Coupon::normalizeCode($row['code'] ?? '');
            if ($code === '' || ($codes !== null && ! in_array($code, $codes, true))) {
                continue;
            }

            $this->insert(new Coupon, $row, [
                'id' => (int) $row['id'],
                'code' => $code,
                'description' => Input::text($row['description'] ?? ''),
                'type' => ($row['type'] ?? 'percentage') === 'fixed' ? 'fixed' : 'percentage',
                'value' => Input::number($row['value'] ?? 0),
                'min_order_amount' => Input::number($row['minOrderAmount'] ?? 0),
                'max_discount' => Input::nullableNumber($row['maxDiscount'] ?? null) ?: null,
                'usage_limit' => Input::nullableInt($row['usageLimit'] ?? null) ?: null,
                'used_count' => 0,       // counted from the seeded orders by OrderSeeder
                'per_user_limit' => Input::nullableInt($row['perUserLimit'] ?? null) ?: null,
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'expires_at' => Input::date($row['expiresAt'] ?? null),
            ]);
        }
    }
}
