<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->string('order_number', 40)->unique();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->json('items');
            $table->json('shipping_address');
            $table->json('billing_address');
            $table->decimal('subtotal', 12, 2);
            $table->decimal('discount_amount', 12, 2)->default(0);
            $table->string('coupon_code', 50)->nullable()->index();
            $table->boolean('coupon_restored')->default(false);
            $table->decimal('shipping_amount', 12, 2)->default(0);
            $table->decimal('tax_amount', 12, 2)->default(0);
            $table->decimal('cod_fee', 12, 2)->default(0);
            $table->decimal('total', 12, 2);
            $table->decimal('store_credit_used', 12, 2)->default(0);
            $table->boolean('store_credit_returned')->default(false);
            $table->decimal('amount_payable', 12, 2);
            $table->string('payment_method', 20);
            $table->string('payment_status', 30)->default('pending')->index();
            $table->string('fulfillment_status', 30)->default('unfulfilled')->index();
            $table->string('shipping_status', 30)->default('pending');
            $table->string('tracking_number', 100)->nullable();
            $table->string('tracking_url', 500)->nullable();
            $table->string('shiprocket_order_id', 100)->nullable();
            $table->text('notes');
            $table->json('status_history');
            $table->dateTime('delivered_at')->nullable();
            $table->dateTime('cancelled_at')->nullable();
            $table->text('cancel_reason')->nullable();
            $table->json('recall')->nullable();
            $table->string('refund_status', 20)->nullable();
            $table->string('refund_method', 30)->nullable();
            $table->json('pending_refund')->nullable();
            $table->decimal('refunded_amount', 12, 2)->default(0);
            $table->dateTime('refund_completed_at')->nullable();
            $table->timestamps();

            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('orders');
    }
};
