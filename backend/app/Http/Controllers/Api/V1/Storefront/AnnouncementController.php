<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\AnnouncementResource;
use App\Models\Announcement;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class AnnouncementController extends Controller
{
    /** GET /announcements — showing right now, by sortOrder. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(AnnouncementResource::collection(
            Announcement::query()->live()->orderBy('sort_order')->orderBy('id')->get()
        ));
    }
}
