<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

/**
 * Review photos and avatars (golden rule 13, doc 02 §11): each value is an
 * `https://…` URL, kept as given, or a `data:image/…;base64,` string, decoded
 * to a file on the public disk and replaced by its URL.
 */
class ReviewImageStore
{
    public const MAX_PHOTOS = 3;
    public const MAX_BYTES = 2 * 1024 * 1024;

    private const TYPES = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
        'image/gif' => 'gif',
        'image/avif' => 'avif',
    ];

    /** The full current set of photos (0–3). */
    public function photos(mixed $photos): array
    {
        if ($photos === null) {
            return [];
        }
        if (! is_array($photos)) {
            throw new BusinessRuleException('Photos must be a list of images.');
        }
        $photos = array_values(array_filter($photos, fn ($p) => ! (is_string($p) && trim($p) === '') && $p !== null));
        if (count($photos) > self::MAX_PHOTOS) {
            throw new BusinessRuleException('You can add up to '.self::MAX_PHOTOS.' photos.');
        }

        return array_map(fn ($p) => $this->store($p), $photos);
    }

    public function avatar(mixed $avatar): ?string
    {
        if ($avatar === null || (is_string($avatar) && trim($avatar) === '')) {
            return null;
        }

        return $this->store($avatar);
    }

    private function store(mixed $value): string
    {
        if (! is_string($value)) {
            throw new BusinessRuleException('Please upload a JPEG, PNG, WebP, GIF or AVIF image.');
        }
        $value = trim($value);

        if (preg_match('#^https?://#i', $value) || str_starts_with($value, '/')) {
            return $value;
        }

        if (! preg_match('#^data:(image/[a-z0-9.+-]+);base64,(.*)$#is', $value, $m)) {
            throw new BusinessRuleException('Please upload a JPEG, PNG, WebP, GIF or AVIF image.');
        }

        $declared = strtolower($m[1]);
        $bytes = base64_decode(preg_replace('/\s+/', '', $m[2]), true);

        if (! isset(self::TYPES[$declared]) || $bytes === false || $bytes === '') {
            throw new BusinessRuleException('Please upload a JPEG, PNG, WebP, GIF or AVIF image.');
        }
        if (strlen($bytes) > self::MAX_BYTES) {
            throw new BusinessRuleException('Each image must be 2 MB or smaller.');
        }

        $detected = (new \finfo(FILEINFO_MIME_TYPE))->buffer($bytes) ?: '';
        if (! isset(self::TYPES[$detected])) {
            throw new BusinessRuleException('Please upload a JPEG, PNG, WebP, GIF or AVIF image.');
        }

        $path = 'reviews/'.Str::lower(Str::random(32)).'.'.self::TYPES[$detected];
        Storage::disk('public')->put($path, $bytes);

        return Storage::disk('public')->url($path);
    }
}
