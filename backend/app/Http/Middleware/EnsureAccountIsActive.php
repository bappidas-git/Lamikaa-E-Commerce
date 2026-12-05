<?php

namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * `active` — runs after auth:customer / auth:admin. A deactivated account has
 * all its tokens deleted and gets 401, which logs the person out at once
 * (doc 02 §4).
 */
class EnsureAccountIsActive
{
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user && ! $user->is_active) {
            $user->tokens()->delete();

            return ApiResponse::fail('Unauthenticated.', 401);
        }

        return $next($request);
    }
}
