<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Controller;
use App\Models\Admin;
use Illuminate\Http\Request;

/**
 * Base for admin controllers: the acting admin's display name for timelines
 * is "First Last" of the token's admin (fallback: email) — never a name sent by the client.
 */
abstract class AdminController extends Controller
{
    protected function actor(Request $request): string
    {
        /** @var Admin $admin */
        $admin = $request->user();

        return $admin->displayName();
    }
}
