<?php

namespace Database\Seeders;

use App\Models\CartItem;
use App\Models\Product;
use App\Models\User;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class CartSeeder extends TableSeeder
{
    public function run(): void
    {
        $userIds = User::query()->pluck('id')->all();
        $productIds = Product::query()->pluck('id')->all();

        foreach ($this->rows('cart') as $row) {
            $userId = DbJson::userId($row['userId'] ?? null);
            $productId = Input::nullableInt($row['productId'] ?? null);
            if (! in_array($userId, $userIds, true) || ! in_array($productId, $productIds, true)) {
                continue;
            }

            $this->insert(new CartItem, $row, [
                'id' => (int) $row['id'],
                'user_id' => $userId,
                'product_id' => $productId,
                'variant_id' => Input::nullableText($row['variantId'] ?? null),
                'variant_name' => Input::nullableText($row['variantName'] ?? null),
                'name' => Input::text($row['name'] ?? ''),
                'image' => Input::text($row['image'] ?? ''),
                'price' => Input::number($row['price'] ?? 0),
                'compare_price' => Input::number($row['comparePrice'] ?? 0),
                'currency' => Input::text($row['currency'] ?? null, 'INR'),
                'quantity' => max(1, Input::int($row['quantity'] ?? 1, 1)),
            ]);
        }
    }
}
