<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use RuntimeException;

class RazorpayOrderService
{
    public function __construct(private readonly RazorpayOrderGateway $gateway) {}

    public function fetchOrder(Order $order): array
    {
        return $this->gateway->fetchOrder($this->gatewayOrderId($order));
    }

    public function updateOrder(Order $order, array $notes): array
    {
        return $this->gateway->updateOrder($this->gatewayOrderId($order), $notes);
    }

    public function fetchPaymentsForOrder(Order $order): array
    {
        return $this->gateway->fetchPaymentsForOrder($this->gatewayOrderId($order));
    }

    public function create(Order $order, User $user): array
    {
        return DB::transaction(function () use ($order, $user) {
            $lockedOrder = Order::query()->lockForUpdate()->findOrFail($order->id);
            $payment = Payment::query()->where('order_id', $lockedOrder->id)->lockForUpdate()->first();

            if (
                config('store.online_payments_mode') !== 'razorpay'
                || ! in_array($lockedOrder->payment_method, OrderPlacementService::ONLINE_METHODS, true)
                || $lockedOrder->payment_status !== 'pending'
                || $lockedOrder->fulfillment_status === 'cancelled'
                || $lockedOrder->cancelled_at !== null
                || ! $payment
                || $payment->gateway !== 'razorpay'
                || $payment->status !== 'pending'
            ) {
                throw new BusinessRuleException('This order is not awaiting a Razorpay payment.');
            }

            $amount = (int) round((float) $payment->amount * 100);
            if ($amount <= 0) {
                throw new BusinessRuleException('There is no amount due for this order.');
            }

            $keyId = $this->gateway->keyId();
            if ($keyId === '') {
                throw new BusinessRuleException('Online payment is not available right now.', 503);
            }

            if ($payment->gateway_order_id !== null && $payment->gateway_order_id !== '') {
                $gatewayOrderId = $payment->gateway_order_id;
            } else {
                $gatewayResponse = $this->gateway->create([
                    'amount' => $amount,
                    'currency' => 'INR',
                    'receipt' => $lockedOrder->order_number,
                    'notes' => [
                        'order_id' => (string) $lockedOrder->id,
                        'order_number' => $lockedOrder->order_number,
                    ],
                    'partial_payment' => false,
                ]);
                $gatewayOrderId = $gatewayResponse['id'] ?? null;

                if (! is_string($gatewayOrderId) || $gatewayOrderId === '') {
                    throw new RuntimeException('Razorpay did not return an order ID.');
                }
                if (
                    (int) ($gatewayResponse['amount'] ?? 0) !== $amount
                    || ($gatewayResponse['currency'] ?? null) !== 'INR'
                ) {
                    throw new RuntimeException('Razorpay returned an order with an unexpected amount or currency.');
                }

                $payment->gateway_order_id = $gatewayOrderId;
                $payment->gateway_response = $gatewayResponse;
                $payment->save();
            }

            return [
                'keyId' => $keyId,
                'razorpayOrderId' => $gatewayOrderId,
                'amount' => $amount,
                'currency' => 'INR',
                'name' => config('app.name'),
                'prefill' => [
                    'name' => $user->fullName(),
                    'email' => $user->email,
                    'contact' => $user->phone,
                ],
            ];
        });
    }

    private function gatewayOrderId(Order $order): string
    {
        $payment = Payment::query()->where('order_id', $order->id)->first();

        if (
            ! $payment
            || $payment->gateway !== 'razorpay'
            || ! is_string($payment->gateway_order_id)
            || $payment->gateway_order_id === ''
        ) {
            throw new BusinessRuleException('No Razorpay order is linked to this order.');
        }

        return $payment->gateway_order_id;
    }
}
