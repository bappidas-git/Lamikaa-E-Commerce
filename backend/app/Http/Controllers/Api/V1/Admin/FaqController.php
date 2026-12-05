<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\FaqResource;
use App\Models\Faq;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FaqController extends AdminController
{
    private const FIELDS = [
        'question' => ['question', 'text'],
        'answer' => ['answer', 'text'],
        'group' => ['faq_group', 'text'],
        'placements' => ['placements', 'list'],
        'productIds' => ['product_ids', 'intList'],
        'isActive' => ['is_active', 'bool'],
        'sortOrder' => ['sort_order', 'int'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(FaqResource::collection(Faq::query()->orderBy('sort_order')->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['question' => ['required', 'string', 'regex:/\S/']]);
        $faq = Fields::apply(new Faq, $request->all(), self::FIELDS);
        $this->defaultGroup($faq);
        $faq->save();

        return ApiResponse::created(new FaqResource($faq->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $request->validate(['question' => ['sometimes', 'string', 'regex:/\S/']]);
        $faq = Faq::query()->findOrFail($id);
        Fields::apply($faq, $request->all(), self::FIELDS);
        $this->defaultGroup($faq);
        $faq->save();

        return ApiResponse::ok(new FaqResource($faq->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Faq::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    /** PUT /admin/faqs/reorder */
    public function reorder(Request $request): JsonResponse
    {
        $request->validate(['order' => ['required', 'array']]);
        Fields::reorder(Faq::class, $request->input('order'));

        return ApiResponse::ok(true);
    }

    /** `group` defaults to "general" when absent. */
    private function defaultGroup(Faq $faq): void
    {
        if (! is_string($faq->faq_group) || $faq->faq_group === '') {
            $faq->faq_group = 'general';
        }
    }
}
