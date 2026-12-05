<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\Input;
use Illuminate\Console\Command;

/**
 * There is no forgot-password flow in the storefront yet (doc 10 §3) — support uses this.
 */
class ResetUserPassword extends Command
{
    protected $signature = 'user:reset-password {email}';

    protected $description = "Set a new password for a customer (signs out the customer's sessions)";

    public function handle(): int
    {
        $user = User::query()->where('email', Input::email($this->argument('email')))->first();
        if (! $user) {
            $this->error('No customer with that e-mail.');

            return self::FAILURE;
        }

        $password = PasswordPrompt::askTwice($this);
        if ($password === null) {
            return self::FAILURE;
        }

        $user->password = $password;
        $user->save();
        $user->tokens()->delete();

        $this->info("Password updated for {$user->email}.");

        return self::SUCCESS;
    }
}
