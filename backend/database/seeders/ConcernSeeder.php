<?php

namespace Database\Seeders;

use App\Models\Concern;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class ConcernSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('concerns') as $row) {
            $this->insert(new Concern, $row, [
                'id' => (int) $row['id'],
                'slug' => Input::text($row['slug'] ?? ''),
                'name' => Input::text($row['name'] ?? ''),
                'sort_order' => Input::int($row['order'] ?? 0),
            ]);
        }
    }
}
