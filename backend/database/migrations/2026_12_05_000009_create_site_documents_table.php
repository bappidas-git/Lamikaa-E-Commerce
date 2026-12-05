<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Four singleton documents: settings, heroConfig, dealsConfig, siteContent.
        // LONGTEXT (not JSON) so the document is returned exactly as stored —
        // MySQL's JSON type re-orders object keys.
        Schema::create('site_documents', function (Blueprint $table) {
            $table->string('key', 50)->primary();
            $table->longText('value');
            $table->timestamp('updated_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('site_documents');
    }
};
