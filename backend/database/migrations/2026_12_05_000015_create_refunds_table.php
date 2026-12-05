<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('refunds', function (Blueprint $table) {
            $table->id();
            $table->string('refund_number', 40)->unique();
            $table->string('type', 30);
            $table->unsignedBigInteger('order_id')->nullable()->index();
            $table->string('order_number', 40)->nullable();
            $table->unsignedBigInteger('return_id')->nullable()->index();
            $table->string('return_number', 40)->nullable();
            $table->unsignedBigInteger('payment_id')->nullable();
            $table->decimal('amount', 12, 2);
            $table->string('method', 30);
            $table->text('reason');
            $table->string('reference', 191)->nullable();
            $table->string('status', 20)->default('pending')->index();
            $table->boolean('coupon_restored')->default(false);
            $table->dateTime('initiated_at');
            $table->dateTime('settled_at')->nullable();
            $table->string('actor', 191);   // JSON key: "by"
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('refunds');
    }
};
