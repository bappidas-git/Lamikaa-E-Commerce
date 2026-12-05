<?php

namespace Database\Seeders\Support;

use App\Support\Input;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Seeder;

/**
 * Base for the per-table db.json seeders: keeps the file's ids and its
 * createdAt / updatedAt (automatic timestamps are switched off per row).
 */
abstract class TableSeeder extends Seeder
{
    protected function rows(string $collection): array
    {
        return DbJson::rows($collection);
    }

    /** Save with the original id and the file's createdAt / updatedAt. */
    protected function insert(Model $model, array $row, array $attributes): void
    {
        foreach ($attributes as $column => $value) {
            $model->{$column} = $value;
        }

        if ($model->usesTimestamps()) {
            $model->timestamps = false;
            $created = Input::date($row['createdAt'] ?? null) ?? now();
            if ($column = $model->getCreatedAtColumn()) {
                $model->{$column} = $created;
            }
            if ($column = $model->getUpdatedAtColumn()) {
                $model->{$column} = Input::date($row['updatedAt'] ?? null) ?? $created;
            }
        }

        $model->save();
    }

    protected function warn(string $message): void
    {
        $this->command?->warn($message);
    }
}
