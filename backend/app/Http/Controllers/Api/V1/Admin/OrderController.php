<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\AdminOrderResource;
use App\Models\Order;
use App\Models\Payment;
use App\Services\OrderCancellationService;
use App\Services\StoreMailer;
use App\Support\ApiResponse;
use App\Support\Input;
use App\Support\Timeline;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * Admin orders (doc 05 §5).
 */
class OrderController extends AdminController
{
    /** GET /admin/orders?userId= — newest first. */
    public function index(Request $request): JsonResponse
    {
        $query = Order::query()->with('user')->orderByDesc('created_at')->orderByDesc('id');

        $userId = $request->query('userId');
        if ($userId !== null && $userId !== '') {
            $query->where('user_id', (int) $userId);
        }

        return ApiResponse::ok(AdminOrderResource::collection($query->get()));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new AdminOrderResource(Order::query()->with('user')->findOrFail($id)));
    }

    /** PATCH /admin/orders/{id} — partial update with an optional timeline entry. */
    public function update(Request $request, int $id, StoreMailer $mailer): JsonResponse
    {
        $request->validate([
            'fulfillmentStatus' => ['sometimes', 'in:unfulfilled,partially_fulfilled,fulfilled,cancelled,returned'],
            'shippingStatus' => ['sometimes', 'in:pending,shipped,delivered,recalled'],
            'paymentStatus' => ['sometimes', 'in:pending,paid,failed,partially_refunded,refunded,voided'],
            'trackingNumber' => ['sometimes', 'nullable', 'string', 'max:100'],
            'trackingUrl' => ['sometimes', 'nullable', 'string', 'max:500'],
            'notes' => ['sometimes', 'nullable', 'string'],
            'deliveredAt' => ['sometimes', 'nullable', 'date'],
            'shippingAddress' => ['sometimes', 'array'],
            'event' => ['sometimes', 'nullable', 'array'],
        ]);

        $actor = $this->actor($request);
        $body = $request->all();

        [$order, $shipped] = DB::transaction(function () use ($id, $body, $actor) {
            $order = Order::query()->lockForUpdate()->findOrFail($id);
            $wasShipped = $order->shipping_status === 'shipped';
            $wasDelivered = $order->shipping_status === 'delivered';

            foreach (['fulfillmentStatus' => 'fulfillment_status', 'shippingStatus' => 'shipping_status', 'paymentStatus' => 'payment_status'] as $key => $column) {
                if (array_key_exists($key, $body)) {
                    $order->{$column} = (string) $body[$key];
                }
            }
            foreach (['trackingNumber' => 'tracking_number', 'trackingUrl' => 'tracking_url'] as $key => $column) {
                if (array_key_exists($key, $body)) {
                    $order->{$column} = Input::nullableText($body[$key]);
                }
            }
            if (array_key_exists('notes', $body)) {
                $order->notes = Input::text($body['notes']);
            }
            if (array_key_exists('shippingAddress', $body) && is_array($body['shippingAddress'])) {
                $order->shipping_address = $body['shippingAddress'];
            }

            // Prefer the server clock for deliveredAt.
            if ($order->shipping_status === 'delivered' && ! $wasDelivered) {
                $order->delivered_at = now();
            } elseif (array_key_exists('deliveredAt', $body)) {
                $order->delivered_at = Input::date($body['deliveredAt']);
            }

            $event = $body['event'] ?? null;
            if (is_array($event) && is_string($event['action'] ?? null) && trim($event['action']) !== '') {
                $order->addEvents(Timeline::entry(
                    $event['action'],
                    is_string($event['note'] ?? null) ? $event['note'] : null,
                    $actor
                ));
            }

            $order->save();

            // Mirror paymentStatus onto the payment row (the daily COD "Mark as paid").
            if (array_key_exists('paymentStatus', $body) && in_array($body['paymentStatus'], ['paid', 'failed'], true)) {
                $payment = Payment::query()->where('order_id', $order->id)->lockForUpdate()->first();
                if ($payment && ! in_array($payment->status, ['refunded', 'partially_refunded', 'refund_pending'], true)) {
                    $payment->status = $body['paymentStatus'] === 'paid' ? 'captured' : 'failed';
                    $payment->save();
                }
            }

            return [$order, ! $wasShipped && $order->shipping_status === 'shipped'];
        });

        if ($shipped) {
            $mailer->orderShipped($order);
        }

        return ApiResponse::ok(new AdminOrderResource($order->fresh('user')));
    }

    /** POST /admin/orders/{id}/cancel — doc 06 §5, admin path. */
    public function cancel(Request $request, int $id, OrderCancellationService $cancellation): JsonResponse
    {
        $request->validate([
            'reason' => ['nullable', 'string'],
            'restock' => ['nullable', 'boolean'],
            'refund' => ['nullable', 'array'],
            'refund.method' => ['nullable', 'in:original_payment,store_credit,bank_transfer,upi'],
            'refund.amount' => ['nullable', 'numeric', 'min:0'],
            'refund.reference' => ['nullable', 'string', 'max:191'],
            'recall' => ['nullable', 'array'],
        ]);

        $order = $cancellation->cancel($id, [
            'reason' => $request->input('reason'),
            'restock' => $request->boolean('restock'),
            'refund' => $request->input('refund'),
            'recall' => $request->input('recall'),
        ], $this->actor($request), byAdmin: true);

        return ApiResponse::ok(new AdminOrderResource($order->load('user')));
    }
}
