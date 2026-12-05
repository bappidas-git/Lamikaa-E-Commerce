<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Review extends Model
{
    protected $table = 'reviews';

    protected $fillable = [
        'product_id', 'user_id', 'user_name', 'rating', 'title', 'body', 'status', 'source',
        'is_sample', 'is_verified_purchase', 'featured', 'helpful_count', 'avatar', 'photos',
        'order_id', 'order_number',
    ];

    protected $attributes = [
        'title' => '',
        'body' => '',
        'status' => 'pending',
        'source' => 'customer',
        'is_sample' => false,
        'is_verified_purchase' => false,
        'featured' => false,
        'helpful_count' => 0,
        'photos' => '[]',
    ];

    protected function casts(): array
    {
        return [
            'product_id' => 'integer',
            'user_id' => 'integer',
            'rating' => 'integer',
            'is_sample' => 'boolean',
            'is_verified_purchase' => 'boolean',
            'featured' => 'boolean',
            'helpful_count' => 'integer',
            'photos' => 'array',
            'order_id' => 'integer',
        ];
    }

    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }
}
