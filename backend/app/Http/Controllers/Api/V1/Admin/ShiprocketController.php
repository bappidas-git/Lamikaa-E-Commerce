<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

/**
 * Shiprocket (doc 05 §11) — not built yet; both calls answer 501.
 */
class ShiprocketController extends AdminController
{
    private const MESSAGE = 'Shiprocket integration is not enabled.';

    public function createOrder(): JsonResponse
    {
        return ApiResponse::fail(self::MESSAGE, 501);
    }

    public function track(string $tracking): JsonResponse
    {
        return ApiResponse::fail(self::MESSAGE, 501);
    }
}
