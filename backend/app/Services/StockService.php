<?php

namespace App\Services;

use App\Models\Product;

/**
 * Stock (doc 06 §3). A variant's stock lives inside the `variants` JSON:
 * read the array, change the one entry, write it back — under the row lock.
 */
class StockService
{
    /** Decrement a locked product (and its variant when the line has one). */
    public function decrement(Product $product, mixed $variantId, int $quantity): void
    {
        $this->adjust($product, $variantId, -$quantity);
    }

    /**
     * Put order/return lines back in stock. Products are locked in ascending
     * id order; deleted products are skipped and never fail the operation.
     *
     * @param  array<int, array{productId?: mixed, variantId?: mixed, quantity?: mixed}>  $items
     */
    public function restock(array $items): void
    {
        $ids = [];
        foreach ($items as $item) {
            if (isset($item['productId']) && is_numeric($item['productId'])) {
                $ids[] = (int) $item['productId'];
            }
        }
        $ids = array_values(array_unique($ids));
        sort($ids);

        if ($ids === []) {
            return;
        }

        $products = Product::query()->whereIn('id', $ids)->orderBy('id')->lockForUpdate()->get()->keyBy('id');

        foreach ($items as $item) {
            $product = $products->get((int) ($item['productId'] ?? 0));
            $quantity = (int) ($item['quantity'] ?? 0);

            if (! $product || $quantity <= 0) {
                continue;
            }

            $this->adjust($product, $item['variantId'] ?? null, $quantity);
        }
    }

    private function adjust(Product $product, mixed $variantId, int $delta): void
    {
        $product->stock = (int) $product->stock + $delta;

        if ($variantId !== null && $variantId !== '') {
            $variants = $product->variants ?? [];
            foreach ($variants as $i => $variant) {
                if (is_array($variant) && isset($variant['id']) && (string) $variant['id'] === (string) $variantId) {
                    $variants[$i]['stock'] = (int) ($variant['stock'] ?? 0) + $delta;
                }
            }
            $product->variants = $variants;
        }

        $product->save();
    }
}
