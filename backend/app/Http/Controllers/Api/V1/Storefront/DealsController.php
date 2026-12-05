<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class DealsController extends Controller
{
    /** GET /deals/config — opaque; `enabled` is a boolean. */
    public function config(SiteDocuments $documents): JsonResponse
    {
        $deals = $documents->get(SiteDocuments::DEALS) ?? new \stdClass;
        if (property_exists($deals, 'enabled')) {
            $deals->enabled = (bool) $deals->enabled;
        }

        return ApiResponse::ok($deals);
    }
}
