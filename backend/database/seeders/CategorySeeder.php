<?php

namespace Database\Seeders;

use App\Models\Category;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class CategorySeeder extends TableSeeder
{
    public function run(): void
    {
        $rows = $this->rows('categories');

        // Parents before children.
        usort($rows, fn ($a, $b) => (($a['parentId'] ?? null) === null ? 0 : 1) <=> (($b['parentId'] ?? null) === null ? 0 : 1));

        foreach ($rows as $row) {
            $this->insert(new Category, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => trim(Input::text($row['name'] ?? '')),
                'display_name' => Input::text($row['displayName'] ?? ''),
                'description' => Input::text($row['description'] ?? ''),
                'image' => Input::text($row['image'] ?? ''),
                'hero_image' => Input::text($row['heroImage'] ?? ''),
                'kind' => in_array($row['kind'] ?? null, ['products', 'rituals'], true) ? $row['kind'] : 'products',
                'parent_id' => Input::nullableInt($row['parentId'] ?? null),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
                'show_in_main_menu' => Input::bool($row['showInMainMenu'] ?? false),
                'menu_order' => Input::int($row['menuOrder'] ?? 0),
            ]);
        }
    }
}
