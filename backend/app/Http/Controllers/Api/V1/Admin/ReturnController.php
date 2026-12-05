<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Controllers\Api\V1\Customer\ReturnController as CustomerReturns;
use App\Http\Resources\ReturnResource;
use App\Models\OrderReturn;
use App\Services\RefundService;
use App\Services\ReturnService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Admin returns (doc 05 §6, doc 06 §7).
 */
class ReturnController extends AdminController
{
    public function __construct(private readonly ReturnService $returns)
    {
    }

    public function index(): JsonResponse
    {
        return ApiResponse::ok(ReturnResource::collection(
            OrderReturn::query()->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new ReturnResource(OrderReturn::query()->findOrFail($id)));
    }

    /** POST /admin/returns — "New Return" from an order number. */
    public function store(Request $request): JsonResponse
    {
        $data = CustomerReturns::validateReturn($request);

        $return = $this->returns->create($data, $this->actor($request));

        return ApiResponse::created(new ReturnResource($return));
    }

    /** PATCH /admin/returns/{id} — runs the refund cascade once when refunded / processed. */
    public function update(Request $request, int $id): JsonResponse
    {
        $request->validate([
            'status' => ['sometimes', 'in:'.implode(',', ReturnService::STATUSES)],
            'refundStatus' => ['sometimes', 'in:pending,processed'],
            'refundMethod' => ['sometimes', 'in:'.implode(',', RefundService::METHODS)],
            'deductionAmount' => ['sometimes', 'nullable', 'numeric', 'min:0'],
            'notes' => ['sometimes', 'nullable', 'string'],
            'rejectReason' => ['sometimes', 'nullable', 'string'],
            'returnTrackingNumber' => ['sometimes', 'nullable', 'string', 'max:100'],
            'returnTrackingUrl' => ['sometimes', 'nullable', 'string', 'max:500'],
            'returnCarrier' => ['sometimes', 'nullable', 'string', 'max:100'],
            'pickupScheduledAt' => ['sometimes', 'nullable', 'date'],
            'event' => ['sometimes', 'nullable', 'array'],
            'restock' => ['sometimes', 'nullable', 'boolean'],
        ]);

        $return = $this->returns->update($id, $request->all(), $this->actor($request));

        return ApiResponse::ok(new ReturnResource($return));
    }
}
