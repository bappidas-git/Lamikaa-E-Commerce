<?php

namespace App\Support;

use Illuminate\Http\JsonResponse;

/**
 * The one response envelope used by every endpoint (doc 01 §3, doc 02 §5).
 *
 *   success: { "success": true,  "data": <payload>, "message"?: "...", "meta"?: {...} }
 *   error:   { "success": false, "message": "...", "errors"?: { "field": ["..."] } }
 *
 * `data` is always present on a success response — even when it is null
 * (GET /rituals/slug/{unknown}, GET /orders/number/{unknown}, GET /content/{unknown}).
 */
final class ApiResponse
{
    public const JSON_FLAGS = JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES;

    public static function ok(mixed $data = true, int $status = 200, ?array $meta = null, ?string $message = null): JsonResponse
    {
        $body = ['success' => true, 'data' => $data];

        if ($message !== null) {
            $body['message'] = $message;
        }
        if ($meta !== null) {
            $body['meta'] = $meta;
        }

        return response()->json($body, $status, [], self::JSON_FLAGS);
    }

    public static function created(mixed $data): JsonResponse
    {
        return self::ok($data, 201);
    }

    public static function fail(string $message, int $status, ?array $errors = null): JsonResponse
    {
        $body = ['success' => false, 'message' => $message];

        if ($errors !== null) {
            $body['errors'] = $errors;
        }

        return response()->json($body, $status, [], self::JSON_FLAGS);
    }
}
