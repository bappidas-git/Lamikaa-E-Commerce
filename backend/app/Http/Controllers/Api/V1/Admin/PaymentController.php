<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Middleware\EnsureAdminCan;
use App\Http\Resources\PaymentResource;
use App\Models\Payment;
use App\Services\RefundService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Payments (doc 05 §7).
 */
class PaymentController extends AdminController
{
    /** GET /admin/payments?orderId= */
    public function index(Request $request): JsonResponse
    {
        $orderId = $request->query('orderId');
        $forOrder = $orderId !== null && $orderId !== '';

        // Admin_Users_API_Guideline.md §8.3 — the Orders screen reads one order's payments
        // (?orderId=); the full list is the Payments screen.
        if (! $request->user()->hasAnyModule($forOrder ? ['payments', 'orders'] : ['payments'])) {
            throw new BusinessRuleException(EnsureAdminCan::MESSAGE, 403);
        }

        $query = Payment::query()->orderByDesc('created_at')->orderByDesc('id');

        if ($forOrder) {
            $query->where('order_id', (int) $orderId);
        }

        return ApiResponse::ok(PaymentResource::collection($query->get()));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new PaymentResource(Payment::query()->findOrFail($id)));
    }

    /** POST /admin/payments/{paymentId}/refund — immediately settled (doc 06 §6.4). */
    public function refund(Request $request, int $id, RefundService $refunds): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric'],
            'reason' => ['nullable', 'string'],
        ]);

        $payment = $refunds->direct($id, (float) $data['amount'], $data['reason'] ?? null, $this->actor($request));

        return ApiResponse::ok(new PaymentResource($payment));
    }
}
