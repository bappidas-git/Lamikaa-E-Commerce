<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Customers (doc 05 §9). Never returns `password`; never changes email, password or storeCredit.
 */
class UserController extends AdminController
{
    public function index(): JsonResponse
    {
        return ApiResponse::ok(UserResource::collection(User::query()->orderBy('id')->get()));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new UserResource(User::query()->findOrFail($id)));
    }

    /** PATCH /admin/users/{id} — { isActive }. Deactivation deletes all the user's tokens. */
    public function update(Request $request, int $id): JsonResponse
    {
        $request->validate(['isActive' => ['sometimes', 'boolean']]);

        $user = User::query()->findOrFail($id);

        if ($request->has('isActive')) {
            $user->is_active = $request->boolean('isActive');
            $user->save();

            if (! $user->is_active) {
                $user->tokens()->delete();
            }
        }

        return ApiResponse::ok(new UserResource($user->fresh()));
    }
}
