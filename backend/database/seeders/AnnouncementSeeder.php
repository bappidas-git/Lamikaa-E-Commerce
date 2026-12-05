<?php

namespace Database\Seeders;

use App\Models\Announcement;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class AnnouncementSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('announcements') as $row) {
            $this->insert(new Announcement, $row, [
                'id' => (int) $row['id'],
                'text' => Input::text($row['text'] ?? ''),
                'link' => Input::text($row['link'] ?? ''),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
                'starts_at' => Input::date($row['startsAt'] ?? null),
                'ends_at' => Input::date($row['endsAt'] ?? null),
            ]);
        }
    }
}
