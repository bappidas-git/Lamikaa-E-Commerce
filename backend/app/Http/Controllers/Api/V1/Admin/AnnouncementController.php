<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\AnnouncementResource;
use App\Models\Announcement;
use App\Support\ApiResponse;
use App\Support\Fields;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AnnouncementController extends AdminController
{
    private const FIELDS = [
        'text' => ['text', 'text'],
        'link' => ['link', 'text'],
        'isActive' => ['is_active', 'bool'],
        'sortOrder' => ['sort_order', 'int'],
        'startsAt' => ['starts_at', 'date'],
        'endsAt' => ['ends_at', 'date'],
    ];

    public function index(): JsonResponse
    {
        return ApiResponse::ok(AnnouncementResource::collection(Announcement::query()->orderBy('sort_order')->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $request->validate(['text' => ['required', 'string', 'regex:/\S/']]);
        $announcement = Fields::apply(new Announcement, $request->all(), self::FIELDS);
        $announcement->save();

        return ApiResponse::created(new AnnouncementResource($announcement->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $request->validate(['text' => ['sometimes', 'string', 'regex:/\S/']]);
        $announcement = Announcement::query()->findOrFail($id);
        Fields::apply($announcement, $request->all(), self::FIELDS);
        $announcement->save();

        return ApiResponse::ok(new AnnouncementResource($announcement->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Announcement::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }

    /** PUT /admin/announcements/reorder */
    public function reorder(Request $request): JsonResponse
    {
        $request->validate(['order' => ['required', 'array']]);
        Fields::reorder(Announcement::class, $request->input('order'));

        return ApiResponse::ok(true);
    }
}
