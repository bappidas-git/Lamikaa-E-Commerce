<?php

namespace App\Support;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Server-generated reference numbers and random ids.
 */
final class Identifier
{
    private const ALPHANUM = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

    /**
     * "<PREFIX>-YYYYMMDD-XXXX" (X = A–Z0–9), unique in the given table/column.
     * ORD- for orders, RET- for returns, REF- for refunds.
     */
    public static function reference(string $prefix, string $table, string $column): string
    {
        do {
            $candidate = sprintf('%s-%s-%s', $prefix, now()->format('Ymd'), self::random(4));
        } while (DB::table($table)->where($column, $candidate)->exists());

        return $candidate;
    }

    public static function random(int $length, string $alphabet = self::ALPHANUM): string
    {
        $out = '';
        $max = strlen($alphabet) - 1;

        for ($i = 0; $i < $length; $i++) {
            $out .= $alphabet[random_int(0, $max)];
        }

        return $out;
    }

    /** Entry id inside payment.refunds[]: "ref_" + random. */
    public static function paymentRefundId(): string
    {
        return 'ref_'.Str::lower(self::random(12));
    }
}
