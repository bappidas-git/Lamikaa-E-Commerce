<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Http\Controllers\Controller;
use App\Http\Resources\OrderResource;
use App\Models\Order;
use App\Services\RazorpayOrderService;
use App\Services\RazorpayPaymentVerificationService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Customer payment gateway endpoints.
 */
class PaymentController extends Controller
{
    /** POST /payments/razorpay/order */
    public function createOrder(Request $request, RazorpayOrderService $razorpayOrders): JsonResponse
    {
        $data = $request->validate([
            'orderId' => ['required', 'integer', 'min:1'],
        ]);

        $order = Order::query()
            ->where('user_id', $request->user()->id)
            ->findOrFail((int) $data['orderId']);

        return ApiResponse::ok($razorpayOrders->create($order, $request->user()));
    }

    /** POST /payments/razorpay/verify */
    public function verify(
        Request $request,
        RazorpayPaymentVerificationService $verification
    ): JsonResponse {
        $data = $request->validate([
            'orderId' => ['required', 'integer', 'min:1'],
            'razorpay_order_id' => ['required', 'string', 'max:100'],
            'razorpay_payment_id' => ['required', 'string', 'max:100'],
            'razorpay_signature' => ['required', 'string', 'regex:/\A[a-f0-9]{64}\z/i'],
        ]);

        $order = Order::query()
            ->where('user_id', $request->user()->id)
            ->findOrFail((int) $data['orderId']);

        return ApiResponse::ok(new OrderResource(
            $verification->verify($order, $request->user(), $data)
        ));
    }
}
