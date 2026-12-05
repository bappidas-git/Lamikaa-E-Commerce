<?php

namespace App\Console\Commands;

use App\Models\Admin;
use App\Support\Input;
use Illuminate\Console\Command;

class ResetAdminPassword extends Command
{
    protected $signature = 'admin:reset-password {email}';

    protected $description = "Set a new password for an admin (signs out the admin's sessions)";

    public function handle(): int
    {
        $admin = Admin::query()->where('email', Input::email($this->argument('email')))->first();
        if (! $admin) {
            $this->error('No admin with that e-mail.');

            return self::FAILURE;
        }

        $password = PasswordPrompt::askTwice($this);
        if ($password === null) {
            return self::FAILURE;
        }

        $admin->password = $password;
        $admin->save();
        $admin->tokens()->delete();

        $this->info("Password updated for {$admin->email}.");

        return self::SUCCESS;
    }
}
