<?php

namespace App\Support;

/**
 * Small coercion helpers for camelCase request input (doc 02 §6).
 *
 * ConvertEmptyStringsToNull is removed from the stack (golden rule 8), so
 * text arrives as sent — "" stays "". The handful of nullable numeric/date
 * fields are normalised here instead.
 */
final class Input
{
    public static function bool(mixed $value, bool $default = false): bool
    {
        if ($value === null || $value === '') {
            return $default;
        }
        if (is_bool($value)) {
            return $value;
        }

        $parsed = filter_var($value, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);

        return $parsed ?? $default;
    }

    /** "" / null → null; otherwise a float. */
    public static function nullableNumber(mixed $value): ?float
    {
        if ($value === null || $value === '' || ! is_numeric($value)) {
            return null;
        }

        return (float) $value;
    }

    public static function number(mixed $value, float $default = 0): float
    {
        return self::nullableNumber($value) ?? $default;
    }

    /** "" / null → null; otherwise an int. */
    public static function nullableInt(mixed $value): ?int
    {
        if ($value === null || $value === '' || ! is_numeric($value)) {
            return null;
        }

        return (int) $value;
    }

    public static function int(mixed $value, int $default = 0): int
    {
        return self::nullableInt($value) ?? $default;
    }

    /** Text field: null → default; scalars stringified; "" kept as "". */
    public static function text(mixed $value, string $default = ''): string
    {
        if ($value === null) {
            return $default;
        }
        if (is_scalar($value)) {
            return (string) $value;
        }

        return $default;
    }

    public static function nullableText(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }

        return is_scalar($value) ? (string) $value : null;
    }

    /** A list field: anything that is not an array becomes []. */
    public static function list(mixed $value): array
    {
        return is_array($value) ? array_values($value) : [];
    }

    /** A JSON object-or-null field (ritualStep, heroBackground, dimensions …). */
    public static function objectOrNull(mixed $value): ?array
    {
        return is_array($value) ? $value : null;
    }

    /** Array of ids → unique integers, in the order given. */
    public static function intList(mixed $value): array
    {
        $out = [];

        foreach (self::list($value) as $id) {
            if (is_numeric($id)) {
                $out[] = (int) $id;
            }
        }

        return array_values(array_unique($out));
    }

    /** ISO-8601 (or "" / null) → Carbon|null, stored in UTC. */
    public static function date(mixed $value): ?\Illuminate\Support\Carbon
    {
        if ($value === null || $value === '' || ! is_string($value)) {
            return null;
        }

        try {
            return \Illuminate\Support\Carbon::parse($value)->utc();
        } catch (\Throwable) {
            return null;
        }
    }

    public static function email(mixed $value): string
    {
        return mb_strtolower(trim((string) $value));
    }
}
