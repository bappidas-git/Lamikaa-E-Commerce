<?php

namespace App\Support;

/**
 * statusHistory helper (doc 03 §3.12, doc 06 §10).
 *
 * Entry: { at, by, action, note? } — `at` is always the server clock,
 * `note` is omitted when empty. Timelines are append-only.
 */
final class Timeline
{
    public static function entry(string $action, ?string $note = null, string $by = 'System'): array
    {
        $entry = [
            'at' => now()->toISOString(),
            'by' => $by,
            'action' => $action,
        ];

        if ($note !== null && trim($note) !== '') {
            $entry['note'] = $note;
        }

        return $entry;
    }

    /**
     * @param  array<int, array>  $history
     * @param  array<int, array>  $entries
     */
    public static function append(?array $history, array ...$entries): array
    {
        $history = is_array($history) ? array_values($history) : [];

        foreach ($entries as $entry) {
            $history[] = $entry;
        }

        return $history;
    }
}
