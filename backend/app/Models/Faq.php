<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * FAQ (doc 03 §3.7). `group` is a reserved SQL word, so the column is
 * `faq_group`; the JSON key stays `group`.
 */
class Faq extends Model
{
    protected $table = 'faqs';

    protected $fillable = [
        'question', 'answer', 'faq_group', 'placements', 'product_ids', 'is_active', 'sort_order',
    ];

    protected $attributes = [
        'answer' => '',
        'faq_group' => 'general',
        'placements' => '[]',
        'product_ids' => '[]',
        'is_active' => true,
        'sort_order' => 0,
    ];

    protected function casts(): array
    {
        return [
            'placements' => 'array',
            'product_ids' => 'array',
            'is_active' => 'boolean',
            'sort_order' => 'integer',
        ];
    }
}
