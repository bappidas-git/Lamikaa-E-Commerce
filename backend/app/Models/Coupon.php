<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class Coupon extends Model
{
    protected $table = 'coupons';

    protected $fillable = [
        'code', 'description', 'type', 'value', 'min_order_amount', 'max_discount',
        'usage_limit', 'used_count', 'per_user_limit', 'is_active', 'expires_at',
    ];

    protected $attributes = [
        'description' => '',
        'min_order_amount' => 0,
        'used_count' => 0,
        'is_active' => true,
    ];

    protected function casts(): array
    {
        return [
            'value' => 'float',
            'min_order_amount' => 'float',
            'max_discount' => 'float',
            'usage_limit' => 'integer',
            'used_count' => 'integer',
            'per_user_limit' => 'integer',
            'is_active' => 'boolean',
            'expires_at' => 'datetime',
        ];
    }

    /** Codes are stored trimmed and upper-cased. */
    public static function normalizeCode(mixed $code): string
    {
        return mb_strtoupper(trim((string) $code));
    }
}
