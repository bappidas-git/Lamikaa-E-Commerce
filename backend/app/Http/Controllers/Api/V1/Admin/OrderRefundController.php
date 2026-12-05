<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\AdminOrderResource;
use App\Services\RefundService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Two-step refunds on an order (doc 05 §5, doc 06 §6.1–6.3).
 */
class OrderRefundController extends AdminController
{
    public function __construct(private readonly RefundService $refunds)
    {
    }

    public function initiate(Request $request, int $id): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric'],
            'method' => ['required', 'in:'.implode(',', RefundService::METHODS)],
            'reason' => ['nullable', 'string'],
            'reference' => ['nullable', 'string', 'max:191'],
        ], [
            'method.required' => 'Please choose how the refund will be paid.',
            'method.in' => 'Please choose how the refund will be paid.',
        ]);

        $order = $this->refunds->initiate($id, $data, $this->actor($request));

        return ApiResponse::ok(new AdminOrderResource($order->load('user')));
    }

    public function complete(Request $request, int $id): JsonResponse
    {
        $order = $this->refunds->complete($id, $this->actor($request));

        return ApiResponse::ok(new AdminOrderResource($order->load('user')));
    }

    public function fail(Request $request, int $id): JsonResponse
    {
        $request->validate(['note' => ['nullable', 'string']]);

        $order = $this->refunds->fail($id, $request->input('note'), $this->actor($request));

        return ApiResponse::ok(new AdminOrderResource($order->load('user')));
    }
}
