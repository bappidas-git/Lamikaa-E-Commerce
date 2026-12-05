<?php

namespace App\Console\Commands;

use App\Models\Admin;
use App\Models\Announcement;
use App\Models\Category;
use App\Models\Concern;
use App\Models\Coupon;
use App\Models\Faq;
use App\Models\Product;
use App\Models\Review;
use App\Models\Ritual;
use App\Models\ShippingMethod;
use App\Models\User;
use App\Services\ProductPayload;
use App\Services\ReviewRatingService;
use App\Services\SiteDocuments;
use App\Support\Input;
use Illuminate\Console\Command;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

/**
 * Loads the localhost `db.json` into MySQL (doc 07).
 *
 *   production: catalogue, content documents, settings, shipping methods — nothing else.
 *   staging:    the same + coupon SAMPLE10 + the admin and customers (passwords hashed) + reviews.
 */
class ImportDbJson extends Command
{
    protected $signature = 'lamikaa:import-db-json
                            {path : Path to db.json}
                            {--profile=production : production or staging}
                            {--force : Run even when the catalogue is not empty}';

    protected $description = 'Import the catalogue, content and settings from the frontend db.json (doc 07)';

    private const SEQUENCED = [
        'categories', 'concerns', 'products', 'rituals', 'faqs', 'announcements', 'shipping_methods',
        'coupons', 'admins', 'users', 'reviews',
    ];

    public function handle(SiteDocuments $documents, ReviewRatingService $ratings): int
    {
        $path = (string) $this->argument('path');
        $profile = (string) $this->option('profile');

        if (! in_array($profile, ['production', 'staging'], true)) {
            $this->error('--profile must be "production" or "staging".');

            return self::FAILURE;
        }
        if (! is_file($path) || ! is_readable($path)) {
            $this->error("Cannot read {$path}");

            return self::FAILURE;
        }

        $raw = file_get_contents($path);
        $db = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
        $objects = json_decode($raw, false, flags: JSON_THROW_ON_ERROR);   // keeps {} vs [] for the documents

        $nonEmpty = Product::query()->exists() || Category::query()->exists();
        if ($nonEmpty && ! $this->option('force')) {
            $this->error('The catalogue is not empty. Re-run with --force to import anyway (never on production after go-live).');

            return self::FAILURE;
        }

        DB::transaction(function () use ($db, $objects, $profile, $documents) {
            if ($this->option('force')) {
                $this->wipe();
            }

            $this->importCategories($db['categories'] ?? []);
            $this->importConcerns($db['concerns'] ?? []);
            $this->importProducts($db['products'] ?? []);
            $this->importRituals($db['rituals'] ?? []);
            $this->importFaqs($db['faqs'] ?? []);
            $this->importAnnouncements($db['announcements'] ?? []);
            $this->importShippingMethods($db['shipping_methods'] ?? []);

            foreach ([
                'siteContent' => SiteDocuments::CONTENT,
                'heroConfig' => SiteDocuments::HERO,
                'dealsConfig' => SiteDocuments::DEALS,
                'settings' => SiteDocuments::SETTINGS,
            ] as $source => $key) {
                if (isset($objects->{$source}) && is_object($objects->{$source})) {
                    $documents->put($key, $objects->{$source});
                }
            }

            if ($profile === 'staging') {
                $this->importCoupons(array_filter($db['coupons'] ?? [], fn ($c) => Coupon::normalizeCode($c['code'] ?? '') === 'SAMPLE10'));
                $this->importAdmins($db['admins'] ?? []);
                $this->importUsers($db['users'] ?? []);
                $this->importReviews($db['reviews'] ?? []);
            }
        });

        // Outside the transaction: ALTER TABLE commits implicitly.
        if (DB::getDriverName() === 'mysql' || DB::getDriverName() === 'mariadb') {
            foreach (self::SEQUENCED as $table) {
                $next = (int) DB::table($table)->max('id') + 1;
                DB::statement("ALTER TABLE `{$table}` AUTO_INCREMENT = {$next}");
            }
        }

        foreach (Product::query()->pluck('id') as $productId) {
            $ratings->recompute((int) $productId);
        }

        Cache::forget(\App\Http\Controllers\Api\V1\Storefront\SettingsController::CACHE_KEY);

        $this->table(['Table', 'Rows'], collect(self::SEQUENCED)
            ->map(fn ($t) => [$t, DB::table($t)->count()])
            ->push(['site_documents', DB::table('site_documents')->count()])
            ->all());
        $this->info("Imported db.json with the {$profile} profile.");

        return self::SUCCESS;
    }

