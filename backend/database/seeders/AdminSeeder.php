<?php

namespace Database\Seeders;

use App\Models\Admin;
use App\Support\Input;
use Database\Seeders\Support\TableSeeder;
use Illuminate\Support\Facades\Hash;

/** Never on production (doc 07 §4) — use `php artisan admin:create` there. */
class AdminSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('admins') as $row) {
            $this->insert(new Admin, $row, [
                'id' => (int) $row['id'],
                'email' => Input::email($row['email'] ?? ''),
                'password' => Hash::make((string) ($row['password'] ?? '')),
                'first_name' => Input::text($row['firstName'] ?? ''),
                'last_name' => Input::text($row['lastName'] ?? ''),
                'phone' => Input::text($row['phone'] ?? ''),
                'role' => array_key_exists($row['role'] ?? '', config('admin_roles.roles')) ? $row['role'] : 'super_admin',
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'last_login_at' => Input::date($row['lastLoginAt'] ?? null),
            ]);
        }
    }
}
