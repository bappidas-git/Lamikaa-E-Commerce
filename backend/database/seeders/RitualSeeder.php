<?php

namespace Database\Seeders;

use App\Models\Ritual;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class RitualSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('rituals') as $row) {
            $this->insert(new Ritual, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => Input::text($row['name'] ?? ''),
                'tagline' => Input::text($row['tagline'] ?? ''),
                'story' => Input::text($row['story'] ?? ''),
                'image' => Input::text($row['image'] ?? ''),
                'duration' => Input::text($row['duration'] ?? ''),
                'category_id' => Input::nullableInt($row['categoryId'] ?? null),
                'steps' => Input::list($row['steps'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
            ]);
        }
    }
}
