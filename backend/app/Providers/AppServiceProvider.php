<?php

namespace App\Providers;

use App\Services\StoreSettings;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        // One settings reader per request (tax, COD rules, currency symbol).
        $this->app->scoped(StoreSettings::class);
    }

    public function boot(): void
    {
        // Resources are placed inside the envelope's `data` — never double-wrapped.
        JsonResource::withoutWrapping();

        // `{id}` is always numeric, so /products/featured, /admin/rituals/reorder …
        // are never swallowed by the `{id}` routes (doc 02 §3).
        Route::pattern('id', '[0-9]+');

        // Rate limits (doc 02 §9). Read routes stay unthrottled.
        RateLimiter::for('auth', fn (Request $r) => Limit::perMinute(10)->by(Str::lower((string) $r->input('email')).'|'.$r->ip()));
        RateLimiter::for('leads', fn (Request $r) => Limit::perMinute(5)->by($r->ip()));
        RateLimiter::for('coupon', fn (Request $r) => Limit::perMinute(30)->by($r->ip()));
        RateLimiter::for('orders', fn (Request $r) => Limit::perMinute(10)->by($r->user()?->id ?: $r->ip()));
    }
}
