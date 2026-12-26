<?php

use App\Http\Controllers\Api\V1\Admin as A;
use App\Http\Controllers\Api\V1\Customer as C;
use App\Http\Controllers\Api\V1\Storefront as S;
use Illuminate\Support\Facades\Route;

/*
|--------------------------------------------------------------------------
| API v1 — prefix /api/v1 (bootstrap/app.php). See ENDPOINT_INDEX.md.
| `{id}` is constrained to digits in AppServiceProvider (Route::pattern).
|--------------------------------------------------------------------------
*/

// ───────── Public (no token required) ─────────
Route::get('products', [S\ProductController::class, 'index']);                       // ?search= ?concern=
Route::get('products/featured', [S\ProductController::class, 'featured']);            // ?limit=
Route::get('products/trending', [S\ProductController::class, 'trending']);            // ?limit=
Route::get('products/hero', [S\ProductController::class, 'hero']);
Route::get('products/slug/{slug}', [S\ProductController::class, 'showBySlug']);
Route::get('products/category/slug/{slug}', [S\ProductController::class, 'byCategorySlug']);
Route::get('products/category/{id}', [S\ProductController::class, 'byCategory']);
Route::get('products/{id}/reviews', [S\ReviewController::class, 'forProduct']);       // ?includeSample=
Route::get('products/{id}', [S\ProductController::class, 'show']);

Route::get('categories', [S\CategoryController::class, 'index']);
Route::get('categories/slug/{slug}', [S\CategoryController::class, 'showBySlug']);
Route::get('categories/{id}', [S\CategoryController::class, 'show']);
Route::get('concerns', [S\ConcernController::class, 'index']);
Route::get('rituals', [S\RitualController::class, 'index']);
Route::get('rituals/slug/{slug}', [S\RitualController::class, 'showBySlug']);

Route::get('content', [S\ContentController::class, 'index']);
Route::get('content/{key}', [S\ContentController::class, 'show']);
Route::get('announcements', [S\AnnouncementController::class, 'index']);
Route::get('hero/config', [S\HeroController::class, 'config']);
Route::get('faqs', [S\FaqController::class, 'index']);
Route::get('settings', [S\SettingsController::class, 'show']);
Route::get('shipping/methods', [S\ShippingController::class, 'index']);
Route::get('deals/config', [S\DealsController::class, 'config']);
Route::get('coupons', [S\CouponController::class, 'index']);
Route::get('reviews/testimonials', [S\ReviewController::class, 'testimonials']);      // ?limit= ?includeSample=

Route::post('coupons/validate', [S\CouponController::class, 'validateCode'])->middleware('throttle:coupon');
Route::post('leads/contact', [S\LeadController::class, 'contact'])->middleware('throttle:leads');
Route::post('leads/newsletter', [S\LeadController::class, 'newsletter'])->middleware('throttle:leads');

Route::post('auth/register', [C\AuthController::class, 'register'])->middleware('throttle:auth');
Route::post('auth/login', [C\AuthController::class, 'login'])->middleware('throttle:auth');

