<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Store-credit ledger row (doc 03 §3.15). The ledger is the source of truth;
 * users.store_credit is a cache of Σ credits − Σ debits.
 */
class WalletTransaction extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'wallet_transactions';

    protected $fillable = [
        'user_id', 'type', 'amount', 'reason', 'order_id', 'order_number', 'refund_id',
        'refund_number', 'balance_before', 'balance_after',
    ];

    protected $attributes = ['reason' => ''];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'amount' => 'float',
            'order_id' => 'integer',
            'refund_id' => 'integer',
            'balance_before' => 'float',
            'balance_after' => 'float',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
