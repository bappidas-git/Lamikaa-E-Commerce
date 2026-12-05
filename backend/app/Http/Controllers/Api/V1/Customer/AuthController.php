<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

/**
 * Customer authentication (doc 04 §5, doc 02 §4).
 */
class AuthController extends Controller
{
    public const DEACTIVATED = 'This account has been deactivated. Please contact support if you think this is a mistake.';

    /** POST /auth/register */
    public function register(Request $request): JsonResponse
    {
        $data = $request->validate([
            'firstName' => ['required', 'string', 'max:191'],
            'lastName' => ['required', 'string', 'max:191'],
            'email' => ['required', 'string', 'email', 'max:191'],
            'phone' => ['nullable', 'string', 'max:30'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        $email = Input::email($data['email']);
        if (User::query()->where('email', $email)->exists()) {
            throw new BusinessRuleException('An account with this email already exists. Please log in instead.');
        }

        $user = User::query()->create([
            'first_name' => $data['firstName'],
            'last_name' => $data['lastName'],
            'email' => $email,
            'phone' => $data['phone'] ?? '',
            'password' => $data['password'],
            'avatar' => null,
            'addresses' => [],
            'is_active' => true,
            'store_credit' => 0,
        ]);

        return ApiResponse::created(['user' => new UserResource($user->fresh())]);
    }

    /** POST /auth/login */
    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'email' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $user = User::query()->where('email', Input::email($request->input('email')))->first();

        if (! $user || ! Hash::check((string) $request->input('password'), $user->password)) {
            return ApiResponse::fail('Invalid email or password', 401);
        }
        if (! $user->is_active) {
            return ApiResponse::fail(self::DEACTIVATED, 403);
        }

        $expires = $request->boolean('remember') ? now()->addDays(30) : now()->addDay();
        $token = $user->createToken('storefront', ['customer'], $expires)->plainTextToken;

        return ApiResponse::ok(['user' => new UserResource($user), 'token' => $token]);
    }

    /** POST /auth/logout — revoke the current token only. */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return ApiResponse::ok(true);
    }

    /** GET /auth/user */
    public function me(Request $request): JsonResponse
    {
        return ApiResponse::ok(new UserResource($request->user()));
    }

    /** PUT /auth/user — MERGE: only the keys in the body change. */
    public function update(Request $request): JsonResponse
    {
        $data = $request->validate([
            'firstName' => ['sometimes', 'string', 'max:191'],
            'lastName' => ['sometimes', 'string', 'max:191'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:30'],
            'avatar' => ['sometimes', 'nullable', 'string'],
            'addresses' => ['sometimes', 'array'],
        ]);

        /** @var User $user */
        $user = $request->user();
        $map = ['firstName' => 'first_name', 'lastName' => 'last_name', 'phone' => 'phone', 'avatar' => 'avatar', 'addresses' => 'addresses'];

        foreach ($map as $key => $column) {
            if (array_key_exists($key, $data)) {
                $value = $data[$key];
                if ($key === 'phone' && $value === null) {
                    $value = '';
                }
                if ($key === 'addresses') {
                    $value = array_values($value);
                }
                $user->{$column} = $value;
            }
        }
        $user->save();

        return ApiResponse::ok(new UserResource($user->fresh()));
    }

    /** PUT /auth/password — wrong current password is 422, never 401. */
    public function password(Request $request): JsonResponse
    {
        $request->validate([
            'current_password' => ['required', 'string'],
            'password' => ['required', 'string', 'min:6', 'confirmed'],
        ]);

        /** @var User $user */
        $user = $request->user();
        if (! Hash::check((string) $request->input('current_password'), $user->password)) {
            throw new BusinessRuleException('Your current password is not correct.');
        }

        $user->password = (string) $request->input('password');
        $user->save();

        // Keep the current token; revoke the others.
        $current = $user->currentAccessToken();
        $user->tokens()->when($current?->id, fn ($q, $id) => $q->where('id', '!=', $id))->delete();

        return ApiResponse::ok(true);
    }
}
