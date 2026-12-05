<?php

namespace App\Http\Controllers\Api\V1\Customer;

use App\Http\Controllers\Controller;
use App\Http\Resources\WalletTransactionResource;
use App\Models\WalletTransaction;
use App\Services\WalletService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WalletController extends Controller
{
    /** GET /wallet/balance */
    public function balance(Request $request, WalletService $wallet): JsonResponse
    {
        return ApiResponse::ok(['balance' => $wallet->balance($request->user()->id)]);
    }

    /** GET /wallet/transactions — newest first. */
    public function transactions(Request $request): JsonResponse
    {
        return ApiResponse::ok(WalletTransactionResource::collection(
            WalletTransaction::query()->where('user_id', $request->user()->id)
                ->orderByDesc('created_at')->orderByDesc('id')->get()
        ));
    }
}
