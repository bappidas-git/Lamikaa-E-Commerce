<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\FaqResource;
use App\Models\Faq;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class FaqController extends Controller
{
    /** GET /faqs — ALL rows, inactive included, by sortOrder. */
    public function index(): JsonResponse
    {
        return ApiResponse::ok(FaqResource::collection(
            Faq::query()->orderBy('sort_order')->orderBy('id')->get()
        ));
    }
}
