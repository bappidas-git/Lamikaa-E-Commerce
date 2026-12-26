<?php

namespace Tests\Feature;

use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Services\RazorpayOrderGateway;
use App\Services\RazorpayOrderService;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Mockery;
use Razorpay\Api\Errors\SignatureVerificationError;
use Tests\TestCase;

class RazorpayOrderTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        config(['store.online_payments_mode' => 'razorpay']);
    }

    public function test_customer_can_request_gateway_checkout_details_for_their_order(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('keyId')->once()->andReturn('rzp_test_public');
        $gateway->shouldReceive('create')
            ->once()
            ->with([
                'amount' => 12500,
                'currency' => 'INR',
                'receipt' => $order->order_number,
                'notes' => ['order_id' => (string) $order->id, 'order_number' => $order->order_number],
                'partial_payment' => false,
            ])
            ->andReturn([
                'id' => 'order_test_123',
                'amount' => 12500,
                'currency' => 'INR',
                'status' => 'created',
            ]);
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->postJson('/api/v1/payments/razorpay/order', ['orderId' => $order->id])
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.razorpayOrderId', 'order_test_123')
            ->assertJsonPath('data.amount', 12500)
            ->assertJsonPath('data.currency', 'INR')
            ->assertJsonPath('data.keyId', 'rzp_test_public')
            ->assertJsonPath('data.prefill.name', 'Test Customer');

        $this->assertDatabaseHas('payments', [
            'order_id' => $order->id,
            'gateway_order_id' => 'order_test_123',
        ]);
    }

    public function test_customer_cannot_create_a_gateway_order_for_another_customers_order(): void
    {
        $owner = $this->customer('owner@example.com');
        $order = $this->orderFor($owner);
        $this->customer('other@example.com');

        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldNotReceive('keyId');
        $gateway->shouldNotReceive('create');
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->postJson('/api/v1/payments/razorpay/order', ['orderId' => $order->id])
            ->assertNotFound();
    }

    public function test_retries_reuse_the_existing_gateway_order(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $payment = Payment::query()->where('order_id', $order->id)->firstOrFail();
        $payment->gateway_order_id = 'order_already_created';
        $payment->gateway_response = ['id' => 'order_already_created'];
        $payment->save();

        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('keyId')->once()->andReturn('rzp_test_public');
        $gateway->shouldNotReceive('create');
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->postJson('/api/v1/payments/razorpay/order', ['orderId' => $order->id])
            ->assertOk()
            ->assertJsonPath('data.razorpayOrderId', 'order_already_created');
    }

    public function test_valid_checkout_signature_marks_order_and_payment_paid(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('verifyPaymentSignature')
            ->once()
            ->with([
                'razorpay_order_id' => 'order_gateway_123',
                'razorpay_payment_id' => 'pay_gateway_456',
                'razorpay_signature' => str_repeat('a', 64),
            ]);
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->postJson('/api/v1/payments/razorpay/verify', $this->verificationPayload($order))
            ->assertOk()
            ->assertJsonPath('success', true)
            ->assertJsonPath('data.paymentStatus', 'paid');

        $this->assertDatabaseHas('payments', [
            'order_id' => $order->id,
            'transaction_id' => 'pay_gateway_456',
            'status' => 'captured',
        ]);
        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'payment_status' => 'paid',
        ]);
        $this->assertSame(
            'Payment captured',
            Order::query()->findOrFail($order->id)->status_history[0]['action']
        );
    }

    public function test_invalid_checkout_signature_does_not_change_payment_state(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('verifyPaymentSignature')
            ->once()
            ->andThrow(new SignatureVerificationError('Invalid signature passed'));
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->postJson('/api/v1/payments/razorpay/verify', $this->verificationPayload($order))
            ->assertUnprocessable()
            ->assertJsonPath('message', 'Payment verification failed.');

        $this->assertDatabaseHas('payments', [
            'order_id' => $order->id,
            'transaction_id' => null,
            'status' => 'pending',
        ]);
        $this->assertDatabaseHas('orders', [
            'id' => $order->id,
            'payment_status' => 'pending',
        ]);
    }

    public function test_checkout_signature_is_verified_with_the_configured_razorpay_secret(): void
    {
        config([
            'services.razorpay.key_id' => 'rzp_test_public',
            'services.razorpay.key_secret' => 'test-secret',
        ]);
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $payload = $this->verificationPayload($order);
        $payload['razorpay_signature'] = hash_hmac(
            'sha256',
            'order_gateway_123|pay_gateway_456',
            'test-secret'
        );

        $this->postJson('/api/v1/payments/razorpay/verify', $payload)
            ->assertOk()
            ->assertJsonPath('data.paymentStatus', 'paid');
    }

    public function test_gateway_order_id_must_match_the_order_before_verification(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldNotReceive('verifyPaymentSignature');
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $payload = $this->verificationPayload($order);
        $payload['razorpay_order_id'] = 'order_different';

        $this->postJson('/api/v1/payments/razorpay/verify', $payload)
            ->assertUnprocessable()
            ->assertJsonPath('message', 'This payment does not match an order awaiting Razorpay payment.');
    }

    public function test_repeated_valid_verification_does_not_duplicate_timeline_entries(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('verifyPaymentSignature')->twice();
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $payload = $this->verificationPayload($order);
        $this->postJson('/api/v1/payments/razorpay/verify', $payload)->assertOk();
        $this->postJson('/api/v1/payments/razorpay/verify', $payload)->assertOk();

        $this->assertCount(1, Order::query()->findOrFail($order->id)->status_history);
    }

    public function test_order_read_and_update_operations_use_the_linked_gateway_order(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $notes = ['source' => 'checkout'];
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('fetchOrder')
            ->once()
            ->with('order_gateway_123')
            ->andReturn(['id' => 'order_gateway_123', 'status' => 'created']);
        $gateway->shouldReceive('updateOrder')
            ->once()
            ->with('order_gateway_123', $notes)
            ->andReturn(['id' => 'order_gateway_123', 'notes' => $notes]);
        $this->app->instance(RazorpayOrderGateway::class, $gateway);
        $service = $this->app->make(RazorpayOrderService::class);

        $this->assertSame(
            ['id' => 'order_gateway_123', 'status' => 'created'],
            $service->fetchOrder($order)
        );
        $this->assertSame(
            ['id' => 'order_gateway_123', 'notes' => $notes],
            $service->updateOrder($order, $notes)
        );
    }

    public function test_payment_list_operation_uses_the_linked_gateway_order(): void
    {
        $user = $this->customer('owner@example.com');
        $order = $this->orderFor($user);
        $this->setGatewayOrderId($order, 'order_gateway_123');
        $payments = ['entity' => 'collection', 'count' => 1, 'items' => [['id' => 'pay_gateway_456']]];
        $gateway = Mockery::mock(RazorpayOrderGateway::class);
        $gateway->shouldReceive('fetchPaymentsForOrder')
            ->once()
            ->with('order_gateway_123')
            ->andReturn($payments);
        $this->app->instance(RazorpayOrderGateway::class, $gateway);

        $this->assertSame(
            $payments,
            $this->app->make(RazorpayOrderService::class)->fetchPaymentsForOrder($order)
        );
    }

    private function customer(string $email): User
    {
        $user = User::query()->create([
            'email' => $email,
            'password' => 'secret-password',
            'first_name' => 'Test',
            'last_name' => 'Customer',
            'phone' => '+911234567890',
        ]);
        Sanctum::actingAs($user, ['*'], 'customer');

        return $user;
    }

    private function orderFor(User $user): Order
    {
        $order = Order::query()->create([
            'order_number' => 'ORD-20261226-ABCD',
            'user_id' => $user->id,
            'items' => [],
            'shipping_address' => [],
            'billing_address' => [],
            'subtotal' => 125,
            'total' => 125,
            'amount_payable' => 125,
            'payment_method' => 'card',
            'notes' => '',
            'status_history' => [],
        ]);

        Payment::query()->create([
            'order_id' => $order->id,
            'order_number' => $order->order_number,
            'user_id' => $user->id,
            'amount' => 125,
            'payment_method' => 'card',
            'gateway' => 'razorpay',
            'refund_reason' => '',
            'refunds' => [],
        ]);

        return $order;
    }

    private function setGatewayOrderId(Order $order, string $gatewayOrderId): void
    {
        Payment::query()->where('order_id', $order->id)->update(['gateway_order_id' => $gatewayOrderId]);
    }

    private function verificationPayload(Order $order): array
    {
        return [
            'orderId' => $order->id,
            'razorpay_order_id' => 'order_gateway_123',
            'razorpay_payment_id' => 'pay_gateway_456',
            'razorpay_signature' => str_repeat('a', 64),
        ];
    }
}
