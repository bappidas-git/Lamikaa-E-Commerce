<?php

namespace Database\Seeders;

use App\Services\SiteDocuments;
use Database\Seeders\Support\DbJson;
use Illuminate\Database\Seeder;

/** siteContent, heroConfig, dealsConfig and settings → site_documents. */
class SiteDocumentSeeder extends Seeder
{
    public function run(SiteDocuments $documents): void
    {
        foreach ([
            'siteContent' => SiteDocuments::CONTENT,
            'heroConfig' => SiteDocuments::HERO,
            'dealsConfig' => SiteDocuments::DEALS,
            'settings' => SiteDocuments::SETTINGS,
        ] as $source => $key) {
            $value = DbJson::object($source);
            if ($value !== null) {
                $documents->put($key, $value);
            }
        }
    }
}
