<?php

namespace Database\Seeders;

use App\Models\Lead;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;

/** Test activity — never on production or staging (doc 07 §1). */
class LeadSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('leads') as $row) {
            $type = $row['type'] ?? null;
            if (! in_array($type, ['contact', 'newsletter'], true)) {
                continue;
            }

            $this->insert(new Lead, $row, [
                'id' => (int) $row['id'],
                'type' => $type,
                'name' => Input::nullableText($row['name'] ?? null),
                'email' => Input::email($row['email'] ?? ''),
                'phone' => Input::nullableText($row['phone'] ?? null),
                'order_number' => Input::nullableText($row['orderNumber'] ?? null),
                'category' => Input::nullableText($row['category'] ?? null),
                'subject' => Input::nullableText($row['subject'] ?? null),
                'message' => Input::nullableText($row['message'] ?? null),
                'status' => Input::text($row['status'] ?? null, $type === 'contact' ? 'new' : 'subscribed'),
                'notes' => Input::text($row['notes'] ?? ''),
            ]);
        }
    }
}
