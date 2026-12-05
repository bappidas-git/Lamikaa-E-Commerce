<?php

namespace Database\Seeders;

use App\Models\Faq;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

class FaqSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('faqs') as $row) {
            $group = Input::text($row['group'] ?? '');
            $this->insert(new Faq, $row, [
                'id' => (int) $row['id'],
                'question' => Input::text($row['question'] ?? ''),
                'answer' => Input::text($row['answer'] ?? ''),
                'faq_group' => $group !== '' ? $group : 'general',
                'placements' => Input::list($row['placements'] ?? []),
                'product_ids' => Input::intList($row['productIds'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'sort_order' => Input::int($row['sortOrder'] ?? 0),
            ]);
        }
    }
}
