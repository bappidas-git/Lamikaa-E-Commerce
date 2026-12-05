<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * A return (doc 03 §3.16). `Return` is a reserved word in PHP, hence the name.
 */
class OrderReturn extends Model
{
    protected $table = 'returns';

    protected $fillable = [
        'return_number', 'order_id', 'order_number', 'user_id', 'items', 'reason', 'reason_details',
        'status', 'refund_status', 'refund_method', 'refund_amount', 'deduction_amount', 'restocked',
        'store_credit_credited', 'return_tracking_number', 'return_tracking_url', 'return_carrier',
        'pickup_scheduled_at', 'reject_reason', 'images', 'notes', 'status_history',
    ];

    protected $attributes = [
        'reason_details' => '',
        'status' => 'requested',
        'refund_status' => 'pending',
        'refund_method' => 'original_payment',
        'refund_amount' => 0,
        'deduction_amount' => 0,
        'restocked' => false,
        'store_credit_credited' => false,
        'images' => '[]',
        'notes' => '',
        'status_history' => '[]',
    ];

    protected function casts(): array
    {
        return [
            'order_id' => 'integer',
            'user_id' => 'integer',
            'items' => 'array',
            'refund_amount' => 'float',
            'deduction_amount' => 'float',
            'restocked' => 'boolean',
            'store_credit_credited' => 'boolean',
            'pickup_scheduled_at' => 'datetime',
            'images' => 'array',
            'status_history' => 'array',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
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
