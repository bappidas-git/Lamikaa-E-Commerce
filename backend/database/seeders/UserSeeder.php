<?php

namespace Database\Seeders;

use App\Models\User;
use App\Support\Input;
use Database\Seeders\Support\DbJson;
use Database\Seeders\Support\TableSeeder;
use Illuminate\Support\Facades\Hash;

class UserSeeder extends TableSeeder
{
    public function run(): void
    {
        foreach ($this->rows('users') as $row) {
            $id = (int) ($row['id'] ?? 0);
            $email = Input::email($row['email'] ?? '');
            if ($email === '') {
                $this->warn("Skipped user #{$id}: no email.");

                continue;
            }
            if (DbJson::userId($id) !== $id) {
                $kept = DbJson::userId($id);
                $this->warn("Skipped user #{$id}: same email as user #{$kept} (emails are one account, case-insensitively); its rows are attached to #{$kept}.");

                continue;
            }

            $this->insert(new User, $row, [
                'id' => $id,
                'email' => $email,
                'password' => Hash::make((string) ($row['password'] ?? '')),
                'first_name' => Input::text($row['firstName'] ?? ''),
                'last_name' => Input::text($row['lastName'] ?? ''),
                'phone' => Input::text($row['phone'] ?? ''),
                'avatar' => Input::nullableText($row['avatar'] ?? null),
                'addresses' => Input::list($row['addresses'] ?? []),
                'is_active' => Input::bool($row['isActive'] ?? true, true),
                'store_credit' => 0,     // set from the wallet ledger by WalletTransactionSeeder
            ]);
        }
    }
}
