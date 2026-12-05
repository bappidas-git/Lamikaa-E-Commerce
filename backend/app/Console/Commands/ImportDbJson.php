<?php

namespace App\Console\Commands;

use App\Models\Category;
use App\Models\Product;
use Database\Seeders\DbJsonSeeder;
use Database\Seeders\Support\DbJson;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

/**
 * Loads the localhost `db.json` into MySQL (doc 07) with the same seeders `db:seed` uses.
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

    public function handle(): int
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

        DbJson::open($path);

        $nonEmpty = Product::query()->exists() || Category::query()->exists();
        if ($nonEmpty && ! $this->option('force')) {
            $this->error('The catalogue is not empty. Re-run with --force to import anyway (never on production after go-live).');

            return self::FAILURE;
        }

        /** @var DbJsonSeeder $seeder */
        $seeder = $this->laravel->make(DbJsonSeeder::class);
        $seeder->setContainer($this->laravel)->setCommand($this);

        DB::transaction(function () use ($seeder, $profile) {
            if ($this->option('force')) {
                $this->wipe();
            }

            $seeder->seed($profile);
        });

        // Outside the transaction: ALTER TABLE commits implicitly.
        $seeder->finish();

        $this->table(['Table', 'Rows'], DbJsonSeeder::summary());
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
}
