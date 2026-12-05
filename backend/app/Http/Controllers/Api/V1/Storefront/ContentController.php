<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class ContentController extends Controller
{
    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    /** GET /content — the siteContent document, exactly as stored. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok($this->documents->get(SiteDocuments::CONTENT) ?? new \stdClass);
    }

    /** GET /content/{key} — one section; unknown key → data null. */
    public function show(string $key): JsonResponse
    {
        $content = $this->documents->get(SiteDocuments::CONTENT);

        return ApiResponse::ok($content !== null && property_exists($content, $key) ? $content->{$key} : null);
    }
}
