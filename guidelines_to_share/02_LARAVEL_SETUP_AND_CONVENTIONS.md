# 02 — Laravel Setup and Conventions

The code in this document is a **reference implementation**. You may structure the project
differently as long as the HTTP behaviour in docs 04–06 is identical.

## 1. Versions

| Component | Use |
|---|---|
| PHP | 8.3 or newer |
| Laravel | Current stable major (13.x at the time of writing; 12.x also works) |
| Auth | `laravel/sanctum` 4.x — **API token (Bearer) mode only**, no cookie/SPA mode |
| MySQL | 8.0+ (or MariaDB 10.6+) — JSON columns are used heavily |
| Charset | `utf8mb4` / `utf8mb4_unicode_ci` (the copy contains `₹`, `—`, `→`, `·`) |
| Queue | `database` driver is enough (emails). Redis optional. |
| Cache | `file` or `database` is enough. Redis optional. |

```bash
composer create-project laravel/laravel lamikaa-api
cd lamikaa-api
php artisan install:api          # installs Sanctum, creates routes/api.php + the tokens migration
```

No Blade, no Vite, no Livewire, no sessions. Delete `routes/web.php` content except an optional
health page.

## 2. Suggested folder layout

```
app/
  Http/
    Controllers/Api/V1/
      Storefront/   ProductController, CategoryController, ConcernController, RitualController,
                    ContentController, AnnouncementController, HeroController, FaqController,
                    SettingsController, ShippingController, DealsController, CouponController,
                    LeadController, ReviewController
      Customer/     AuthController, CartController, WishlistController, OrderController,
                    WalletController, ReturnController, ReviewController
      Admin/        AuthController, DashboardController, ProductController, CategoryController,
                    ConcernController, RitualController, AnnouncementController, FaqController,
                    ContentController, HeroController, DealsController, SettingsController,
                    OrderController, OrderRefundController, ReturnController, PaymentController,
                    RefundController, CouponController, ShippingMethodController,
                    ReviewController, UserController, LeadController, ShiprocketController
    Middleware/     ForceJson, EnsureAccountIsActive
    Resources/      ProductResource, PublicProductResource, CategoryResource, OrderResource, …
    Requests/       one FormRequest per write endpoint
  Models/           User, Admin, Product, Category, Concern, Ritual, Faq, Announcement,
                    SiteDocument, ShippingMethod, Coupon, Order, Payment, Refund,
                    WalletTransaction, OrderReturn, Review, WishlistItem, CartItem, Lead
  Services/         OrderPlacementService, OrderCancellationService, RefundService,
                    ReturnService, WalletService, CouponService, StockService,
                    ReviewRatingService, PricingService
  Support/          ApiResponse (envelope helper), Timeline (statusHistory helper)
database/
  migrations/ seeders/ (+ a DbJsonImporter — doc 07)
routes/api.php
```

> **PHP gotcha:** `Return` is a reserved word, so the returns model cannot be called `Return`.
> Use `OrderReturn` with `protected $table = 'returns';`.

Put every multi-step money operation in a **Service class wrapped in `DB::transaction()`**.
Controllers stay thin: validate → call service → return resource.

## 3. Routing: prefix `/api/v1`

`bootstrap/app.php`:

```php
return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        api: __DIR__.'/../routes/api.php',
        apiPrefix: 'api/v1',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware) {
        // Golden rule 8 — keep "" as "" (see §6)
        $middleware->remove(\Illuminate\Foundation\Http\Middleware\ConvertEmptyStringsToNull::class);
        $middleware->api(prepend: [\App\Http\Middleware\ForceJson::class]);
        $middleware->alias(['active' => \App\Http\Middleware\EnsureAccountIsActive::class]);
    })
    ->withExceptions(function (Exceptions $exceptions) {
        // see §5
    })
    ->create();
```

`ForceJson` simply sets `Accept: application/json` on the request so Laravel never answers with
an HTML error page or a redirect to a login route.

### Route order matters

Several paths share a prefix with an `{id}` route. Constrain ids to numbers or the wrong
controller will answer:

```php
Route::pattern('id', '[0-9]+');        // in AppServiceProvider::boot(), or ->whereNumber('id')
```

Without this, `GET /products/featured` is caught by `GET /products/{id}`, and — worse —
`PUT /admin/rituals/reorder` is caught by `PUT /admin/rituals/{id}`.

### `routes/api.php` skeleton

