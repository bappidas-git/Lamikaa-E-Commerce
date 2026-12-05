<?php

namespace App\Services;

use App\Models\SiteDocument;
use App\Support\ApiResponse;

/**
 * Reads and writes the four singleton documents (doc 03 §3.9).
 *
 * Their inner shape is owned by the frontend, so they are treated as opaque:
 * decoded to stdClass/arrays (not associative arrays) so `{}` stays `{}`,
 * key order is kept, unknown keys survive and nulls stay null.
 */
class SiteDocuments
{
    public const SETTINGS = 'settings';
    public const HERO = 'heroConfig';
    public const DEALS = 'dealsConfig';
    public const CONTENT = 'siteContent';

    /** siteContent sections (doc 04 §3). */
    public const CONTENT_SECTIONS = ['about', 'whyLamikaa', 'impact', 'home', 'contact', 'policies', 'faqPage'];

    /** settings sections (doc 05 §4). */
    public const SETTINGS_SECTIONS = ['store', 'shipping', 'payment', 'notifications', 'seo', 'social'];

    /** The document as stdClass (null when it has never been stored). */
    public function get(string $key): ?object
    {
        $raw = SiteDocument::query()->whereKey($key)->value('value');

        if ($raw === null) {
            return null;
        }

        $decoded = json_decode($raw);

        return is_object($decoded) ? $decoded : null;
    }

    /** The document as an associative array — for business logic only, never for output. */
    public function getArray(string $key): array
    {
        $raw = SiteDocument::query()->whereKey($key)->value('value');
        $decoded = $raw === null ? null : json_decode($raw, true);

        return is_array($decoded) ? $decoded : [];
    }

    public function put(string $key, object|array $value): void
    {
        SiteDocument::query()->updateOrCreate(
            ['key' => $key],
            ['value' => json_encode($value, ApiResponse::JSON_FLAGS)]
        );
    }

    /**
     * Decode a raw JSON request body without losing `{}` vs `[]`.
     * Returns null when the body is not a JSON object.
     */
    public static function decodeObject(string $json): ?object
    {
        if (trim($json) === '') {
            return null;
        }

        $decoded = json_decode($json);

        return is_object($decoded) ? $decoded : null;
    }
}
