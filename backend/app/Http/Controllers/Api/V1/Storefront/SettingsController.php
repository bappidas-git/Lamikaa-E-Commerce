<?php

namespace App\Http\Controllers\Api\V1\Storefront;

use App\Http\Controllers\Controller;
use App\Services\SiteDocuments;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class SettingsController extends Controller
{
    public const CACHE_KEY = 'public-settings';

    /** GET /settings — store, payment, seo, social. Never notifications or shipping. */
    public function show(SiteDocuments $documents): JsonResponse
    {
        $json = Cache::remember(self::CACHE_KEY, 60, function () use ($documents) {
            $settings = $documents->get(SiteDocuments::SETTINGS) ?? new \stdClass;
            $out = new \stdClass;

            foreach (['store', 'payment', 'seo', 'social'] as $section) {
                $value = $settings->{$section} ?? null;
                $out->{$section} = is_object($value) ? clone $value : new \stdClass;
            }

            // Never expose a gateway secret; public keys may stay.
            foreach (get_object_vars($out->payment) as $key => $value) {
                if (stripos($key, 'secret') !== false) {
                    unset($out->payment->{$key});
                }
            }

            if (property_exists($out->store, 'taxRate')) {
                $out->store->taxRate = is_numeric($out->store->taxRate) ? $out->store->taxRate + 0 : 0;
            }
            if (property_exists($out->store, 'taxIncluded')) {
                $out->store->taxIncluded = (bool) $out->store->taxIncluded;
            }
            if (property_exists($out->payment, 'codEnabled')) {
                $out->payment->codEnabled = (bool) $out->payment->codEnabled;
            }

            return json_encode($out, ApiResponse::JSON_FLAGS);
        });

        return ApiResponse::ok(json_decode($json));
    }
}
