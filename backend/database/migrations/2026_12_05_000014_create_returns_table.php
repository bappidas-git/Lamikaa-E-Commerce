<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('returns', function (Blueprint $table) {
            $table->id();
            $table->string('return_number', 40)->unique();
            $table->foreignId('order_id')->constrained('orders')->restrictOnDelete();
            $table->string('order_number', 40);
            $table->unsignedBigInteger('user_id')->nullable()->index();
            $table->json('items');
            $table->string('reason', 40);
            $table->text('reason_details');
            $table->string('status', 30)->default('requested')->index();
            $table->string('refund_status', 20)->default('pending');
            $table->string('refund_method', 30)->default('original_payment');
            $table->decimal('refund_amount', 12, 2)->default(0);
            $table->decimal('deduction_amount', 12, 2)->default(0);
            $table->boolean('restocked')->default(false);
            $table->boolean('store_credit_credited')->default(false);
            $table->string('return_tracking_number', 100)->nullable();
            $table->string('return_tracking_url', 500)->nullable();
            $table->string('return_carrier', 100)->nullable();
            $table->dateTime('pickup_scheduled_at')->nullable();
            $table->text('reject_reason')->nullable();
            $table->json('images');
            $table->text('notes');
            $table->json('status_history');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('returns');
    }
};
