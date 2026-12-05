<?php

namespace Database\Seeders;

use App\Http\Controllers\Api\V1\Storefront\SettingsController;
use App\Models\Category;
use App\Models\Product;
use App\Services\ReviewRatingService;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use InvalidArgumentException;
use RuntimeException;

/**
 * Loads db.json into the tables (doc 07), by profile:
 *
 *   production: catalogue, content documents, settings, shipping methods — nothing else.
 *   staging:    the same + coupon SAMPLE10 + the admin and customers (passwords hashed) + reviews.
 *   full:       everything in the file, test activity included (orders, payments, returns,
 *               refunds, wallet, wishlist, cart, leads) — local development only.
 */
class DbJsonSeeder extends Seeder
{
    public const PROFILES = ['production', 'staging', 'full'];

    private const CATALOGUE = [
        CategorySeeder::class,
        ConcernSeeder::class,
        ProductSeeder::class,
        RitualSeeder::class,
        FaqSeeder::class,
        AnnouncementSeeder::class,
        ShippingMethodSeeder::class,
        SiteDocumentSeeder::class,
    ];

    private const ACCOUNTS = [
        AdminSeeder::class,
        UserSeeder::class,
    ];

    /** Order matters: users → orders → payments / returns / refunds / wallet → reviews (keep their orderId). */
    private const ACTIVITY = [
        OrderSeeder::class,
        PaymentSeeder::class,
        ReturnSeeder::class,
        RefundSeeder::class,
        WalletTransactionSeeder::class,
    ];

    private const AFTER_ACTIVITY = [
        WishlistSeeder::class,
        CartSeeder::class,
        LeadSeeder::class,
    ];

    /** Tables whose AUTO_INCREMENT is moved past the seeded ids. */
    public const TABLES = [
        'categories', 'concerns', 'products', 'rituals', 'faqs', 'announcements', 'shipping_methods',
        'coupons', 'admins', 'users', 'reviews',
        'orders', 'payments', 'returns', 'refunds', 'wallet_transactions', 'wishlist_items', 'cart_items', 'leads',
    ];

    public function run(string $profile = 'full'): void
    {
        if (Product::query()->exists() || Category::query()->exists()) {
            throw new RuntimeException('The catalogue is not empty — seed a fresh database (php artisan migrate:fresh --seed).');
        }

        DB::transaction(fn () => $this->seed($profile));

        $this->finish();
        $this->command?->table(['Table', 'Rows'], self::summary());
    }

    /** Insert the rows for a profile. The caller owns the transaction. */
    public function seed(string $profile): void
    {
        if (! in_array($profile, self::PROFILES, true)) {
            throw new InvalidArgumentException('Unknown db.json profile "'.$profile.'" — use '.implode(', ', self::PROFILES).'.');
        }

        $this->call(self::CATALOGUE);

        if ($profile === 'production') {
            return;
        }

        if ($profile === 'staging') {
            $this->call(CouponSeeder::class, false, ['codes' => ['SAMPLE10']]);
            $this->call(self::ACCOUNTS);
            $this->call(ReviewSeeder::class);

            return;
        }

        $this->call(CouponSeeder::class);
        $this->call(self::ACCOUNTS);
        $this->call(self::ACTIVITY);
        $this->call(ReviewSeeder::class);
        $this->call(self::AFTER_ACTIVITY);
    }

    /** After the transaction: ALTER TABLE commits implicitly. */
    public function finish(): void
    {
        if (in_array(DB::getDriverName(), ['mysql', 'mariadb'], true)) {
            foreach (self::TABLES as $table) {
                $next = (int) DB::table($table)->max('id') + 1;
                DB::statement("ALTER TABLE `{$table}` AUTO_INCREMENT = {$next}");
            }
        }

        $ratings = app(ReviewRatingService::class);
        foreach (Product::query()->pluck('id') as $productId) {
            $ratings->recompute((int) $productId);
        }

        Cache::forget(SettingsController::CACHE_KEY);
    }

    /** @return list<array{0: string, 1: int}> */
    public static function summary(): array
    {
        return collect(self::TABLES)
            ->push('site_documents')
            ->map(fn ($table) => [$table, DB::table($table)->count()])
            ->all();
    }
}
