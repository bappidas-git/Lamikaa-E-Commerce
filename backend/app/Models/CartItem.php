<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CartItem extends Model
{
    protected $table = 'cart_items';

    protected $fillable = [
        'user_id', 'product_id', 'variant_id', 'variant_name', 'name', 'image', 'price',
        'compare_price', 'currency', 'quantity',
    ];

    protected $attributes = [
        'image' => '',
        'price' => 0,
        'compare_price' => 0,
        'currency' => 'INR',
        'quantity' => 1,
    ];

    protected function casts(): array
    {
        return [
            'user_id' => 'integer',
            'product_id' => 'integer',
            'price' => 'float',
            'compare_price' => 'float',
            'quantity' => 'integer',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
