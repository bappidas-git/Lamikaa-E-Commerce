<?php

namespace App\Http\Middleware;

use App\Models\Admin;
use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * `admin.can:orders,returns` — passes when the admin's role includes ANY of the listed
 * modules (Admin_Users_API_Guideline.md §8). A 403 is an answer, not a sign-out.
 */
class EnsureAdminCan
{
    public const MESSAGE = 'You do not have permission to do this.';

    public function handle(Request $request, Closure $next, string ...$modules): Response
    {
        $admin = $request->user();
        if (! $admin instanceof Admin || ! $admin->hasAnyModule($modules)) {
            return ApiResponse::fail(self::MESSAGE, 403);
        }

        return $next($request);
    }
}
