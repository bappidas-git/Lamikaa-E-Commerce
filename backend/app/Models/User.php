<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Laravel\Sanctum\HasApiTokens;

/**
 * A storefront customer (doc 03 §3.2).
 */
class User extends Authenticatable
{
    use HasApiTokens;

    protected $table = 'users';

    protected $fillable = [
        'email', 'password', 'first_name', 'last_name', 'phone', 'avatar',
        'addresses', 'is_active', 'store_credit',
    ];

    protected $hidden = ['password'];

    protected $attributes = [
        'first_name' => '',
        'last_name' => '',
        'phone' => '',
        'addresses' => '[]',
        'is_active' => true,
        'store_credit' => 0,
    ];

    protected function casts(): array
    {
        return [
            'password' => 'hashed',
            'addresses' => 'array',
            'is_active' => 'boolean',
            'store_credit' => 'float',
        ];
    }

    public function orders(): HasMany
    {
        return $this->hasMany(Order::class);
    }

    public function walletTransactions(): HasMany
    {
        return $this->hasMany(WalletTransaction::class);
    }

    public function cartItems(): HasMany
    {
        return $this->hasMany(CartItem::class);
    }

    public function wishlistItems(): HasMany
    {
        return $this->hasMany(WishlistItem::class);
    }

    public function reviews(): HasMany
    {
        return $this->hasMany(Review::class);
    }

    public function fullName(): string
    {
        return trim($this->first_name.' '.$this->last_name);
    }
}
