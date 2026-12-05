<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Refund ledger row (doc 03 §3.14). `BY` is reserved, so the column is
 * `actor`; the JSON key is `by`.
 */
class Refund extends Model
{
    protected $table = 'refunds';

    protected $fillable = [
        'refund_number', 'type', 'order_id', 'order_number', 'return_id', 'return_number',
        'payment_id', 'amount', 'method', 'reason', 'reference', 'status', 'coupon_restored',
        'initiated_at', 'settled_at', 'actor',
    ];

    protected $attributes = [
        'reason' => '',
        'status' => 'pending',
        'coupon_restored' => false,
    ];

    protected function casts(): array
    {
        return [
            'order_id' => 'integer',
            'return_id' => 'integer',
            'payment_id' => 'integer',
            'amount' => 'float',
            'coupon_restored' => 'boolean',
            'initiated_at' => 'datetime',
            'settled_at' => 'datetime',
        ];
    }
}
