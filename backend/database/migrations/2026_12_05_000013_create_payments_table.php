<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained('orders')->restrictOnDelete();
            $table->string('order_number', 40);
            $table->unsignedBigInteger('user_id')->nullable();
            $table->decimal('amount', 12, 2);
            $table->char('currency', 3)->default('INR');
            $table->string('payment_method', 20);
            $table->string('gateway', 30);
            $table->string('transaction_id', 100)->nullable()->index();
            $table->string('gateway_order_id', 100)->nullable();
            $table->string('status', 30)->default('pending')->index();
            $table->decimal('store_credit_applied', 12, 2)->default(0);
            $table->json('gateway_response');
            $table->json('pending_refund')->nullable();
            $table->decimal('refund_amount', 12, 2)->default(0);
            $table->text('refund_reason');
            $table->json('refunds');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};
