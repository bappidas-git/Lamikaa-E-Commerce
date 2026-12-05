<?php

namespace App\Services;

/**
 * `images[]` and `image` are mirrors of `media[]` (doc 03 §3.5):
 *
 *   images = [ url of the primary image, …urls of the other image rows in authored order ]
 *   image  = images[0] ?? ""
 */
final class ProductMedia
{
    /** @return array<int, string> */
    public static function imagesOf(array $media): array
    {
        $primary = [];
        $others = [];

        foreach ($media as $row) {
            if (! is_array($row) || ($row['type'] ?? null) !== 'image') {
                continue;
            }

            if (! empty($row['primary'])) {
                $primary[] = $row['url'] ?? '';
            } else {
                $others[] = $row['url'] ?? '';
            }
        }

        return array_values(array_merge($primary, $others));
    }

    /** Legacy payload with images[] but no media[]: build media, first one primary. */
    public static function mediaFromImages(array $images): array
    {
        $media = [];

        foreach (array_values($images) as $i => $url) {
            if (! is_string($url) || $url === '') {
                continue;
            }

            $row = ['type' => 'image', 'url' => $url, 'alt' => ''];
            if ($media === []) {
                $row['primary'] = true;
            }
            $media[] = $row;
        }

        return $media;
    }
}
