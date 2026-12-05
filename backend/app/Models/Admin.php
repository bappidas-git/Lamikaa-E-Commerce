<?php

namespace App\Models;

use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * An admin-panel user (doc 03 §3.1). Separate table from customers so the two
 * kinds of token can never be used for each other's routes.
 */
class Admin extends Authenticatable
{
    use HasApiTokens;

    protected $table = 'admins';

    protected $fillable = [
        'email', 'password', 'first_name', 'last_name', 'role', 'is_active', 'last_login_at',
    ];

    protected $hidden = ['password'];

    protected $attributes = [
        'first_name' => '',
        'last_name' => '',
        'role' => 'super_admin',
        'is_active' => true,
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'is_active' => 'boolean',
            'last_login_at' => 'datetime',
        ];
    }

    /** The acting admin's display name for timelines: "First Last", fallback email. */
    public function displayName(): string
    {
        $name = trim($this->first_name.' '.$this->last_name);

        return $name !== '' ? $name : (string) $this->email;
    }
}