```php
// ───────── Public (no token required) ─────────
Route::get('products',                         [S\ProductController::class, 'index']);      // ?search= ?concern=
Route::get('products/featured',                [S\ProductController::class, 'featured']);   // ?limit=
Route::get('products/trending',                [S\ProductController::class, 'trending']);   // ?limit=
Route::get('products/hero',                    [S\ProductController::class, 'hero']);
Route::get('products/slug/{slug}',             [S\ProductController::class, 'showBySlug']);
Route::get('products/category/slug/{slug}',    [S\ProductController::class, 'byCategorySlug']);
Route::get('products/category/{id}',           [S\ProductController::class, 'byCategory']);
Route::get('products/{id}/reviews',            [S\ReviewController::class, 'forProduct']);  // ?includeSample=
Route::get('products/{id}',                    [S\ProductController::class, 'show']);

Route::get('categories',                       [S\CategoryController::class, 'index']);
Route::get('categories/slug/{slug}',           [S\CategoryController::class, 'showBySlug']);
Route::get('categories/{id}',                  [S\CategoryController::class, 'show']);
Route::get('concerns',                         [S\ConcernController::class, 'index']);
Route::get('rituals',                          [S\RitualController::class, 'index']);
Route::get('rituals/slug/{slug}',              [S\RitualController::class, 'showBySlug']);

Route::get('content',                          [S\ContentController::class, 'index']);
Route::get('content/{key}',                    [S\ContentController::class, 'show']);
Route::get('announcements',                    [S\AnnouncementController::class, 'index']);
Route::get('hero/config',                      [S\HeroController::class, 'config']);
Route::get('faqs',                             [S\FaqController::class, 'index']);
Route::get('settings',                         [S\SettingsController::class, 'show']);
Route::get('shipping/methods',                 [S\ShippingController::class, 'index']);
Route::get('deals/config',                     [S\DealsController::class, 'config']);
Route::get('coupons',                          [S\CouponController::class, 'index']);
Route::get('reviews/testimonials',             [S\ReviewController::class, 'testimonials']); // ?limit= ?includeSample=

Route::post('coupons/validate',                [S\CouponController::class, 'validateCode'])->middleware('throttle:coupon');
Route::post('leads/contact',                   [S\LeadController::class, 'contact'])->middleware('throttle:leads');
Route::post('leads/newsletter',                [S\LeadController::class, 'newsletter'])->middleware('throttle:leads');

Route::post('auth/register',                   [C\AuthController::class, 'register'])->middleware('throttle:auth');
Route::post('auth/login',                      [C\AuthController::class, 'login'])->middleware('throttle:auth');

// ───────── Customer (customer token) ─────────
Route::middleware(['auth:customer', 'active'])->group(function () {
    Route::post('auth/logout',                 [C\AuthController::class, 'logout']);
    Route::get('auth/user',                    [C\AuthController::class, 'me']);
    Route::put('auth/user',                    [C\AuthController::class, 'update']);      // MERGE
    Route::put('auth/password',                [C\AuthController::class, 'password']);

    Route::get('cart',                         [C\CartController::class, 'index']);
    Route::post('cart',                        [C\CartController::class, 'store']);
    Route::patch('cart/{id}',                  [C\CartController::class, 'update']);
    Route::delete('cart/{id}',                 [C\CartController::class, 'destroy']);
    Route::delete('cart',                      [C\CartController::class, 'clear']);

    Route::get('wishlist',                     [C\WishlistController::class, 'index']);
    Route::post('wishlist',                    [C\WishlistController::class, 'store']);
    Route::delete('wishlist/{id}',             [C\WishlistController::class, 'destroy']);

    Route::get('orders',                       [C\OrderController::class, 'index']);
    Route::post('orders',                      [C\OrderController::class, 'store'])->middleware('throttle:orders');
    Route::get('orders/number/{orderNumber}',  [C\OrderController::class, 'showByNumber']);
    Route::get('orders/{id}',                  [C\OrderController::class, 'show']);
    Route::post('orders/{id}/cancel',          [C\OrderController::class, 'cancel']);

    Route::get('wallet/balance',               [C\WalletController::class, 'balance']);
    Route::get('wallet/transactions',          [C\WalletController::class, 'transactions']);

    Route::get('reviews/mine',                 [C\ReviewController::class, 'mine']);
    Route::post('products/{id}/reviews',       [C\ReviewController::class, 'submit']);

    Route::get('returns',                      [C\ReturnController::class, 'index']);
    Route::post('returns',                     [C\ReturnController::class, 'store']);
    Route::get('returns/{id}',                 [C\ReturnController::class, 'show']);
});

// ───────── Admin ─────────
Route::prefix('admin')->group(function () {
    Route::post('auth/login',                  [A\AuthController::class, 'login'])->middleware('throttle:auth');

    Route::middleware(['auth:admin', 'active'])->group(function () {
        Route::post('auth/logout',             [A\AuthController::class, 'logout']);
        Route::get('dashboard/stats',          [A\DashboardController::class, 'stats']);

        Route::get('products',                 [A\ProductController::class, 'index']);
        Route::post('products',                [A\ProductController::class, 'store']);
        Route::get('products/{id}',            [A\ProductController::class, 'show']);
        Route::put('products/{id}',            [A\ProductController::class, 'update']);
        Route::delete('products/{id}',         [A\ProductController::class, 'destroy']);

        // Same four routes (GET list, POST, PUT {id}, DELETE {id} — there is no GET {id}) for:
        //   categories, concerns, rituals, announcements, faqs, coupons, shipping-methods
        Route::put('rituals/reorder',          [A\RitualController::class, 'reorder']);
        Route::put('announcements/reorder',    [A\AnnouncementController::class, 'reorder']);
        Route::put('faqs/reorder',             [A\FaqController::class, 'reorder']);

        Route::get('content',                  [A\ContentController::class, 'index']);
        Route::patch('content/{key}',          [A\ContentController::class, 'update']);    // MERGE
        Route::get('hero/config',              [A\HeroController::class, 'show']);
        Route::put('hero/config',              [A\HeroController::class, 'update']);       // REPLACE
        Route::put('hero/order',               [A\HeroController::class, 'order']);
        Route::get('deals/config',             [A\DealsController::class, 'show']);
        Route::put('deals/config',             [A\DealsController::class, 'update']);      // REPLACE
        Route::get('settings',                 [A\SettingsController::class, 'index']);
        Route::patch('settings/{section}',     [A\SettingsController::class, 'update']);   // MERGE

        Route::get('orders',                   [A\OrderController::class, 'index']);       // ?userId=
        Route::get('orders/{id}',              [A\OrderController::class, 'show']);
        Route::patch('orders/{id}',            [A\OrderController::class, 'update']);
        Route::post('orders/{id}/cancel',      [A\OrderController::class, 'cancel']);
        Route::post('orders/{id}/refund/initiate', [A\OrderRefundController::class, 'initiate']);
        Route::post('orders/{id}/refund/complete', [A\OrderRefundController::class, 'complete']);
        Route::post('orders/{id}/refund/fail',     [A\OrderRefundController::class, 'fail']);

        Route::get('returns',                  [A\ReturnController::class, 'index']);
        Route::post('returns',                 [A\ReturnController::class, 'store']);
        Route::get('returns/{id}',             [A\ReturnController::class, 'show']);
        Route::patch('returns/{id}',           [A\ReturnController::class, 'update']);

        Route::get('payments',                 [A\PaymentController::class, 'index']);     // ?orderId=
        Route::get('payments/{id}',            [A\PaymentController::class, 'show']);
        Route::post('payments/{id}/refund',    [A\PaymentController::class, 'refund']);
        Route::get('refunds',                  [A\RefundController::class, 'index']);      // ?orderId= ?status=

        Route::get('reviews',                  [A\ReviewController::class, 'index']);
        Route::post('reviews',                 [A\ReviewController::class, 'store']);
        Route::patch('reviews/{id}',           [A\ReviewController::class, 'update']);
        Route::delete('reviews/{id}',          [A\ReviewController::class, 'destroy']);

        Route::get('users',                    [A\UserController::class, 'index']);
        Route::get('users/{id}',               [A\UserController::class, 'show']);
        Route::patch('users/{id}',             [A\UserController::class, 'update']);

        Route::get('leads',                    [A\LeadController::class, 'index']);
        Route::get('leads/{id}',               [A\LeadController::class, 'show']);
        Route::patch('leads/{id}',             [A\LeadController::class, 'update']);
        Route::delete('leads/{id}',            [A\LeadController::class, 'destroy']);

        Route::post('shipping/shiprocket/order',            [A\ShiprocketController::class, 'createOrder']);
        Route::get('shipping/shiprocket/track/{tracking}',  [A\ShiprocketController::class, 'track']);
    });
});
```

