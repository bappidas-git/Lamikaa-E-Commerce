<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class HeroController extends Controller
{
    /** GET /hero/config — opaque document, {} when never stored. */
    public function config(SiteDocuments $documents): JsonResponse
    {
        return ApiResponse::ok($documents->get(SiteDocuments::HERO) ?? new \stdClass);
    }
}
