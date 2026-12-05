<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Category extends Model
{
    protected $table = 'categories';

    protected $fillable = [
        'slug', 'name', 'display_name', 'description', 'image', 'hero_image', 'kind',
        'parent_id', 'is_active', 'sort_order', 'show_in_main_menu', 'menu_order',
    ];

    protected $attributes = [
        'display_name' => '',
        'description' => '',
        'image' => '',
        'hero_image' => '',
        'kind' => 'products',
        'is_active' => true,
        'sort_order' => 0,
        'show_in_main_menu' => false,
        'menu_order' => 0,
    ];

    protected function casts(): array
    {
        return [
            'parent_id' => 'integer',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
            'show_in_main_menu' => 'boolean',
            'menu_order' => 'integer',
        ];
    }

    public function parent(): BelongsTo
    {
        return $this->belongsTo(Category::class, 'parent_id');
    }

    public function children(): HasMany
    {
        return $this->hasMany(Category::class, 'parent_id');
    }
}