// ───────── Customer (customer token) ─────────
Route::middleware(['auth:customer', 'active'])->group(function () {
    Route::post('auth/logout', [C\AuthController::class, 'logout']);
    Route::get('auth/user', [C\AuthController::class, 'me']);
    Route::put('auth/user', [C\AuthController::class, 'update']);                     // MERGE
    Route::put('auth/password', [C\AuthController::class, 'password']);

    Route::get('cart', [C\CartController::class, 'index']);
    Route::post('cart', [C\CartController::class, 'store']);
    Route::patch('cart/{id}', [C\CartController::class, 'update']);
    Route::delete('cart/{id}', [C\CartController::class, 'destroy']);
    Route::delete('cart', [C\CartController::class, 'clear']);

    Route::get('wishlist', [C\WishlistController::class, 'index']);
    Route::post('wishlist', [C\WishlistController::class, 'store']);
    Route::delete('wishlist/{id}', [C\WishlistController::class, 'destroy']);

    Route::get('orders', [C\OrderController::class, 'index']);
    Route::post('orders', [C\OrderController::class, 'store'])->middleware('throttle:orders');
    Route::get('orders/number/{orderNumber}', [C\OrderController::class, 'showByNumber']);
    Route::get('orders/{id}', [C\OrderController::class, 'show']);
    Route::post('orders/{id}/cancel', [C\OrderController::class, 'cancel']);
    Route::post('payments/razorpay/order', [C\PaymentController::class, 'createOrder'])->middleware('throttle:orders');
    Route::post('payments/razorpay/verify', [C\PaymentController::class, 'verify'])->middleware('throttle:orders');

    Route::get('wallet/balance', [C\WalletController::class, 'balance']);
    Route::get('wallet/transactions', [C\WalletController::class, 'transactions']);

    Route::get('reviews/mine', [C\ReviewController::class, 'mine']);
    Route::post('products/{id}/reviews', [C\ReviewController::class, 'submit']);

    Route::get('returns', [C\ReturnController::class, 'index']);
    Route::post('returns', [C\ReturnController::class, 'store']);
    Route::get('returns/{id}', [C\ReturnController::class, 'show']);
});

