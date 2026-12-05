<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * The siteContent document (doc 05 §4).
 */
class ContentController extends AdminController
{
    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    public function index(): JsonResponse
    {
        return ApiResponse::ok($this->documents->get(SiteDocuments::CONTENT) ?? new \stdClass);
    }

    /** PATCH /admin/content/{key} — shallow-merge the body into the section. */
    public function update(Request $request, string $key): JsonResponse
    {
        if (! in_array($key, SiteDocuments::CONTENT_SECTIONS, true)) {
            abort(404);
        }

        $body = SiteDocuments::decodeObject($request->getContent());
        if ($body === null) {
            throw new BusinessRuleException('The content section must be a JSON object.');
        }

        $section = DB::transaction(function () use ($key, $body) {
            $content = $this->documents->get(SiteDocuments::CONTENT) ?? new \stdClass;
            $section = isset($content->{$key}) && is_object($content->{$key}) ? $content->{$key} : new \stdClass;

            foreach (get_object_vars($body) as $name => $value) {
                $section->{$name} = $value;
            }
            $content->{$key} = $section;

            $this->documents->put(SiteDocuments::CONTENT, $content);

            return $section;
        });

        return ApiResponse::ok($section);
    }
}
