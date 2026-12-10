<?php

namespace App\Console\Commands;

use App\Models\Admin;
use App\Support\Input;
use Illuminate\Console\Command;

/**
 * php artisan admin:create --email=owner@lamikanaturals.com --first="Store" --last="Admin"
 * Prompts for the password twice and stores Hash::make() (doc 07 §4).
 * --role defaults to super_admin (config/admin_roles.php); this is how the first Super Admin is made.
 */
class CreateAdmin extends Command
{
    protected $signature = 'admin:create {--email= : Login e-mail} {--first= : First name} {--last= : Last name}
                            {--role=super_admin : One of the roles in config/admin_roles.php} {--phone= : Phone}';

    protected $description = 'Create an admin account for the admin panel';

    public function handle(): int
    {
        $role = (string) $this->option('role');
        if (! array_key_exists($role, config('admin_roles.roles'))) {
            $this->error('--role must be one of: '.implode(', ', array_keys(config('admin_roles.roles'))).'.');

            return self::FAILURE;
        }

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
            'phone' => trim((string) $this->option('phone')),
            'role' => $role,
            'is_active' => true,
        ]);

        $this->info("Admin #{$admin->id} {$email} created.");

        return self::SUCCESS;
    }
}
