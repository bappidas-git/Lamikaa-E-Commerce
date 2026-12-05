<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * Concern (doc 03 §3.4). No timestamps. Column `sort_order` ⇒ JSON key `order`.
 */
class Concern extends Model
{
    protected $table = 'concerns';

    public $timestamps = false;

    protected $fillable = ['slug', 'name', 'sort_order'];

    protected $attributes = ['sort_order' => 0];

    protected function casts(): array
    {
        return ['sort_order' => 'integer'];
    }
}