    private function wipe(): void
    {
        foreach (['reviews', 'wishlist_items', 'cart_items', 'rituals', 'faqs', 'announcements', 'concerns',
            'shipping_methods', 'site_documents'] as $table) {
            DB::table($table)->delete();
        }
        if (! DB::table('orders')->exists()) {
            DB::table('products')->delete();
            DB::table('categories')->whereNotNull('parent_id')->delete();
            DB::table('categories')->delete();
        } else {
            throw new \RuntimeException('Orders exist — refusing to replace the catalogue they reference.');
        }
    }

    private function importCategories(array $rows): void
    {
        // Parents before children.
        usort($rows, fn ($a, $b) => (($a['parentId'] ?? null) === null ? 0 : 1) <=> (($b['parentId'] ?? null) === null ? 0 : 1));

        foreach ($rows as $row) {
            $this->insert(new Category, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => trim(Input::text($row['name'] ?? '')),
                'display_name' => Input::text($row['displayName'] ?? ''),
                'description' => Input::text($row['description'] ?? ''),
                'image' => Input::text($row['image'] ?? ''),
                'hero_image' => Input::text($row['heroImage'] ?? ''),
                'kind' => in_array($row['kind'] ?? null, ['products', 'rituals'], true) ? $row['kind'] : 'products',
                'parent_id' => Input::nullableInt($row['parentId'] ?? null),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
                'show_in_main_menu' => Input::bool($row['showInMainMenu'] ?? false),
                'menu_order' => Input::int($row['menuOrder'] ?? 0),
            ]);
        }
    }

    private function importConcerns(array $rows): void
    {
        foreach ($rows as $row) {
            $this->insert(new Concern, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => Input::text($row['name'] ?? ''),
                'sort_order' => Input::int($row['order'] ?? 0),
            ]);
        }
    }

    private function importProducts(array $rows): void
    {
        foreach ($rows as $row) {
            // Same mapping as the admin form; recomputes images/image from media and normalises id lists.
            $product = ProductPayload::apply(new Product, $row);
            $product->id = (int) $row['id'];
            $product->rating = 0;          // recomputed from the imported reviews afterwards
            $product->total_reviews = 0;
            $this->insert($product, $row, []);
        }
    }

    private function importRituals(array $rows): void
    {
        foreach ($rows as $row) {
            $this->insert(new Ritual, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => Input::text($row['name'] ?? ''),
                'tagline' => Input::text($row['tagline'] ?? ''),
                'story' => Input::text($row['story'] ?? ''),
                'image' => Input::text($row['image'] ?? ''),
                'duration' => Input::text($row['duration'] ?? ''),
                'category_id' => Input::nullableInt($row['categoryId'] ?? null),
                'steps' => Input::list($row['steps'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
            ]);
        }
    }

    private function importFaqs(array $rows): void
    {
        foreach ($rows as $row) {
            $group = Input::text($row['group'] ?? '');
            $this->insert(new Faq, $row, [
                'id' => (int) $row['id'],
                'question' => Input::text($row['question'] ?? ''),
                'answer' => Input::text($row['answer'] ?? ''),
                'faq_group' => $group !== '' ? $group : 'general',
                'placements' => Input::list($row['placements'] ?? []),
                'product_ids' => Input::intList($row['productIds'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
            ]);
        }
    }

    private function importAnnouncements(array $rows): void
    {
        foreach ($rows as $row) {
            $this->insert(new Announcement, $row, [
                'id' => (int) $row['id'],
                'text' => Input::text($row['text'] ?? ''),
                'link' => Input::text($row['link'] ?? ''),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
                'starts_at' => Input::date($row['startsAt'] ?? null),
                'ends_at' => Input::date($row['endsAt'] ?? null),
            ]);
        }
    }

    private function importShippingMethods(array $rows): void
    {
        foreach ($rows as $row) {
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

    private function importCoupons(array $rows): void
    {
        foreach ($rows as $row) {
            $this->insert(new Coupon, $row, [
                'id' => (int) $row['id'],
                'code' => Coupon::normalizeCode($row['code'] ?? ''),
                'description' => Input::text($row['description'] ?? ''),
                'type' => ($row['type'] ?? 'percentage') === 'fixed' ? 'fixed' : 'percentage',
                'value' => Input::number($row['value'] ?? 0),
                'min_order_amount' => Input::number($row['minOrderAmount'] ?? 0),
                'max_discount' => Input::nullableNumber($row['maxDiscount'] ?? null) ?: null,
                'usage_limit' => Input::nullableInt($row['usageLimit'] ?? null) ?: null,
                'used_count' => 0,       // no orders are imported
                'per_user_limit' => Input::nullableInt($row['perUserLimit'] ?? null) ?: null,
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'expires_at' => Input::date($row['expiresAt'] ?? null),
            ]);
        }
    }

    private function importAdmins(array $rows): void
    {
        foreach ($rows as $row) {
            $this->insert(new Admin, $row, [
                'id' => (int) $row['id'],
                'email' => Input::email($row['email'] ?? ''),
                'password' => Hash::make((string) ($row['password'] ?? '')),
                'first_name' => Input::text($row['firstName'] ?? ''),
                'last_name' => Input::text($row['lastName'] ?? ''),
                'role' => 'super_admin',
                'is_active' => Input::bool($row['isActive'] ?? true, true),
            ]);
        }
    }

    private function importUsers(array $rows): void
    {
        $seen = [];
        foreach ($rows as $row) {
            $email = Input::email($row['email'] ?? '');
            if ($email === '' || isset($seen[$email])) {
                $this->warn("Skipped user #{$row['id']}: duplicate email {$email} (emails are one account, case-insensitively).");

                continue;
            }
            $seen[$email] = true;

            $this->insert(new User, $row, [
                'id' => (int) $row['id'],
                'email' => $email,
                'password' => Hash::make((string) ($row['password'] ?? '')),
                'first_name' => Input::text($row['firstName'] ?? ''),
                'last_name' => Input::text($row['lastName'] ?? ''),
                'phone' => Input::text($row['phone'] ?? ''),
                'avatar' => Input::nullableText($row['avatar'] ?? null),
                'addresses' => Input::list($row['addresses'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'store_credit' => 0,     // the balance is the wallet ledger, which is not imported
            ]);
        }
    }

    private function importReviews(array $rows): void
    {
        $productIds = Product::query()->pluck('id')->all();
        $userIds = User::query()->pluck('id')->all();

        foreach ($rows as $row) {
            $productId = Input::int($row['productId'] ?? 0);
            if (! in_array($productId, $productIds, true)) {
                continue;
            }
            $userId = Input::nullableInt($row['userId'] ?? null);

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
                'order_id' => null,
                'order_number' => null,
            ]);
        }
    }

    /** Save with the original id and the file's createdAt / updatedAt. */
    private function insert(Model $model, array $row, array $attributes): void
    {
        foreach ($attributes as $column => $value) {
            $model->{$column} = $value;
        }

        if ($model->usesTimestamps()) {
            $model->timestamps = false;
            $created = $this->timestamp($row['createdAt'] ?? null) ?? now();
            if ($column = $model->getCreatedAtColumn()) {
                $model->{$column} = $created;
            }
            if ($column = $model->getUpdatedAtColumn()) {
                $model->{$column} = $this->timestamp($row['updatedAt'] ?? null) ?? $created;
            }
        }
        $model->save();
    }

    private function timestamp(mixed $value): ?Carbon
    {
        return Input::date($value);
    }
}
