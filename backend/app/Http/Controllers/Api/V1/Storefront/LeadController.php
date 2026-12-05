<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Http\Resources\LeadResource;
use App\Models\Lead;
use App\Support\ApiResponse;
use App\Support\Input;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class LeadController extends Controller
{
    /** POST /leads/contact */
    public function contact(Request $request): JsonResponse
    {
        $data = $request->validate([
            'name' => ['required', 'string', 'max:191'],
            'email' => ['required', 'string', 'email', 'max:191'],
            'phone' => ['nullable', 'string', 'max:30'],
            'orderNumber' => ['nullable', 'string', 'max:40'],
            'category' => ['nullable', 'string', 'max:50'],
            'subject' => ['required', 'string', 'max:255'],
            'message' => ['required', 'string'],
        ]);

        $lead = Lead::query()->create([
            'type' => 'contact',
            'name' => $data['name'],
            'email' => Input::email($data['email']),
            'phone' => $data['phone'] ?? null,
            'order_number' => $data['orderNumber'] ?? null,
            'category' => $data['category'] ?? null,
            'subject' => $data['subject'],
            'message' => $data['message'],
            'status' => 'new',
            'notes' => '',
        ]);

        return ApiResponse::created(new LeadResource($lead->fresh()));
    }

    /** POST /leads/newsletter — existing subscriber → 200 with the existing row. */
    public function newsletter(Request $request): JsonResponse
    {
        $data = $request->validate([
            'email' => ['required', 'string', 'email', 'max:191'],
        ]);
        $email = Input::email($data['email']);

        $lead = Lead::query()->where('type', 'newsletter')->where('email', $email)->orderBy('id')->first();
        if ($lead) {
            if ($lead->status !== 'subscribed') {
                $lead->status = 'subscribed';
                $lead->save();
            }

            return ApiResponse::ok(new LeadResource($lead));
        }

        $lead = Lead::query()->create([
            'type' => 'newsletter',
            'name' => null,
            'email' => $email,
            'phone' => null,
            'order_number' => null,
            'category' => null,
            'subject' => null,
            'message' => null,
            'status' => 'subscribed',
            'notes' => '',
        ]);

        return ApiResponse::created(new LeadResource($lead->fresh()));
    }
}
