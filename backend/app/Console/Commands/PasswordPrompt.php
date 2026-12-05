<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;

/**
 * Asks for a new password twice (minimum 6 characters, doc 02 §4).
 */
final class PasswordPrompt
{
    public static function askTwice(Command $command): ?string
    {
        $password = (string) $command->secret('Password (min. 6 characters)');
        $confirm = (string) $command->secret('Repeat the password');

        if (mb_strlen($password) < 6) {
            $command->error('The password must be at least 6 characters.');

            return null;
        }
        if ($password !== $confirm) {
            $command->error('The passwords do not match.');

            return null;
        }

        return $password;
    }
}
