<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Payment extends Model
{
    protected $table = 'payments';

    protected $fillable = [
        'order_id', 'order_number', 'user_id', 'amount', 'currency', 'payment_method', 'gateway',
        'transaction_id', 'gateway_order_id', 'status', 'store_credit_applied', 'gateway_response',
        'pending_refund', 'refund_amount', 'refund_reason', 'refunds',
    ];

    protected $attributes = [
        'currency' => 'INR',
        'status' => 'pending',
        'store_credit_applied' => 0,
        'gateway_response' => '{}',
        'refund_amount' => 0,
        'refund_reason' => '',
        'refunds' => '[]',
    ];

    protected function casts(): array
    {
        return [
            'order_id' => 'integer',
            'user_id' => 'integer',
            'amount' => 'float',
            'store_credit_applied' => 'float',
            'gateway_response' => 'array',
            'pending_refund' => 'array',
            'refund_amount' => 'float',
            'refunds' => 'array',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    /** What the payment still holds: amount − refundAmount. */
    public function remaining(): float
    {
        return round((float) $this->amount - (float) $this->refund_amount, 2);
    }

    public function isFullyRefunded(): bool
    {
        return (float) $this->refund_amount >= (float) $this->amount;
    }
}
