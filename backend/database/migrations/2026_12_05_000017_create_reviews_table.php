<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('reviews', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained('products')->cascadeOnDelete();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('user_name', 191);
            $table->unsignedTinyInteger('rating');
            $table->string('title', 255)->default('');
            $table->text('body');
            $table->enum('status', ['pending', 'approved', 'rejected'])->default('pending');
            $table->string('source', 20)->default('customer');
            $table->boolean('is_sample')->default(false);
            $table->boolean('is_verified_purchase')->default(false);
            $table->boolean('featured')->default(false);
            $table->integer('helpful_count')->default(0);
            $table->longText('avatar')->nullable();
            $table->json('photos');
            $table->unsignedBigInteger('order_id')->nullable();
            $table->string('order_number', 40)->nullable();
            $table->timestamps();

            // One review per customer per product (many NULL user_id rows allowed for admin-written ones).
            $table->unique(['user_id', 'product_id']);
            $table->index(['product_id', 'status']);
            $table->index(['status', 'created_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('reviews');
    }
};