The full list with one line per route is in [ENDPOINT_INDEX.md](ENDPOINT_INDEX.md).

## 4. Authentication — two kinds of people, two guards

Customers and admins are **different tables** (`users`, `admins`) and must never be able to use
each other's token.

`config/auth.php`:

```php
'guards' => [
    'customer' => ['driver' => 'sanctum', 'provider' => 'users'],
    'admin'    => ['driver' => 'sanctum', 'provider' => 'admins'],
],
'providers' => [
    'users'  => ['driver' => 'eloquent', 'model' => App\Models\User::class],
    'admins' => ['driver' => 'eloquent', 'model' => App\Models\Admin::class],
],
```

Both models `use Laravel\Sanctum\HasApiTokens;`. Because each guard names its provider, Sanctum
only accepts a token whose owner is that model: an admin token on a customer route (or the
reverse) resolves to "unauthenticated" → `401`.

`config/sanctum.php`: set `'stateful' => []` and `'guard' => []` — cookie/session auth is not
used.

### Token lifetime

| Token | Lifetime |
|---|---|
| Customer, `remember: false` | 24 hours (the browser keeps it in `sessionStorage`, which dies with the tab anyway) |
| Customer, `remember: true` | 30 days |
| Admin | 12 hours |

```php
$expires = $request->boolean('remember') ? now()->addDays(30) : now()->addDay();
$token   = $user->createToken('storefront', ['customer'], $expires)->plainTextToken;
```

