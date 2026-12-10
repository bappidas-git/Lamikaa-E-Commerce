<?php

namespace App\Http\Controllers\Api\V1\Admin;

use Illuminate\Validation\Rules\Password;

/** The admin password rule and its messages (Admin_Users_API_Guideline.md §6.8). */
final class AdminPasswordRule
{
    public static function rules(): array
    {
        return ['password' => ['required', 'string', 'max:72', 'confirmed', Password::min(8)->letters()->numbers()]];
    }

    public static function messages(): array
    {
        $lettersAndNumbers = 'The password must contain at least one letter and one number.';

        return [
            'password.required' => 'Password is required.',
            'password.min' => 'The password must be at least 8 characters.',
            'password.max' => 'The password may not be longer than 72 characters.',
            'password.password.letters' => $lettersAndNumbers,
            'password.password.numbers' => $lettersAndNumbers,
            'password.confirmed' => 'The passwords do not match.',
        ];
    }
}
