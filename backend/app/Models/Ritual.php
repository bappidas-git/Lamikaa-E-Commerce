<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Ritual extends Model
{
    protected $table = 'rituals';

    protected $fillable = [
        'slug', 'name', 'tagline', 'story', 'image', 'duration', 'category_id', 'steps',
        'is_active', 'sort_order',
    ];

    protected $attributes = [
        'tagline' => '',
        'story' => '',
        'image' => '',
        'duration' => '',
        'steps' => '[]',
        'is_active' => true,
        'sort_order' => 0,
    ];

    protected function casts(): array
    {
        return [
            'category_id' => 'integer',
            'steps' => 'array',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }

    public function category(): BelongsTo
    {
        return $this->belongsTo(Category::class);
    }
}
