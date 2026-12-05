<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Http\Controllers\Controller;
use App\Http\Resources\ReturnResource;
use App\Models\OrderReturn;
use App\Services\ReturnService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Customer returns (doc 04 §11, doc 06 §7).
 */
class ReturnController extends Controller
{
    /** GET /returns — newest first. */
    public function index(Request $request): JsonResponse
    {
        return ApiResponse::ok(ReturnResource::collection(
            OrderReturn::query()->where('user_id', $request->user()->id)
                ->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    /** GET /returns/{id} — 404 when not the caller's. */
    public function show(Request $request, int $id): JsonResponse
    {
        return ApiResponse::ok(new ReturnResource(
            OrderReturn::query()->where('user_id', $request->user()->id)->findOrFail($id)
        ));
    }

    /** POST /returns */
    public function store(Request $request, ReturnService $returns): JsonResponse
    {
        $data = self::validateReturn($request);

        $return = $returns->create($data, 'Customer', $request->user()->id);

        return ApiResponse::created(new ReturnResource($return));
    }

    /** Shared by POST /returns and POST /admin/returns. */
    public static function validateReturn(Request $request): array
    {
        return $request->validate([
            'orderId' => ['required_without:orderNumber', 'nullable', 'integer'],
            'orderNumber' => ['required_without:orderId', 'nullable', 'string'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.productId' => ['required', 'integer'],
            'items.*.variantId' => ['nullable'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'items.*.name' => ['nullable', 'string'],
            'reason' => ['required', 'string', 'in:'.implode(',', ReturnService::REASONS)],
            'reasonDetails' => ['nullable', 'string'],
            'refundMethod' => ['nullable', 'string'],
        ], [
            'items.required' => 'Please choose at least one item to return.',
            'items.min' => 'Please choose at least one item to return.',
            'reason.required' => 'Please choose a reason for the return.',
            'reason.in' => 'Please choose a reason for the return.',
        ]);
    }
}
