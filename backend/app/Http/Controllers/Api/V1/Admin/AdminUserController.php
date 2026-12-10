<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Resources\AdminResource;
use App\Models\Admin;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Settings → Admin Users (Admin_Users_API_Guideline.md §6.3–§6.7, §7). Super Admin only.
 */
class AdminUserController extends AdminController
{
    private const NOT_FOUND = 'Admin user not found.';

    private const EMAIL_TAKEN = 'An admin user with this email already exists.';

    /** GET /admin/admin-users — ordered by id. */
    public function index(Request $request): JsonResponse
    {
        $this->authorizeSuperAdmin($request);

        return ApiResponse::ok(AdminResource::collection(Admin::query()->orderBy('id')->get()));
    }

    /** POST /admin/admin-users */
    public function store(Request $request): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $this->normalise($request);
        $request->validate(
            $this->rules(partial: false) + AdminPasswordRule::rules(),
            $this->messages() + AdminPasswordRule::messages()
        );

        $admin = DB::transaction(function () use ($request) {
            $this->assertEmailFree((string) $request->input('email'));

            return Admin::query()->create([
                'email' => (string) $request->input('email'),
                'password' => (string) $request->input('password'),     // 'hashed' cast
                'first_name' => trim((string) $request->input('firstName')),
                'last_name' => trim(Input::text($request->input('lastName'))),
                'phone' => trim(Input::text($request->input('phone'))),
                'role' => (string) $request->input('role'),
                'is_active' => $request->has('isActive') ? $request->boolean('isActive') : true,
            ]);
        });

        return ApiResponse::created(new AdminResource($admin->fresh()));
    }

    /** PATCH /admin/admin-users/{id} — MERGE; `password` and unknown keys are ignored. */
    public function update(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $this->normalise($request);
        $request->validate($this->rules(partial: true), $this->messages());

        $admin = DB::transaction(function () use ($request, $id) {
            $target = Admin::query()->lockForUpdate()->find($id)
                ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
            $self = (int) $target->id === (int) $request->user()->id;

            $newRole = $request->has('role') ? (string) $request->input('role') : $target->role;
            $newActive = $request->has('isActive') ? $request->boolean('isActive') : (bool) $target->is_active;
            $roleChanged = $newRole !== $target->role;
            $deactivating = $target->is_active && ! $newActive;

            if ($self && $roleChanged) {
                throw ValidationException::withMessages(['role' => ['You cannot change your own role.']]);
            }
            if ($self && $deactivating) {
                throw new BusinessRuleException('You cannot deactivate your own account.');
            }
            if (($roleChanged && $target->role === config('admin_roles.super_admin')) || $deactivating) {
                $this->assertNotLastSuperAdmin($target);
            }
            if ($request->has('email')) {
                $this->assertEmailFree((string) $request->input('email'), (int) $target->id);
                $target->email = (string) $request->input('email');
            }
            if ($request->has('firstName')) {
                $target->first_name = trim((string) $request->input('firstName'));
            }
            if ($request->has('lastName')) {
                $target->last_name = trim(Input::text($request->input('lastName')));
            }
            if ($request->has('phone')) {
                $target->phone = trim(Input::text($request->input('phone')));
            }
            $target->role = $newRole;
            $target->is_active = $newActive;
            $target->save();

            // §7.4 — a new role or a deactivation takes effect on the next request.
            if ($roleChanged || $deactivating) {
                $target->tokens()->delete();
            }

            return $target;
        });

        return ApiResponse::ok(new AdminResource($admin->fresh()));
    }

    /** PUT /admin/admin-users/{id}/password */
    public function password(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $request->validate(AdminPasswordRule::rules(), AdminPasswordRule::messages());

        $target = Admin::query()->find($id) ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
        $target->password = (string) $request->input('password');
        $target->save();

        // Sign the target out everywhere — except the caller's own current session.
        $keep = (int) $target->id === (int) $request->user()->id ? $request->user()->currentAccessToken()?->id : null;
        $target->tokens()->when($keep, fn ($q, $tokenId) => $q->where('id', '!=', $tokenId))->delete();

        return ApiResponse::ok(true);
    }

    /** DELETE /admin/admin-users/{id} */
    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);

        DB::transaction(function () use ($request, $id) {
            $target = Admin::query()->lockForUpdate()->find($id)
                ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
            if ((int) $target->id === (int) $request->user()->id) {
                throw new BusinessRuleException('You cannot delete your own account.');
            }
            $this->assertNotLastSuperAdmin($target);

            $target->tokens()->delete();   // personal_access_tokens is polymorphic — no cascade
            $target->delete();
        });

        return ApiResponse::ok(true);
    }

    /** §7.1 — before validation and before the target is looked up. */
    private function authorizeSuperAdmin(Request $request): void
    {
        if (! $request->user()->isSuperAdmin()) {
            throw new BusinessRuleException('Only a Super Admin can manage admin users.', 403);
        }
    }

    /** Fold the e-mail before validation so "A@B.com" and "a@b.com" are one address. */
    private function normalise(Request $request): void
    {
        if (is_string($request->input('email'))) {
            $request->merge(['email' => Input::email($request->input('email'))]);
        }
    }

    private function rules(bool $partial): array
    {
        // On PATCH a key may be left out, but when sent it follows the same rule as on create.
        $presence = $partial ? ['sometimes', 'required'] : ['required'];

        return [
            'firstName' => [...$presence, 'string', 'regex:/\S/', 'max:100'],
            'lastName' => ['sometimes', 'nullable', 'string', 'max:100'],
            'email' => [...$presence, 'string', 'email', 'max:191'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:20', 'regex:/^\+?[0-9\s\-().]{7,20}$/'],
            'role' => [...$presence, 'string', Rule::in(array_keys(config('admin_roles.roles')))],
            'isActive' => ['sometimes', 'boolean'],
        ];
    }

    private function messages(): array
    {
        return [
            'firstName.required' => 'First name is required.',
            'firstName.string' => 'First name is required.',
            'firstName.regex' => 'First name is required.',
            'firstName.max' => 'First name may not be longer than 100 characters.',
            'lastName.string' => 'Last name may not be longer than 100 characters.',
            'lastName.max' => 'Last name may not be longer than 100 characters.',
            'email.required' => 'Email is required.',
            'email.string' => 'Enter a valid email address.',
            'email.email' => 'Enter a valid email address.',
            'email.max' => 'Enter a valid email address.',
            'phone.string' => 'Enter a valid phone number.',
            'phone.max' => 'Enter a valid phone number.',
            'phone.regex' => 'Enter a valid phone number.',
            'role.required' => 'Choose a valid role.',
            'role.string' => 'Choose a valid role.',
            'role.in' => 'Choose a valid role.',
            'isActive.boolean' => 'The active flag must be true or false.',
        ];
    }

    private function assertEmailFree(string $email, ?int $ignoreId = null): void
    {
        $taken = Admin::query()->where('email', $email)
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))
            ->exists();

        if ($taken) {
            throw ValidationException::withMessages(['email' => [self::EMAIL_TAKEN]]);
        }
    }

    /** §7.3 — there is always at least one active Super Admin. */
    private function assertNotLastSuperAdmin(Admin $target): void
    {
        $superAdmin = config('admin_roles.super_admin');
        if ($target->role !== $superAdmin || ! $target->is_active) {
            return;
        }

        $others = Admin::query()
            ->where('role', $superAdmin)->where('is_active', true)
            ->whereKeyNot($target->id)
            ->lockForUpdate()
            ->count();

        if ($others === 0) {
            throw new BusinessRuleException('At least one active Super Admin is required.');
        }
    }
}
