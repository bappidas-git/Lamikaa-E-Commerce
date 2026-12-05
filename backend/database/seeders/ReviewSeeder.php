<?php

namespace Database\Seeders;

use App\Models\Order;
use App\Models\Product;
use App\Models\Review;
use App\Models\User;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;

class ReviewSeeder extends TableSeeder
{
    public function run(): void
    {
        $productIds = Product::query()->pluck('id')->all();
        $userIds = User::query()->pluck('id')->all();
        $orderIds = Order::query()->pluck('id')->all();

        foreach ($this->rows('reviews') as $row) {
            $productId = Input::int($row['productId'] ?? 0);
            if (! in_array($productId, $productIds, true)) {
                continue;
            }
            $userId = DbJson::userId($row['userId'] ?? null);
            $orderId = Input::nullableInt($row['orderId'] ?? null);
            $hasOrder = in_array($orderId, $orderIds, true);

            $this->insert(new Review, $row, [
                'id' => (int) $row['id'],
                'product_id' => $productId,
                'user_id' => in_array($userId, $userIds, true) ? $userId : null,
                'user_name' => Input::text($row['userName'] ?? ''),
                'rating' => max(1, min(5, Input::int($row['rating'] ?? 5))),
                'title' => Input::text($row['title'] ?? ''),
                'body' => Input::text($row['body'] ?? ''),
                'status' => in_array($row['status'] ?? null, ['pending', 'approved', 'rejected'], true) ? $row['status'] : 'pending',
                'source' => ($row['source'] ?? 'customer') === 'admin' ? 'admin' : 'customer',
                'is_sample' => Input::bool($row['isSample'] ?? false),
                'is_verified_purchase' => Input::bool($row['isVerifiedPurchase'] ?? false),
                'featured' => Input::bool($row['featured'] ?? false),
                'helpful_count' => Input::int($row['helpfulCount'] ?? 0),
                'avatar' => Input::nullableText($row['avatar'] ?? null),
                'photos' => Input::list($row['photos'] ?? []),
                'order_id' => $hasOrder ? $orderId : null,
                'order_number' => $hasOrder ? Input::nullableText($row['orderNumber'] ?? null) : null,
            ]);
        }
    }
}
