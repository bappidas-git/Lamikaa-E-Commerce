<?php

namespace Database\Seeders\Support;

use App\Support\Input;
use RuntimeException;

/**
 * The frontend's db.json, read once and shared by every seeder (doc 07).
 *
 * Path: config('store.seed_db_json') (SEED_DB_JSON), else storage/app/seed/db.json,
 * else the db.json at the repository root.
 */
class DbJson
{
    private static ?string $path = null;

    private static ?array $rows = null;

    private static ?object $objects = null;

    /** @var array<int, int>|null  user id in the file → id of the account kept for its e-mail */
    private static ?array $userIds = null;

    /** Read a specific file (the import command passes its argument). */
    public static function open(string $path): void
    {
        if (! is_file($path) || ! is_readable($path)) {
            throw new RuntimeException("Cannot read {$path}");
        }

        $raw = file_get_contents($path);
        self::$rows = json_decode($raw, true, flags: JSON_THROW_ON_ERROR);
        self::$objects = json_decode($raw, false, flags: JSON_THROW_ON_ERROR);   // keeps {} vs [] for the documents
        self::$path = $path;
        self::$userIds = null;
    }

    public static function path(): string
    {
        if (self::$path !== null) {
            return self::$path;
        }

        $configured = config('store.seed_db_json');
        if (is_string($configured) && $configured !== '') {
            return $configured;
        }

        $seed = storage_path('app/seed/db.json');

        return is_file($seed) ? $seed : base_path('../db.json');
    }

    /** Rows of one collection, as associative arrays. */
    public static function rows(string $collection): array
    {
        self::load();
        $rows = self::$rows[$collection] ?? [];

        return is_array($rows) ? array_values(array_filter($rows, 'is_array')) : [];
    }

    /** A top-level object (siteContent, heroConfig, dealsConfig, settings) with {} kept as objects. */
    public static function object(string $key): ?object
    {
        self::load();
        $value = self::$objects->{$key} ?? null;

        return is_object($value) ? $value : null;
    }

    /**
     * E-mails are one account case-insensitively (doc 03): the first user row per lower-cased
     * e-mail is kept and later duplicates point at it, so their orders, wallet and wishlist follow.
     * Returns null for an id that is not in the file.
     */
    public static function userId(mixed $id): ?int
    {
        if (self::$userIds === null) {
            $kept = [];
            self::$userIds = [];
            foreach (self::rows('users') as $row) {
                $email = Input::email($row['email'] ?? '');
                $rowId = Input::nullableInt($row['id'] ?? null);
                if ($email === '' || $rowId === null) {
                    continue;
                }
                $kept[$email] ??= $rowId;
                self::$userIds[$rowId] = $kept[$email];
            }
        }

        $id = Input::nullableInt($id);

        return $id === null ? null : (self::$userIds[$id] ?? null);
    }

    private static function load(): void
    {
        if (self::$rows === null) {
            self::open(self::path());
        }
    }
}
