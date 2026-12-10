<?php

namespace Tests\Feature;

use App\Models\Product;
use App\Models\User;
use App\Models\WishlistItem;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

/**
 * A wishlist row (doc 04 §7) carries every merchant flag the storefront card
 * prints — Featured, New, Trending and Hot — read from the live product. It
 * used to carry only Trending and Hot, so a signed-in customer's wishlist lost
 * the other two marks.
 */
class WishlistFlagsTest extends TestCase
{
    use RefreshDatabase;

    private function customer(): User
    {
        $user = User::query()->create(['email' => 'asha@example.com', 'password' => 'secret-password']);
        Sanctum::actingAs($user, ['*'], 'customer');

        return $user;
    }

    private function product(array $flags): Product
    {
        return Product::query()->create([
            'slug' => 'black-rice-face-wash',
            'name' => 'Black Rice Face Wash',
            'price' => 390,
        ] + $flags);
    }

    public function test_the_wishlist_reads_all_four_flags_from_the_live_product(): void
    {
        $user = $this->customer();
        $product = $this->product(['featured' => true, 'is_new' => true, 'trending' => false, 'hot' => true]);
        WishlistItem::query()->create(['user_id' => $user->id, 'product_id' => $product->id]);

        $this->getJson('/api/v1/wishlist')
            ->assertOk()
            ->assertJsonPath('data.0.productId', $product->id)
            ->assertJsonPath('data.0.featured', true)
            ->assertJsonPath('data.0.isNew', true)
            ->assertJsonPath('data.0.trending', false)
            ->assertJsonPath('data.0.hot', true);

        // A flag the merchant turns off after the product was saved is off on
        // the next read: the row is built from the product, not stored.
        $product->update(['featured' => false]);

        $this->getJson('/api/v1/wishlist')->assertJsonPath('data.0.featured', false);
    }

    public function test_saving_a_product_answers_with_all_four_flags(): void
    {
        $this->customer();
        $product = $this->product(['featured' => false, 'is_new' => true, 'trending' => true, 'hot' => false]);

        $this->postJson('/api/v1/wishlist', ['productId' => $product->id])
            ->assertCreated()
            ->assertJsonPath('data.featured', false)
            ->assertJsonPath('data.isNew', true)
            ->assertJsonPath('data.trending', true)
            ->assertJsonPath('data.hot', false);
    }
}
