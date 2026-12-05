<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('users', function (Blueprint $table) {
            $table->id();
            $table->string('email', 191)->unique();
            $table->string('password', 255);
            $table->string('first_name', 100)->default('');
            $table->string('last_name', 100)->default('');
            $table->string('phone', 30)->default('');
            $table->text('avatar')->nullable();
            $table->json('addresses');
            $table->boolean('is_active')->default(true);
            $table->decimal('store_credit', 12, 2)->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('users');
    }
};
