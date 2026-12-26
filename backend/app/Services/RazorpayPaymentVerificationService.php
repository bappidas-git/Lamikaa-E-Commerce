<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Support\Timeline;
use Illuminate\Support\Facades\DB;
use Razorpay\Api\Errors\SignatureVerificationError;

class RazorpayPaymentVerificationService
{
    public function __construct(private readonly RazorpayOrderGateway $gateway) {}

    public function verify(Order $order, User $user, array $data): Order
    {
        return DB::transaction(function () use ($order, $user, $data) {
            $lockedOrder = Order::query()->lockForUpdate()->findOrFail($order->id);
            $payment = Payment::query()->where('order_id', $lockedOrder->id)->lockForUpdate()->first();

            if (
                config('store.online_payments_mode') !== 'razorpay'
                || ! in_array($lockedOrder->payment_method, OrderPlacementService::ONLINE_METHODS, true)
                || (int) $lockedOrder->user_id !== (int) $user->id
                || $lockedOrder->fulfillment_status === 'cancelled'
                || $lockedOrder->cancelled_at !== null
                || ! $payment
                || $payment->gateway !== 'razorpay'
                || $payment->gateway_order_id !== $data['razorpay_order_id']
            ) {
                throw new BusinessRuleException('This payment does not match an order awaiting Razorpay payment.');
            }

            try {
                $this->gateway->verifyPaymentSignature([
                    'razorpay_order_id' => $data['razorpay_order_id'],
                    'razorpay_payment_id' => $data['razorpay_payment_id'],
                    'razorpay_signature' => $data['razorpay_signature'],
                ]);
            } catch (SignatureVerificationError) {
                throw new BusinessRuleException('Payment verification failed.');
            }

            if (
                $payment->status === 'captured'
                && $lockedOrder->payment_status === 'paid'
                && $payment->transaction_id === $data['razorpay_payment_id']
            ) {
                return $lockedOrder;
            }

            if (
                $payment->status !== 'pending'
                || $lockedOrder->payment_status !== 'pending'
                || (int) round((float) $payment->amount * 100) <= 0
            ) {
                throw new BusinessRuleException('This payment can no longer be verified.', 409);
            }

            $payment->transaction_id = $data['razorpay_payment_id'];
            $payment->status = 'captured';
            $gatewayResponse = $payment->gateway_response ?? [];
            $gatewayResponse['razorpay_payment_id'] = $data['razorpay_payment_id'];
            $gatewayResponse['payment_verified_at'] = now()->toISOString();
            $payment->gateway_response = $gatewayResponse;
            $payment->save();

            $lockedOrder->payment_status = 'paid';
            $lockedOrder->addEvents(Timeline::entry(
                'Payment captured',
                'Razorpay payment received',
                'Customer'
            ));
            $lockedOrder->save();

            return $lockedOrder->fresh();
        });
    }
}
