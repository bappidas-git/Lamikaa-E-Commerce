<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('shipping_methods', function (Blueprint $table) {
            $table->id();
            $table->string('name', 191);
            $table->string('carrier', 191)->default('');
            $table->text('description');
            $table->enum('rate_type', ['flat', 'free', 'calculated'])->default('flat');
            $table->decimal('flat_rate', 12, 2)->default(0);
            $table->decimal('free_above', 12, 2)->nullable();
            $table->string('estimated_days', 50)->default('');
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('shipping_methods');
    }
};