// ───────── Admin ─────────
Route::prefix('admin')->group(function () {
    Route::post('auth/login', [A\AuthController::class, 'login'])->middleware('throttle:auth');

    Route::middleware(['auth:admin', 'active'])->group(function () {
        // Open to every active admin (Admin_Users_API_Guideline.md §8.2); writes carry `admin.can` (§8.3).
        Route::post('auth/logout', [A\AuthController::class, 'logout']);
        Route::get('auth/me', [A\AuthController::class, 'me']);
        Route::put('auth/password', [A\AuthController::class, 'password'])->middleware('throttle:auth');
        Route::get('dashboard/stats', [A\DashboardController::class, 'stats']);           // masked per role

        Route::get('products', [A\ProductController::class, 'index']);
        Route::post('products', [A\ProductController::class, 'store'])->middleware('admin.can:products');
        Route::get('products/{id}', [A\ProductController::class, 'show']);
        Route::put('products/{id}', [A\ProductController::class, 'update'])->middleware('admin.can:products,hero');
        Route::delete('products/{id}', [A\ProductController::class, 'destroy'])->middleware('admin.can:products');

        // reorder routes are declared before `{id}` and `{id}` only matches digits.
        Route::put('rituals/reorder', [A\RitualController::class, 'reorder'])->middleware('admin.can:rituals');
        Route::put('announcements/reorder', [A\AnnouncementController::class, 'reorder'])->middleware('admin.can:announcements');
        Route::put('faqs/reorder', [A\FaqController::class, 'reorder'])->middleware('admin.can:faqs');

        // GET list (open), POST, PUT {id}, DELETE {id} (module) — there is no single-record GET.
        foreach ([
            'categories' => [A\CategoryController::class, 'categories'],
            'concerns' => [A\ConcernController::class, 'concerns'],
            'rituals' => [A\RitualController::class, 'rituals'],
            'announcements' => [A\AnnouncementController::class, 'announcements'],
            'faqs' => [A\FaqController::class, 'faqs'],
            'coupons' => [A\CouponController::class, 'coupons'],
            'shipping-methods' => [A\ShippingMethodController::class, 'shipping'],
        ] as $resource => [$controller, $module]) {
            Route::get($resource, [$controller, 'index']);
            Route::middleware("admin.can:{$module}")->group(function () use ($resource, $controller) {
                Route::post($resource, [$controller, 'store']);
                Route::put("{$resource}/{id}", [$controller, 'update']);
                Route::delete("{$resource}/{id}", [$controller, 'destroy']);
            });
        }

        Route::get('content', [A\ContentController::class, 'index']);
        Route::patch('content/{key}', [A\ContentController::class, 'update'])->middleware('admin.can:content');      // MERGE
        Route::get('hero/config', [A\HeroController::class, 'show']);
        Route::put('hero/config', [A\HeroController::class, 'update'])->middleware('admin.can:hero');                 // REPLACE
        Route::put('hero/order', [A\HeroController::class, 'order'])->middleware('admin.can:hero');
        Route::get('deals/config', [A\DealsController::class, 'show']);
        Route::put('deals/config', [A\DealsController::class, 'update'])->middleware('admin.can:special_offers');     // REPLACE
        Route::get('settings', [A\SettingsController::class, 'index']);
        Route::patch('settings/{section}', [A\SettingsController::class, 'update']);      // MERGE — module checked per section

        Route::middleware('admin.can:orders,returns,customers')->group(function () {
            Route::get('orders', [A\OrderController::class, 'index']);                    // ?userId=
            Route::get('orders/{id}', [A\OrderController::class, 'show']);
        });
        Route::middleware('admin.can:orders')->group(function () {
            Route::patch('orders/{id}', [A\OrderController::class, 'update']);
            Route::post('orders/{id}/cancel', [A\OrderController::class, 'cancel']);
            Route::post('orders/{id}/refund/initiate', [A\OrderRefundController::class, 'initiate']);
            Route::post('orders/{id}/refund/complete', [A\OrderRefundController::class, 'complete']);
            Route::post('orders/{id}/refund/fail', [A\OrderRefundController::class, 'fail']);
        });

        Route::middleware('admin.can:returns')->group(function () {
            Route::get('returns', [A\ReturnController::class, 'index']);
            Route::post('returns', [A\ReturnController::class, 'store']);
            Route::get('returns/{id}', [A\ReturnController::class, 'show']);
            Route::patch('returns/{id}', [A\ReturnController::class, 'update']);
        });

        Route::get('payments', [A\PaymentController::class, 'index']);                    // ?orderId= — module checked in the controller
        Route::get('payments/{id}', [A\PaymentController::class, 'show'])->middleware('admin.can:payments,orders');
        Route::middleware('admin.can:payments')->group(function () {
            Route::post('payments/{id}/refund', [A\PaymentController::class, 'refund']);
            Route::get('refunds', [A\RefundController::class, 'index']);                  // ?orderId= ?status=
        });

        Route::middleware('admin.can:reviews')->group(function () {
            Route::get('reviews', [A\ReviewController::class, 'index']);
            Route::post('reviews', [A\ReviewController::class, 'store']);
            Route::patch('reviews/{id}', [A\ReviewController::class, 'update']);
            Route::delete('reviews/{id}', [A\ReviewController::class, 'destroy']);
        });

        Route::middleware('admin.can:customers')->group(function () {
            Route::get('users', [A\UserController::class, 'index']);
            Route::get('users/{id}', [A\UserController::class, 'show']);
            Route::patch('users/{id}', [A\UserController::class, 'update']);
        });

        Route::middleware('admin.can:leads')->group(function () {
            Route::get('leads', [A\LeadController::class, 'index']);
            Route::get('leads/{id}', [A\LeadController::class, 'show']);
            Route::patch('leads/{id}', [A\LeadController::class, 'update']);
            Route::delete('leads/{id}', [A\LeadController::class, 'destroy']);
        });

        Route::middleware('admin.can:shipping,orders')->group(function () {
            Route::post('shipping/shiprocket/order', [A\ShiprocketController::class, 'createOrder']);
            Route::get('shipping/shiprocket/track/{tracking}', [A\ShiprocketController::class, 'track']);
        });

        // Super Admin only — checked in the controller (§7.1).
        Route::get('admin-users', [A\AdminUserController::class, 'index']);
        Route::post('admin-users', [A\AdminUserController::class, 'store']);
        Route::patch('admin-users/{id}', [A\AdminUserController::class, 'update']);
        Route::put('admin-users/{id}/password', [A\AdminUserController::class, 'password']);
        Route::delete('admin-users/{id}', [A\AdminUserController::class, 'destroy']);
    });
});
