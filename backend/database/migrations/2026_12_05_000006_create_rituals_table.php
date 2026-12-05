<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('rituals', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 191)->unique();
            $table->string('name', 255);
            $table->string('tagline', 255)->default('');
            $table->text('story');
            $table->text('image');
            $table->string('duration', 100)->default('');
            $table->foreignId('category_id')->nullable()->constrained('categories')->nullOnDelete();
            $table->json('steps');
            $table->boolean('is_active')->default(true);
            $table->integer('sort_order')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('rituals');
    }
};
