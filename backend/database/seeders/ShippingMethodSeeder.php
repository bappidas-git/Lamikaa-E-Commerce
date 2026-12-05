<?php

namespace Database\Seeders;

use App\Models\ShippingMethod;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class ShippingMethodSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('shipping_methods') as $row) {
            $this->insert(new ShippingMethod, $row, [
                'id' => (int) $row['id'],
                'name' => Input::text($row['name'] ?? ''),
                'carrier' => Input::text($row['carrier'] ?? ''),
                'description' => Input::text($row['description'] ?? ''),
                'rate_type' => in_array($row['rateType'] ?? null, ['flat', 'free', 'calculated'], true) ? $row['rateType'] : 'flat',
                'flat_rate' => Input::number($row['flatRate'] ?? 0),
                'free_above' => Input::nullableNumber($row['freeAbove'] ?? null),
                'estimated_days' => Input::text($row['estimatedDays'] ?? ''),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
            ]);
        }
    }
}
