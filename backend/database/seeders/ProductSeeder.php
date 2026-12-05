<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Services\ProductPayload;
use Database\Seeders\Support\TableSeeder;

class ProductSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('products') as $row) {
            // Same mapping as the admin form; recomputes images/image from media and normalises id lists.
            $product = ProductPayload::apply(new Product, $row);
            $product->id = (int) $row['id'];
            $product->rating = 0;          // recomputed from the seeded reviews afterwards
            $product->total_reviews = 0;
            $this->insert($product, $row, []);
        }
    }
}
