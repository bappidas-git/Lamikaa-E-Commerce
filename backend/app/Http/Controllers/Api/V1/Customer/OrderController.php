<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Http\Controllers\Controller;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Services\OrderCancellationService;
use App\Services\OrderPlacementService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Customer orders (doc 04 §8). Always scoped by the token's user.
 */
class OrderController extends Controller
{
    /** GET /orders — newest first (?userId= is ignored). */
    public function index(Request $request): JsonResponse
    {
        return ApiResponse::ok(OrderResource::collection(
            Order::query()->where('user_id', $request->user()->id)->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    /** GET /orders/{id} — 404 when it is not the caller's. */
    public function show(Request $request, int $id): JsonResponse
    {
        return ApiResponse::ok(new OrderResource(
            Order::query()->where('user_id', $request->user()->id)->findOrFail($id)
        ));
    }

    /** GET /orders/number/{orderNumber} — unknown / not theirs → data null. */
    public function showByNumber(Request $request, string $orderNumber): JsonResponse
    {
        $order = Order::query()->where('user_id', $request->user()->id)->where('order_number', $orderNumber)->first();

        return ApiResponse::ok($order ? new OrderResource($order) : null);
    }

    /** POST /orders — doc 06 §2. */
    public function store(Request $request, OrderPlacementService $placement): JsonResponse
    {
        $required = ['required', 'string', 'regex:/\S/'];

        $data = $request->validate([
            'items' => ['required', 'array', 'min:1'],
            'items.*.productId' => ['required', 'integer'],
            'items.*.variantId' => ['nullable'],
            'items.*.quantity' => ['required', 'integer', 'min:1'],
            'shippingAddress' => ['required', 'array'],
            'shippingAddress.firstName' => $required,
            'shippingAddress.lastName' => $required,
            'shippingAddress.phone' => $required,
            'shippingAddress.addressLine1' => $required,
            'shippingAddress.city' => $required,
            'shippingAddress.state' => $required,
            'shippingAddress.postalCode' => $required,
            'billingAddress' => ['required', 'array'],
            'paymentMethod' => ['required', 'string', 'in:'.implode(',', OrderPlacementService::PAYMENT_METHODS)],
            'couponCode' => ['nullable', 'string', 'max:50'],
            'shippingMethodId' => ['nullable', 'integer'],
            'shippingAmount' => ['nullable', 'numeric'],
            'storeCreditUsed' => ['nullable', 'numeric', 'min:0'],
            'total' => ['required', 'numeric'],
            'notes' => ['nullable', 'string'],
        ], [
            'items.required' => 'Your cart is empty.',
            'items.min' => 'Your cart is empty.',
            'shippingAddress.required' => 'Please enter a delivery address.',
            'shippingAddress.*.required' => 'Please complete the delivery address.',
            'shippingAddress.*.regex' => 'Please complete the delivery address.',
            'billingAddress.required' => 'Please enter a billing address.',
            'paymentMethod.required' => 'Please choose a payment method.',
            'paymentMethod.in' => 'Please choose a payment method.',
        ]);

        // Addresses are stored as sent.
        $data['shippingAddress'] = $request->input('shippingAddress');
        $data['billingAddress'] = $request->input('billingAddress');
        $data['items'] = array_map(fn ($item) => [
            'productId' => (int) $item['productId'],
            'variantId' => $item['variantId'] ?? null,
            'quantity' => (int) $item['quantity'],
            'name' => $item['name'] ?? null,
        ], $request->input('items'));

        $order = $placement->place($request->user(), $data);

        return ApiResponse::created(new OrderResource($order));
    }

    /** POST /orders/{id}/cancel — doc 06 §5, customer path. */
    public function cancel(Request $request, int $id, OrderCancellationService $cancellation): JsonResponse
    {
        $reason = $request->input('reason');

        $order = $cancellation->cancel(
            $id,
            ['reason' => is_string($reason) ? $reason : null, 'restock' => true],
            'Customer',
            byAdmin: false,
            customerId: $request->user()->id,
        );

        return ApiResponse::ok(new OrderResource($order));
    }
}
