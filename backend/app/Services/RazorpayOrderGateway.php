<?php

namespace App\Services;

use App\Exceptions\BusinessRuleException;
use Razorpay\Api\Api;

class RazorpayOrderGateway
{
    public function keyId(): string
    {
        return (string) config('services.razorpay.key_id', '');
    }

    public function create(array $attributes): array
    {
        return $this->client()->order->create($attributes)->toArray();
    }

    public function verifyPaymentSignature(array $attributes): void
    {
        $this->client()->utility->verifyPaymentSignature($attributes);
    }

    public function fetchOrder(string $gatewayOrderId): array
    {
        return $this->client()->order->fetch($gatewayOrderId)->toArray();
    }

    public function updateOrder(string $gatewayOrderId, array $notes): array
    {
        return $this->client()->order->fetch($gatewayOrderId)->edit(['notes' => $notes])->toArray();
    }

    public function fetchPaymentsForOrder(string $gatewayOrderId): array
    {
        return $this->client()->order->fetch($gatewayOrderId)->payments()->toArray();
    }

    private function client(): Api
    {
        $keyId = $this->keyId();
        $keySecret = (string) config('services.razorpay.key_secret', '');
        if ($keyId === '' || $keySecret === '') {
            throw new BusinessRuleException('Online payment is not available right now.', 503);
        }

        return new Api($keyId, $keySecret);
    }
}
