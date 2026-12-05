<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Order extends Model
{
    protected $table = 'orders';

    protected $fillable = [
        'order_number', 'user_id', 'items', 'shipping_address', 'billing_address', 'subtotal',
        'discount_amount', 'coupon_code', 'coupon_restored', 'shipping_amount', 'tax_amount',
        'cod_fee', 'total', 'store_credit_used', 'store_credit_returned', 'amount_payable',
        'payment_method', 'payment_status', 'fulfillment_status', 'shipping_status',
        'tracking_number', 'tracking_url', 'shiprocket_order_id', 'notes', 'status_history',
        'delivered_at', 'cancelled_at', 'cancel_reason', 'recall', 'refund_status', 'refund_method',
        'pending_refund', 'refunded_amount', 'refund_completed_at',
    ];

    protected $attributes = [
        'discount_amount' => 0,
        'coupon_restored' => false,
        'shipping_amount' => 0,
        'tax_amount' => 0,
        'cod_fee' => 0,
        'store_credit_used' => 0,
        'store_credit_returned' => false,
        'payment_status' => 'pending',
        'fulfillment_status' => 'unfulfilled',
        'shipping_status' => 'pending',
        'notes' => '',
        'status_history' => '[]',
        'refunded_amount' => 0,
    ];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'items' => 'array',
            'shipping_address' => 'array',
            'billing_address' => 'array',
            'subtotal' => 'float',
            'discount_amount' => 'float',
            'coupon_restored' => 'boolean',
            'shipping_amount' => 'float',
            'tax_amount' => 'float',
            'cod_fee' => 'float',
            'total' => 'float',
            'store_credit_used' => 'float',
            'store_credit_returned' => 'boolean',
            'amount_payable' => 'float',
            'status_history' => 'array',
            'delivered_at' => 'datetime',
            'cancelled_at' => 'datetime',
            'recall' => 'array',
            'pending_refund' => 'array',
            'refunded_amount' => 'float',
            'refund_completed_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    /** One payment row per order. */
    public function payment(): HasOne
    {
        return $this->hasOne(Payment::class);
    }

    public function returns(): HasMany
    {
        return $this->hasMany(OrderReturn::class);
    }

    public function addEvents(array ...$entries): void
    {
        $history = $this->status_history ?? [];
        foreach ($entries as $entry) {
            $history[] = $entry;
        }
        $this->status_history = array_values($history);
    }
}