### Login rules (both customer and admin)

1. Lower-case and trim the email before lookup. Emails are stored lower-case. (`Asha@x.com`
   and `asha@x.com` are one account — the mock backend had a duplicate-account bug from this.)
2. Unknown email **or** wrong password → `401`, message `"Invalid email or password"`.
   Do not reveal which one was wrong.
3. Correct password but `is_active = false` → `403`, message
   `"This account has been deactivated. Please contact support if you think this is a mistake."`
4. Success → `200` with `{ user, token }` (customer) or `{ admin, token }` (admin).
5. Never return the `password` column — add it to `$hidden`.

### Logout

Delete the **current** token only: `$request->user()->currentAccessToken()->delete();`
Return `{ "success": true, "data": true }`. A request made afterwards with that token must get
`401` (the acceptance suite checks this).

### `EnsureAccountIsActive` middleware (`active`)

After `auth:*`, if `$request->user()->is_active` is false: delete the user's tokens and return
`401`. This is what logs a customer out immediately when an admin deactivates them.

Also delete all of a user's tokens inside `PATCH /admin/users/{id}` when `isActive` becomes
`false`.

### Optional auth on a public route

`POST /coupons/validate` is public, but when a customer token is present the per-user limit must
be enforced. Resolve the user without forcing auth:

```php
$user = auth('customer')->user();   // null for a guest, never throws
```

Use the token's user. Ignore the `userId` the client sends in the body.

### Passwords

- `Hash::make()` (bcrypt/argon). The mock data stores plain text — never import those.
- Minimum length **6** (that is what the signup form enforces; a stricter server rule would
  reject passwords the form accepted). No complexity rule.

## 5. One envelope for everything

`app/Support/ApiResponse.php`:

```php
final class ApiResponse
{
    public static function ok(mixed $data = true, int $status = 200, ?array $meta = null, ?string $message = null)
    {
        return response()->json(array_filter([
            'success' => true,
            'data'    => $data,
            'message' => $message,
            'meta'    => $meta,
        ], fn ($v) => $v !== null), $status);
    }

    public static function fail(string $message, int $status, ?array $errors = null)
    {
        return response()->json(array_filter([
            'success' => false,
            'message' => $message,
            'errors'  => $errors,
        ], fn ($v) => $v !== null), $status);
    }
}
```

> Careful with `array_filter` and falsy payloads: `data` may legitimately be `[]`, `0`, `false`
> or `null`. The filter above only drops `null`. When `data` itself must be `null`
> (e.g. `GET /content/unknown-key`), build the array by hand so the key is still present.

Call `JsonResource::withoutWrapping();` in `AppServiceProvider::boot()` so resources are not
double-wrapped (`{"data":{"data":…}}` breaks every screen).

### Exceptions → envelope (`bootstrap/app.php`)

