<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Http\Resources\LeadResource;
use App\Models\Lead;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Leads (doc 05 §10).
 */
class LeadController extends AdminController
{
    public function index(): JsonResponse
    {
        return ApiResponse::ok(LeadResource::collection(
            Lead::query()->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }

    public function show(int $id): JsonResponse
    {
        return ApiResponse::ok(new LeadResource(Lead::query()->findOrFail($id)));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $request->validate([
            'status' => ['sometimes', 'in:new,contacted,resolved,spam,subscribed,unsubscribed'],
            'notes' => ['sometimes', 'nullable', 'string'],
        ]);

        $lead = Lead::query()->findOrFail($id);
        if ($request->has('status')) {
            $lead->status = (string) $request->input('status');
        }
        if ($request->has('notes')) {
            $lead->notes = Input::text($request->input('notes'));
        }
        $lead->save();

        return ApiResponse::ok(new LeadResource($lead->fresh()));
    }

    public function destroy(int $id): JsonResponse
    {
        Lead::query()->findOrFail($id)->delete();

        return ApiResponse::ok(true);
    }
}
