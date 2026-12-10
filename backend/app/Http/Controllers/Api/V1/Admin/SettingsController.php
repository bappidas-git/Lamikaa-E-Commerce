<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Api\V1\Storefront\SettingsController as PublicSettings;
use App\Http\Middleware\EnsureAdminCan;
use App\Services\SiteDocuments;
use App\Services\StoreSettings;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;

/**
 * The settings document (doc 05 §4). shipping.shiprocketPassword is never echoed.
 */
class SettingsController extends AdminController
{
    public function __construct(private readonly SiteDocuments $documents)
    {
    }

    public function index(): JsonResponse
    {
        $settings = $this->documents->get(SiteDocuments::SETTINGS) ?? new \stdClass;

        return ApiResponse::ok($this->mask($settings));
    }

    /** PATCH /admin/settings/{section} — shallow-merge the body into the section. */
    public function update(Request $request, string $section, StoreSettings $storeSettings): JsonResponse
    {
        if (! in_array($section, SiteDocuments::SETTINGS_SECTIONS, true)) {
            abort(404);
        }

        // Admin_Users_API_Guideline.md §8.6 — the Shipping screen saves the `shipping` section.
        $modules = $section === 'shipping' ? ['settings', 'shipping'] : ['settings'];
        if (! $request->user()->hasAnyModule($modules)) {
            throw new BusinessRuleException(EnsureAdminCan::MESSAGE, 403);
        }

        $body = SiteDocuments::decodeObject($request->getContent());
        if ($body === null) {
            throw new BusinessRuleException('The settings section must be a JSON object.');
        }

        $stored = DB::transaction(function () use ($section, $body) {
            $settings = $this->documents->get(SiteDocuments::SETTINGS) ?? new \stdClass;
            $stored = isset($settings->{$section}) && is_object($settings->{$section}) ? $settings->{$section} : new \stdClass;

            foreach (get_object_vars($body) as $name => $value) {
                // A missing (or blank) shiprocketPassword keeps the stored one.
                if ($section === 'shipping' && $name === 'shiprocketPassword' && ($value === null || $value === '')) {
                    continue;
                }
                $stored->{$name} = $value;
            }
            $settings->{$section} = $stored;

            $this->documents->put(SiteDocuments::SETTINGS, $settings);

            return $stored;
        });

        Cache::forget(PublicSettings::CACHE_KEY);
        $storeSettings->refresh();

        $out = clone $stored;
        if ($section === 'shipping' && property_exists($out, 'shiprocketPassword')) {
            $out->shiprocketPassword = '';
        }

        return ApiResponse::ok($out);
    }

    private function mask(object $settings): object
    {
        if (isset($settings->shipping) && is_object($settings->shipping)) {
            $settings->shipping->shiprocketPassword = '';
        }

        return $settings;
    }
}
