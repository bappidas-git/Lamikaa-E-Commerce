<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Models\Product;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

/**
 * The heroConfig document (opaque, REPLACE) and the hero carousel order (doc 05 §4).
 */
class HeroController extends AdminController
{
    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    public function show(): JsonResponse
    {
        return ApiResponse::ok($this->documents->get(SiteDocuments::HERO) ?? new \stdClass);
    }

    /** PUT /admin/hero/config — replace the whole document. */
    public function update(Request $request): JsonResponse
    {
        $document = SiteDocuments::decodeObject($request->getContent());
        if ($document === null) {
            throw new BusinessRuleException('The hero configuration must be a JSON object.');
        }
        $document->updatedAt = now()->toISOString();

        $this->documents->put(SiteDocuments::HERO, $document);

        return ApiResponse::ok($this->documents->get(SiteDocuments::HERO));
    }

    /** PUT /admin/hero/order — listed products get 1, 2, 3 …; every other product gets null. */
    public function order(Request $request): JsonResponse
    {
        $request->validate(['order' => ['present', 'array']]);
        $ids = Input::intList($request->input('order'));

        DB::transaction(function () use ($ids) {
            Product::query()->whereNotNull('hero_order')
                ->when($ids !== [], fn ($q) => $q->whereNotIn('id', $ids))
                ->update(['hero_order' => null]);

            foreach ($ids as $index => $id) {
                Product::query()->whereKey($id)->update(['hero_order' => $index + 1]);
            }
        });

        return ApiResponse::ok(true);
    }
}
