<?php

namespace App\Support;

use App\Services\StoreSettings;

/**
 * Money helpers (doc 06 conventions).
 *
 * money(x) in timeline notes and messages = store currency symbol + whole
 * number with Indian digit grouping, no decimals: ₹390, ₹1,250, ₹1,25,000.
 */
final class Money
{
    /** Round a computed amount to paise so float noise never reaches the database. */
    public static function round2(float|int|string|null $value): float
    {
        return round((float) $value, 2);
    }

    /** JavaScript Math.round for positive numbers (round half up to a whole rupee). */
    public static function whole(float|int $value): float
    {
        return (float) round($value);
    }

    public static function format(float|int|string|null $amount): string
    {
        $symbol = app(StoreSettings::class)->currencySymbol();
        $value = (int) round((float) $amount);
        $negative = $value < 0;
        $digits = (string) abs($value);

        if (strlen($digits) > 3) {
            $last3 = substr($digits, -3);
            $rest = substr($digits, 0, -3);
            $rest = preg_replace('/\B(?=(\d{2})+(?!\d))/', ',', $rest);
            $digits = $rest.','.$last3;
        }

        return ($negative ? '-' : '').$symbol.$digits;
    }

    /** "original_payment" → "original payment" (refund method in timeline notes). */
    public static function methodLabel(?string $method): string
    {
        return str_replace('_', ' ', (string) $method);
    }
}
