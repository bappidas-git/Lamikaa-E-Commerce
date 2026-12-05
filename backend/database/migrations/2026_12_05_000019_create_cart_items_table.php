<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cart_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('product_id')->constrained('products')->cascadeOnDelete();
            $table->string('variant_id', 100)->nullable();
            $table->string('variant_name', 191)->nullable();
            $table->string('name', 255);
            $table->text('image');
            $table->decimal('price', 12, 2)->default(0);
            $table->decimal('compare_price', 12, 2)->default(0);
            $table->char('currency', 3)->default('INR');
            $table->integer('quantity')->default(1);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cart_items');
    }
};
