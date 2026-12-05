<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\RefundResource;
use App\Models\Refund;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The refund ledger (doc 05 §7).
 */
class RefundController extends AdminController
{
    /** GET /admin/refunds?orderId= &status= */
    public function index(Request $request): JsonResponse
    {
        $query = Refund::query()->orderByDesc('created_at')->orderByDesc('id');

        $orderId = $request->query('orderId');
        if ($orderId !== null && $orderId !== '') {
            $query->where('order_id', (int) $orderId);
        }
        $status = $request->query('status');
        if (is_string($status) && $status !== '') {
            $query->where('status', $status);
        }

        return ApiResponse::ok(RefundResource::collection($query->get()));
    }
}
