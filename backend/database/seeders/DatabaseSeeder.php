<?php

namespace Database\Seeders;

use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database from db.json (doc 07).
     *
     * production → catalogue, content, settings, shipping methods (create the admin with admin:create)
     * staging    → + SAMPLE10, the admin and customers (hashed passwords), reviews
     * any other  → everything in the file, test orders / payments / refunds / wallet / returns included
     */
    public function run(): void
    {
        $profile = match (true) {
            app()->environment('production') => 'production',
            app()->environment('staging') => 'staging',
            default => 'full',
        };

        $this->call(DbJsonSeeder::class, false, ['profile' => $profile]);
    }
}
