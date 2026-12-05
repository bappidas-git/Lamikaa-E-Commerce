<?php

namespace Database\Seeders;

use App\Models\Product;
use App\Models\User;
use App\Models\WishlistItem;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class WishlistSeeder extends TableSeeder
{
    public function run(): void
    {
        $userIds = User::query()->pluck('id')->all();
        $productIds = Product::query()->pluck('id')->all();
        $seen = [];

        foreach ($this->rows('wishlist') as $row) {
            $userId = DbJson::userId($row['userId'] ?? null);
            $productId = Input::nullableInt($row['productId'] ?? null);
            if (! in_array($userId, $userIds, true) || ! in_array($productId, $productIds, true)
                || isset($seen[$userId][$productId])) {
                continue;
            }
            $seen[$userId][$productId] = true;

            // The row's product snapshot is not stored — the API joins the live product.
            $this->insert(new WishlistItem, ['createdAt' => $row['addedAt'] ?? $row['createdAt'] ?? null], [
                'id' => (int) $row['id'],
                'user_id' => $userId,
                'product_id' => $productId,
            ]);
        }
    }
}
