<?php

namespace App\Console\Commands;

use App\Models\Admin;
use App\Support\Input;
use Illuminate\Console\Command;

/**
 * php artisan admin:create --email=owner@lamikanaturals.com --first="Store" --last="Admin"
 * Prompts for the password twice and stores Hash::make() (doc 07 §4).
 */
class CreateAdmin extends Command
{
    protected $signature = 'admin:create {--email= : Login e-mail} {--first= : First name} {--last= : Last name}';

    protected $description = 'Create an admin account for the admin panel';

    public function handle(): int
    {
        $email = Input::email($this->option('email') ?: $this->ask('E-mail'));
        if (! filter_var($email, FILTER_VALIDATE_EMAIL)) {
            $this->error('Please give a valid e-mail address.');

            return self::FAILURE;
        }
        if (Admin::query()->where('email', $email)->exists()) {
            $this->error("An admin with the e-mail {$email} already exists.");

            return self::FAILURE;
        }

        $first = (string) ($this->option('first') ?? $this->ask('First name', ''));
        $last = (string) ($this->option('last') ?? $this->ask('Last name', ''));

        $password = PasswordPrompt::askTwice($this);
        if ($password === null) {
            return self::FAILURE;
        }

        $admin = Admin::query()->create([
            'email' => $email,
            'password' => $password,
            'first_name' => $first,
            'last_name' => $last,
            'role' => 'super_admin',
            'is_active' => true,
        ]);

        $this->info("Admin #{$admin->id} {$email} created.");

        return self::SUCCESS;
    }
}
