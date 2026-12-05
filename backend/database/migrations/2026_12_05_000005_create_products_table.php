<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->string('slug', 191)->unique();
            $table->string('name', 255);
            $table->string('short_name', 191)->default('');
            $table->string('sku', 100)->default('')->index();
            $table->string('brand', 191)->default('');
            $table->foreignId('category_id')->nullable()->constrained('categories')->restrictOnDelete();
            $table->json('category_ids');
            $table->json('concerns');
            $table->json('ritual_step')->nullable();
            $table->string('hero_headline', 255)->default('');
            $table->text('hero_subtext');
            $table->integer('hero_order')->nullable()->index();
            $table->json('hero_background')->nullable();
            $table->text('promise');
            $table->text('short_description');
            $table->longText('description');
            $table->decimal('price', 12, 2)->nullable();
            $table->boolean('price_tba')->default(false);
            $table->string('price_source', 100)->nullable();
            $table->decimal('compare_price', 12, 2)->default(0);
            $table->decimal('cost_price', 12, 2)->default(0);
            $table->char('currency', 3)->default('INR');
            $table->string('size', 100)->default('');
            $table->integer('stock')->default(0);
            $table->integer('low_stock_threshold')->default(10);
            $table->decimal('weight', 8, 3)->default(0);
            $table->json('dimensions')->nullable();
            $table->json('variants');
            $table->json('badges');
            $table->json('key_ingredients');
            $table->json('benefits');
            $table->json('how_to_use');
            $table->text('ingredients_list');
            $table->json('pack_claims');
            $table->string('fragrance_note', 255)->default('');
            $table->text('caution');
            $table->json('suitable_for');
            $table->json('media');
            $table->json('images');
            $table->text('image');
            $table->json('faqs');
            $table->json('tags');
            $table->json('related_product_ids');
            $table->json('frequently_bought_together_ids');
            $table->boolean('featured')->default(false)->index();
            $table->boolean('trending')->default(false)->index();
            $table->boolean('hot')->default(false);
            $table->boolean('is_new')->default(false);
            $table->boolean('is_active')->default(true)->index();
            $table->decimal('rating', 2, 1)->default(0);
            $table->integer('total_reviews')->default(0);
            $table->string('meta_title', 255)->default('');
            $table->text('meta_description');
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