```php
->withExceptions(function (Exceptions $exceptions) {
    $exceptions->shouldRenderJsonWhen(fn () => true);

    $exceptions->render(function (ValidationException $e) {
        return ApiResponse::fail($e->validator->errors()->first(), 422, $e->errors());
    });
    $exceptions->render(function (AuthenticationException $e) {
        return ApiResponse::fail('Unauthenticated.', 401);
    });
    $exceptions->render(function (AuthorizationException $e) {
        return ApiResponse::fail('You are not allowed to do this.', 403);
    });
    $exceptions->render(function (ModelNotFoundException|NotFoundHttpException $e) {
        return ApiResponse::fail('Not found.', 404);
    });
    $exceptions->render(function (ThrottleRequestsException $e) {
        return ApiResponse::fail('Too many attempts. Please wait a minute and try again.', 429);
    });
    $exceptions->render(function (\App\Exceptions\BusinessRuleException $e) {
        return ApiResponse::fail($e->getMessage(), $e->status);   // 409 / 422
    });
})
```

`message` for a validation error is the **first** error sentence — that is what the frontend
prints. Create one `BusinessRuleException(string $message, int $status = 422)` and throw it from
services for every "expected" refusal in golden rule 14.

With `APP_DEBUG=false`, a 500 must return `{ "success": false, "message": "Server error" }` and
nothing else — no stack trace, no SQL.

## 6. Request handling conventions

### Reading camelCase input

```php
$data = $request->validate([
    'name'           => ['required', 'string', 'max:255'],
    'minOrderAmount' => ['nullable', 'numeric', 'min:0'],
    'isActive'       => ['sometimes', 'boolean'],
]);
$coupon->fill([
    'name'             => $data['name'],
    'min_order_amount' => $data['minOrderAmount'] ?? 0,
    'is_active'        => $data['isActive'] ?? true,
]);
```

A small helper that maps `camelCase → snake_case` for a whitelist of keys saves a lot of typing.
Do **not** blindly `Str::snake()` every incoming key into `fill()` — whitelist per model.

### Empty strings and nullable numbers (golden rule 8)

With `ConvertEmptyStringsToNull` removed, normalise the few nullable non-text fields yourself:

```php
protected function prepareForValidation(): void
{
    foreach (['freeAbove', 'maxDiscount', 'usageLimit', 'perUserLimit', 'expiresAt', 'price'] as $key) {
        if ($this->has($key) && $this->input($key) === '') {
            $this->merge([$key => null]);
        }
    }
}
```

`0` in `usageLimit`, `perUserLimit` and `maxDiscount` also means "no limit" — the admin form
converts blank to `null`, but the seed data has `perUserLimit: 0`. Treat `null` and `0` alike.

### Validation should mirror the forms, not exceed them

The forms already validate. Server validation exists to protect the database, not to add new
rules the UI does not know about. In particular do **not** require: `phone` on register,
`sku` on products, `description` anywhere, `image` on categories/rituals, a valid email format
in settings (golden rule 9), or a future date on `expiresAt`.

## 7. Response conventions — Resources

One Resource per model, camelCase keys, explicit casts:

```php
class CouponResource extends JsonResource
{
    public function toArray($request): array
    {
        return [
            'id'             => $this->id,
            'code'           => $this->code,
            'description'    => $this->description ?? '',
            'type'           => $this->type,
            'value'          => (float) $this->value,
            'minOrderAmount' => (float) $this->min_order_amount,
            'maxDiscount'    => $this->max_discount === null ? null : (float) $this->max_discount,
            'usageLimit'     => $this->usage_limit,
            'usedCount'      => (int) $this->used_count,
            'perUserLimit'   => $this->per_user_limit,
            'isActive'       => (bool) $this->is_active,
            'expiresAt'      => $this->expires_at?->toISOString(),
            'createdAt'      => $this->created_at?->toISOString(),
            'updatedAt'      => $this->updated_at?->toISOString(),
        ];
    }
}
```

Model casts do most of the work:

```php
protected $casts = [
    'price' => 'float', 'compare_price' => 'float', 'stock' => 'integer',
    'is_active' => 'boolean', 'featured' => 'boolean', 'price_tba' => 'boolean',
    'media' => 'array', 'images' => 'array', 'variants' => 'array', 'category_ids' => 'array',
    'hero_order' => 'integer', 'expires_at' => 'datetime',
];
```

> A `float` cast makes `json_encode` print `390.0` for whole amounts. That is fine — JavaScript
> parses `390.0` and `390` to the same number. What is **not** fine is the quoted string
> `"390.00"` you get from an un-cast `DECIMAL` column. Leave PHP's `serialize_precision` at its
> default `-1`, otherwise `0.1` prints as `0.1000000000000000055…`.

