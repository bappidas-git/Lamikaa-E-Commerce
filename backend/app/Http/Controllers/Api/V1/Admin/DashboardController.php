<?php

namespace App\Http\Controllers\Api\V1\Admin;

use App\Models\Admin;
use App\Models\Announcement;
use App\Models\Coupon;
use App\Models\Order;
use App\Models\OrderReturn;
use App\Models\Product;
use App\Models\Ritual;
use App\Models\User;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DashboardController extends AdminController
{
    /**
     * GET /admin/dashboard/stats — twelve numbers (doc 05 §1). A figure the admin's role
     * may not see is 0 and its query is skipped (Admin_Users_API_Guideline.md §8.4).
     */
    public function stats(Request $request): JsonResponse
    {
        /** @var Admin $admin */
        $admin = $request->user();
        $orders = $admin->hasModule('orders');

        $products = Product::query()->get(['id', 'stock', 'low_stock_threshold', 'hero_order', 'price', 'price_tba', 'variants']);

        $priceOnLaunch = $products->filter(function (Product $p) {
            if ($p->price_tba) {
                return true;
            }
            if ($p->price !== null) {
                return false;
            }
            foreach ($p->variants ?? [] as $v) {
                if (is_array($v) && isset($v['price']) && $v['price'] !== null && $v['price'] !== '') {
                    return false;
                }
            }

            return true;
        })->count();

        $liveAnnouncements = Announcement::query()->live()->get(['text'])
            ->filter(fn (Announcement $a) => trim((string) $a->text) !== '' && ! preg_match('/\{\{[A-Z0-9_]+\}\}/', (string) $a->text))
            ->count();

        return ApiResponse::ok([
            'totalProducts' => $products->count(),
            'totalOrders' => $orders ? Order::query()->count() : 0,
            'totalRevenue' => $admin->hasModule('payments') ? (float) Order::query()->sum('total') : 0,
            'totalUsers' => $admin->hasModule('customers') ? User::query()->count() : 0,
            'pendingOrders' => $orders ? Order::query()
                ->where(fn ($q) => $q->where('fulfillment_status', 'unfulfilled')->orWhere('payment_status', 'pending'))
                ->count() : 0,
            'pendingReturns' => $admin->hasModule('returns') ? OrderReturn::query()
                ->whereNotIn('status', ['rejected', 'refunded'])
                ->whereNotIn('refund_status', ['processed', 'completed'])
                ->count() : 0,
            'lowStockProducts' => $products->filter(fn (Product $p) => (int) $p->stock <= ((int) $p->low_stock_threshold ?: 10))->count(),
            'activeCoupons' => $admin->hasModule('coupons') ? Coupon::query()->where('is_active', true)->count() : 0,
            'heroProducts' => $products->whereNotNull('hero_order')->count(),
            'activeRituals' => Ritual::query()->where('is_active', true)->count(),
            'liveAnnouncements' => $liveAnnouncements,
            'priceOnLaunchProducts' => $priceOnLaunch,
        ]);
    }
}
