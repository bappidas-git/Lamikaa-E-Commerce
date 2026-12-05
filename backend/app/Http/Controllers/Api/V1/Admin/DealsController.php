<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The dealsConfig document (opaque, REPLACE).
 */
class DealsController extends AdminController
{
    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    public function show(): JsonResponse
    {
        return ApiResponse::ok($this->documents->get(SiteDocuments::DEALS) ?? new \stdClass);
    }

    public function update(Request $request): JsonResponse
    {
        $document = SiteDocuments::decodeObject($request->getContent());
        if ($document === null) {
            throw new BusinessRuleException('The deals configuration must be a JSON object.');
        }
        if (property_exists($document, 'enabled')) {
            $document->enabled = (bool) $document->enabled;
        }
        $document->updatedAt = now()->toISOString();

        $this->documents->put(SiteDocuments::DEALS, $document);

        return ApiResponse::ok($this->documents->get(SiteDocuments::DEALS));
    }
}
