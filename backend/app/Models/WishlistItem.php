<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Wishlist row (doc 03 §3.18). Only created_at is stored (JSON key `addedAt`);
 * everything else in the response is read live from the product.
 */
class WishlistItem extends Model
{
    public const UPDATED_AT = null;

    protected $table = 'wishlist_items';

    protected $fillable = ['user_id', 'product_id'];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'product_id' => 'integer',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