JSON columns: write PHP arrays, never pre-encoded strings (double encoding returns a string to
the browser and the gallery/variants disappear). Encode with
`JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES` (Laravel's `array` cast is fine).

Empty arrays must serialise as `[]`. An empty **associative** PHP array also prints `[]`, which
is wrong for objects such as `gatewayResponse: {}` — return `new \stdClass` (or cast `(object)`)
for empty objects.

## 8. CORS

The browser calls `core.lamikanaturals.com` from `lamikanaturals.com` — a cross-origin request
with an `Authorization` header, so **every** call is preceded by an `OPTIONS` preflight.

`php artisan config:publish cors`, then `config/cors.php`:

```php
'paths'                    => ['api/*'],
'allowed_methods'          => ['*'],
'allowed_origins'          => array_filter(explode(',', env('CORS_ALLOWED_ORIGINS', ''))),
'allowed_origins_patterns' => [],
'allowed_headers'          => ['*'],
'exposed_headers'          => [],
'max_age'                  => 86400,
'supports_credentials'     => false,      // tokens, not cookies
```

`.env` (production):

```
CORS_ALLOWED_ORIGINS=https://lamikanaturals.com,https://www.lamikanaturals.com
```

Add `http://localhost:3000` on **staging only**, so the frontend developer can run the React dev
server against staging. Never use `*` in production.

Error responses (401, 404, 422, 500) must carry the CORS headers too, otherwise the browser
hides the body and the UI shows "Cannot reach the server". Laravel's `HandleCors` middleware
does this as long as the exception is rendered by Laravel — which is another reason PHP fatals
and web-server-level 500s must not happen.

## 9. Rate limiting

> **Do not leave Laravel's default `throttle:api` (60 requests/minute) on the whole API.**
> One home-page load makes ~12 requests; a cart sync deletes and re-creates every line; the
> admin dashboard loads three full lists. Many Indian mobile users share one public IP (carrier
> NAT). A 60/min limit produces random `429`s for real customers.

`AppServiceProvider::boot()`:

```php
RateLimiter::for('auth',   fn (Request $r) => Limit::perMinute(10)->by(Str::lower($r->input('email')).'|'.$r->ip()));
RateLimiter::for('leads',  fn (Request $r) => Limit::perMinute(5)->by($r->ip()));
RateLimiter::for('coupon', fn (Request $r) => Limit::perMinute(30)->by($r->ip()));
RateLimiter::for('orders', fn (Request $r) => Limit::perMinute(10)->by($r->user()?->id ?: $r->ip()));
```

Leave read routes unthrottled, or set a very high ceiling (≥ 600/min per IP).

## 10. Performance expectations

- The frontend's timeout is **30 s**, but aim for < 300 ms on catalogue reads. The home page
  calls `GET /products` from several components at once.
- No N+1 queries. Products are self-contained rows (JSON columns), so `Product::all()` is one
  query.
- Optional: cache the public catalogue/content reads for 30–60 s and **flush on every admin
  write** to the same model. The admin expects a change to appear on the storefront on the next
  page load.
- Index every foreign key and every column used in a filter (doc 03 lists them).

## 11. Security checklist

- [ ] `APP_DEBUG=false`, `APP_ENV=production`
- [ ] Passwords hashed; `password` in `$hidden` on `User` and `Admin`
- [ ] Customer routes always scope by the token's user — never by a `userId` from the request
      (`GET /orders`, `GET /returns`, `GET /cart`, `GET /wishlist`, `GET /wallet/*`,
      `GET /reviews/mine`). The frontend still sends `?userId=`; ignore it.
- [ ] `GET /orders/{id}`, `GET /orders/number/{n}`, `GET /returns/{id}`: `404` if the record
      belongs to someone else
- [ ] `cart/{id}`, `wishlist/{id}` deletes: only the owner's rows
- [ ] Public `GET /settings` never returns `shipping.shiprocketPassword` or any secret
- [ ] Public product routes never return `costPrice`
- [ ] Public `GET /coupons` returns only active, unexpired coupons
- [ ] Admin routes reject customer tokens (guard provider check)
- [ ] Mass-assignment: explicit `$fillable`, never `$guarded = []` with raw request input
- [ ] Text is stored raw and returned raw — the React app escapes on render. Do **not**
      `htmlspecialchars()` or strip tags on input (it would corrupt `&`, `<`, quotes in copy).
- [ ] SQL only through Eloquent / bindings
- [ ] Review images: if you decode base64 to files, accept only `image/jpeg|png|webp|gif|avif`,
      re-check the decoded MIME, cap at 2 MB each, random file names
