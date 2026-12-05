<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\Customer\AuthController as CustomerAuth;
use App\Http\Resources\AdminResource;
use App\Models\Admin;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;

class AuthController extends AdminController
{
    /** POST /admin/auth/login — admin tokens live 12 hours. */
    public function login(Request $request): JsonResponse
    {
        $request->validate([
            'email' => ['required', 'string'],
            'password' => ['required', 'string'],
        ]);

        $admin = Admin::query()->where('email', Input::email($request->input('email')))->first();

        if (! $admin || ! Hash::check((string) $request->input('password'), $admin->password)) {
            return ApiResponse::fail('Invalid email or password', 401);
        }
        if (! $admin->is_active) {
            return ApiResponse::fail(CustomerAuth::DEACTIVATED, 403);
        }

        $admin->last_login_at = now();
        $admin->save();

        $token = $admin->createToken('admin', ['admin'], now()->addHours(12))->plainTextToken;

        return ApiResponse::ok(['admin' => new AdminResource($admin), 'token' => $token]);
    }

    /** POST /admin/auth/logout */
    public function logout(Request $request): JsonResponse
    {
        $request->user()->currentAccessToken()?->delete();

        return ApiResponse::ok(true);
    }
}
