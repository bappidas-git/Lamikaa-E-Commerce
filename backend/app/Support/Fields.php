<?php

namespace App\Support;

use Illuminate\Database\Eloquent\Model;

/**
 * Copies a whitelist of camelCase body keys onto snake_case columns
 * (doc 02 §6), coercing each value to its column type. A key that is not in
 * the body keeps the model's current value.
 *
 * Spec: [ 'bodyKey' => ['column', 'type'] ], type ∈ text | nullableText |
 * bool | number | nullableNumber | int | nullableInt | list | intList | date
 */
final class Fields
{
    public static function apply(Model $model, array $body, array $spec): Model
    {
        foreach ($spec as $key => [$column, $type]) {
            if (! array_key_exists($key, $body)) {
                continue;
            }
            $value = $body[$key];

            $model->{$column} = match ($type) {
                'text' => Input::text($value),
                'nullableText' => Input::nullableText($value),
                'bool' => Input::bool($value, (bool) ($model->{$column} ?? false)),
                'number' => Input::number($value),
                'nullableNumber' => Input::nullableNumber($value),
                'int' => Input::int($value),
                'nullableInt' => Input::nullableInt($value),
                'list' => Input::list($value),
                'intList' => Input::intList($value),
                'date' => Input::date($value),
            };
        }

        return $model;
    }

    /**
     * PUT /admin/{rituals,announcements,faqs}/reorder — `order` is the complete
     * list of ids, top first; sortOrder = index. Ids not listed keep their value.
     *
     * @param  class-string<Model>  $modelClass
     */
    public static function reorder(string $modelClass, mixed $order): void
    {
        $ids = Input::intList($order);

        \Illuminate\Support\Facades\DB::transaction(function () use ($modelClass, $ids) {
            foreach ($ids as $index => $id) {
                $modelClass::query()->whereKey($id)->update(['sort_order' => $index]);
            }
        });
    }
}
