<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * The four singleton JSON documents (doc 03 §3.9):
 * settings, heroConfig, dealsConfig, siteContent.
 *
 * `value` is kept as raw JSON text (LONGTEXT) so the document round-trips
 * byte-for-byte: key order is preserved and `{}` stays `{}` (doc 02 §7).
 * Use App\Services\SiteDocuments to read and write it.
 */
class SiteDocument extends Model
{
    public const CREATED_AT = null;

    protected $table = 'site_documents';

    protected $primaryKey = 'key';

    public $incrementing = false;

    protected $keyType = 'string';

    protected $fillable = ['key', 'value'];
}
