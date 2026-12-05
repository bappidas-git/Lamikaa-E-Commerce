<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class ShippingMethod extends Model
{
    protected $table = 'shipping_methods';

    protected $fillable = [
        'name', 'carrier', 'description', 'rate_type', 'flat_rate', 'free_above',
        'estimated_days', 'is_active',
    ];

    protected $attributes = [
        'carrier' => '',
        'description' => '',
        'rate_type' => 'flat',
        'flat_rate' => 0,
        'estimated_days' => '',
        'is_active' => true,
    ];

    protected function casts(): array
    {
        return [
            'flat_rate' => 'float',
            'free_above' => 'float',
            'is_active' => 'boolean',
        ];
    }

    /**
     * Shipping cost for a pre-discount subtotal (doc 06 §2.1 step 5):
     * free when rateType is "free" or freeAbove > 0 and subtotal ≥ freeAbove; else flatRate.
     */
    public function costFor(float $subtotal): float
    {
        $freeAbove = (float) ($this->free_above ?? 0);

        if ($this->rate_type === 'free' || ($freeAbove > 0 && $subtotal >= $freeAbove)) {
            return 0.0;
        }

        return (float) $this->flat_rate;
    }
}
