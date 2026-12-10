# Admin Users — API Guideline for the Backend

**Module:** Settings → Admin Users (multi-user admin panel with roles)
**For:** the Laravel API in `backend/` (`/api/v1`)
**Status of the frontend:** built, tested, and waiting for these endpoints
**Date:** 9 December 2026

---

## 0. Read this first

Until now the admin panel had one account and one role (`super_admin`). The frontend now lets a
**Super Admin** create more admin users, give each one a **role**, and take access away again.
A role decides which screens a person can open.

The React side is finished and works end to end on localhost (json-server). On the live API it
needs the work in this document:

| # | Work | Section |
|---|---|---|
| 1 | One migration: add `phone` to `admins` | §3 |
| 2 | A fixed role → modules table in config | §4 |
| 3 | Three more fields on the admin JSON (`phone`, `lastLoginAt`, `updatedAt`) | §5 |
| 4 | **7 new endpoints** (2 for the signed-in admin, 5 to manage admin users) | §6 |
| 5 | Business rules: unique email, self-protection, last Super Admin, token revocation | §7 |
| 6 | **Role enforcement on the existing admin routes** (403 when the role does not cover the route) | §8 |
| 7 | Small changes to the dashboard stats, `PUT /admin/products/{id}`, the seeder and `admin:create` | §8.4, §8.5, §10 |

Everything follows the conventions already in `backend/`: the `ApiResponse` envelope, camelCase
JSON, `BusinessRuleException` for refusals a person will read, `Input::email()` for folding
e-mails, `auth:admin` + `active` middleware, `{id}` constrained to digits.

This document replaces the row in `backend_dev_guideline/10_OPEN_DECISIONS_AND_KNOWN_GAPS.md` §3
that lists admin user management, roles and permissions as a feature with no screen, and it adds
three fields to the admin object described in `05_API_ADMIN.md` §1.

**Golden rules that matter most here**

1. Every message in this document is shown to a person **word for word**. Use the exact sentences.
2. `401` means only "this token is not valid" — the frontend signs the admin out on any 401.
   A wrong *current password* is `422`. A role that is not allowed is `403`. Never 401 for those.
3. `password` is never returned by any endpoint, in any shape.
4. The API is the security boundary. The frontend hides screens a role cannot use, but only the
   API can stop a request. §8 is not optional.

---

## 1. What the frontend does (so you can picture the calls)

### 1.1 Settings → "Admin Users" tab (Super Admin only)

The sixth tab on the Settings page, after *Social Links*. Other roles are not shown the tab.

| UI element | What it does | API call |
|---|---|---|
| Opening the tab | Loads the list: name, e-mail, phone, role, Active / Inactive, last sign-in, date added. Search, role filter and status filter are done in the browser. | `GET /admin/admin-users` |
| **Add Admin User** | Dialog: First Name\*, Last Name, Email\*, Phone, Role\*, Active switch, Password\* + Confirm Password\* (with a "Generate strong password" button). | `POST /admin/admin-users` |
| Edit (pencil) | Same dialog without the password fields. Sends the six profile fields every time. | `PATCH /admin/admin-users/{id}` |
| Reset password (key) | Dialog: new password + confirmation. | `PUT /admin/admin-users/{id}/password` |
| Activate / Deactivate | One click (deactivate asks for confirmation first). | `PATCH /admin/admin-users/{id}` with `{ "isActive": false }` |
| Delete (bin) | Confirmation, then delete. | `DELETE /admin/admin-users/{id}` |
| Roles & Permissions card | Read-only table of what each role can open. Built from the frontend's own copy of §4 — no API call. | — |

The UI already blocks, before any request: deleting / deactivating / changing the role of **your
own** account, and deleting / deactivating / demoting the **last active Super Admin**. The API
must refuse the same things (§7) — the buttons are a courtesy, not the rule.

### 1.2 Account menu (top right) — every admin

* Shows the signed-in admin's role under their e-mail.
* **Change Password**: current password, new password, confirmation → `PUT /admin/auth/password`.

### 1.3 Session refresh — every admin

When the admin panel is loaded with a stored session, the frontend calls `GET /admin/auth/me`
once and replaces the stored admin record with the answer. This is how a role or name changed by
a Super Admin reaches a panel that is already open.

### 1.4 What a role changes in the UI

* The sidebar lists only the role's screens.
* A screen opened by URL that the role does not include shows "You don't have access to …".
* The dashboard shows only tiles for screens the role can open, and only requests the orders
  list for roles that include Orders.
* The notification bell requests `GET /admin/orders` only for roles with **Orders** and
  `GET /admin/leads` only for roles with **Leads**.

### 1.5 What happens on errors

| The API answers | The frontend does |
|---|---|
| `422` with `errors.{field}` | Prints the message under that field (`email`, `firstName`, `lastName`, `phone`, `role`, `password`, `password_confirmation`, `current_password`) and the top-level `message` above the form. |
| `422` / `403` / `404` / `409` with only `message` | Shows `message` word for word. |
| `401` on any `/admin/...` route except `/admin/auth/login` | Clears the admin session and returns to the sign-in screen. |
| `404` on `GET /admin/auth/me` | Ignored (an older backend) — the stored session is kept. |

---

## 2. Conventions recap (unchanged — already implemented in `backend/`)

* Success: `{ "success": true, "data": … }` — `ApiResponse::ok()` / `ApiResponse::created()`.
* Error: `{ "success": false, "message": "…", "errors"?: { "field": ["…"] } }` — `ApiResponse::fail()`.
* Validation failures are `422`; `message` is the first error (already done in `bootstrap/app.php`).
* JSON keys are camelCase in both directions. The **only** snake_case keys in this module are the
  three password keys, kept identical to the customer's `PUT /auth/password`:
  `current_password`, `password`, `password_confirmation`.
* Ids are JSON numbers, booleans are `true` / `false`, dates are ISO-8601 UTC
  (`->toISOString()`), a missing date is `null`, a missing text is `""`.
* No pagination: lists are full arrays.
* E-mails are trimmed and lower-cased before they are stored or compared (`Input::email()`).
* `ConvertEmptyStringsToNull` is removed in this project, so `""` arrives as `""`.

---

## 3. Database

`admins` already has: `id, email (unique), password, first_name, last_name, role, is_active,
last_login_at, created_at, updated_at`. One column is missing.

```php
// database/migrations/2026_12_10_000001_add_phone_to_admins_table.php
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('admins', function (Blueprint $table) {
            $table->string('phone', 20)->default('')->after('last_name');
        });
    }

    public function down(): void
    {
        Schema::table('admins', function (Blueprint $table) {
            $table->dropColumn('phone');
        });
    }
};
```

* `role` stays `varchar(30)`. Existing rows keep `super_admin`. Do **not** use a MySQL `ENUM` —
  the list lives in config (§4).
* Add `phone` to `Admin::$fillable` and to `Admin::$attributes` (`'phone' => ''`).
* Nothing references `admins.id` (order / return timelines store the acting admin's **name** as
  text), so an admin user can be hard-deleted. No soft deletes.
* `personal_access_tokens` rows are polymorphic and are **not** removed by a cascade — delete an
  admin's tokens yourself before deleting the admin (§7.4).

---

## 4. Roles and modules — the contract

One admin user has exactly one role. A role is a fixed list of **modules**. There are no
per-user overrides and no API to edit roles. The frontend holds the same table in
`src/utils/adminRoles.js`; **the two must stay identical** — if one changes, change the other.

### 4.1 Modules

| Module key | Admin screen |
|---|---|
| `dashboard` | Dashboard |
| `products` | Products |
| `categories` | Categories |
| `concerns` | Concerns |
| `rituals` | Rituals |
| `reviews` | Reviews |
| `orders` | Orders |
| `returns` | Returns |
| `payments` | Payments (payments + refunds) |
| `coupons` | Coupons |
| `special_offers` | Special Offers (deals config) |
| `hero` | Home & Hero |
| `announcements` | Announcements |
| `content` | Content |
| `faqs` | FAQs |
| `shipping` | Shipping |
| `customers` | Users (the **customer** accounts — `/admin/users`) |
| `leads` | Leads |
| `settings` | Settings |
| `admin_users` | Settings → Admin Users |

### 4.2 Roles

| `role` value | Label in the UI | Modules |
|---|---|---|
| `super_admin` | Super Admin | **all 20** |
| `store_manager` | Store Manager | all except `admin_users` |
| `catalog_manager` | Catalogue Manager | `dashboard, products, categories, concerns, rituals, reviews` |
| `order_manager` | Order Manager | `dashboard, orders, returns, payments, shipping, customers` |
| `marketing_manager` | Marketing & Content Manager | `dashboard, coupons, special_offers, hero, announcements, content, faqs, reviews, leads` |
| `support_agent` | Support Agent | `dashboard, orders, returns, customers, leads` |

### 4.3 Ready-to-paste config

```php
// config/admin_roles.php
$all = [
    'dashboard', 'products', 'categories', 'concerns', 'rituals', 'reviews',
    'orders', 'returns', 'payments', 'coupons', 'special_offers',
    'hero', 'announcements', 'content', 'faqs',
    'shipping', 'customers', 'leads', 'settings', 'admin_users',
];

return [
    'super_admin' => 'super_admin',

    'roles' => [
        'super_admin'       => $all,
        'store_manager'     => array_values(array_diff($all, ['admin_users'])),
        'catalog_manager'   => ['dashboard', 'products', 'categories', 'concerns', 'rituals', 'reviews'],
        'order_manager'     => ['dashboard', 'orders', 'returns', 'payments', 'shipping', 'customers'],
        'marketing_manager' => ['dashboard', 'coupons', 'special_offers', 'hero', 'announcements', 'content', 'faqs', 'reviews', 'leads'],
        'support_agent'     => ['dashboard', 'orders', 'returns', 'customers', 'leads'],
    ],
];
```

```php
// app/Models/Admin.php — add
public function isSuperAdmin(): bool
{
    return $this->role === config('admin_roles.super_admin');
}

/** Module keys this admin's role includes. An unknown role gets the dashboard only. */
public function modules(): array
{
    return config('admin_roles.roles.'.$this->role, ['dashboard']);
}

public function hasModule(string $module): bool
{
    return in_array($module, $this->modules(), true);
}

public function hasAnyModule(array $modules): bool
{
    return count(array_intersect($modules, $this->modules())) > 0;
}
```

(Do not name these `can()` — `Authenticatable` already has a `can()` for policies.)

---

## 5. The admin user JSON

One shape everywhere an admin is returned: sign-in, `/admin/auth/me`, and every admin-users
endpoint. Update `AdminResource`:

```php
return [
    'id'          => (int) $this->id,
    'email'       => $this->email,
    'firstName'   => $this->first_name ?? '',
    'lastName'    => $this->last_name ?? '',
    'phone'       => $this->phone ?? '',                       // NEW
    'role'        => $this->role ?? 'super_admin',
    'isActive'    => (bool) $this->is_active,
    'lastLoginAt' => $this->last_login_at?->toISOString(),     // NEW — null until the first sign-in
    'createdAt'   => $this->created_at?->toISOString(),
    'updatedAt'   => $this->updated_at?->toISOString(),        // NEW
];
```

```json
{
  "id": 4,
  "email": "priya@lamikanaturals.com",
  "firstName": "Priya",
  "lastName": "Sharma",
  "phone": "+91 98765 43210",
  "role": "order_manager",
  "isActive": true,
  "lastLoginAt": "2026-12-09T06:41:12.000000Z",
  "createdAt": "2026-12-08T11:02:45.000000Z",
  "updatedAt": "2026-12-09T06:41:12.000000Z"
}
```

`POST /admin/auth/login` is otherwise **unchanged**: it still answers
`{ "admin": { …this shape… }, "token": "…" }`, still stamps `last_login_at`, still answers `401`
`"Invalid email or password"` and `403` (deactivated). It simply returns the three new fields
through the resource.

---

## 6. Endpoints

All seven are inside the existing `Route::middleware(['auth:admin', 'active'])` group.

| # | Method & path | Who | Purpose |
|---|---|---|---|
| 1 | `GET /admin/auth/me` | any active admin | the signed-in admin, fresh from the database |
| 2 | `PUT /admin/auth/password` | any active admin | change your own password |
| 3 | `GET /admin/admin-users` | Super Admin | list |
| 4 | `POST /admin/admin-users` | Super Admin | create |
| 5 | `PATCH /admin/admin-users/{id}` | Super Admin | update profile / role / status (merge) |
| 6 | `PUT /admin/admin-users/{id}/password` | Super Admin | set a new password for someone |
| 7 | `DELETE /admin/admin-users/{id}` | Super Admin | delete |

Endpoints 3–7 answer **`403`** `"Only a Super Admin can manage admin users."` to every other role.

### 6.1 `GET /admin/auth/me`

No body. Answers the admin the token belongs to.

```json
{ "success": true, "data": { "id": 1, "email": "owner@lamikanaturals.com", "firstName": "Store", "lastName": "Admin", "phone": "", "role": "super_admin", "isActive": true, "lastLoginAt": "2026-12-09T05:10:00.000000Z", "createdAt": "2026-09-06T00:00:00.000000Z", "updatedAt": "2026-12-09T05:10:00.000000Z" } }
```

`data` is the admin object itself (not wrapped in `{ "admin": … }`). Does **not** update
`last_login_at`. `401` for a bad token, as on every route.

### 6.2 `PUT /admin/auth/password`

Request (snake_case — the same body as the customer's `PUT /auth/password`):

```json
{ "current_password": "old one", "password": "NewPass2026", "password_confirmation": "NewPass2026" }
```

| Check | Status | `message` | `errors` key |
|---|---|---|---|
| `current_password` missing | 422 | `Enter your current password.` | `current_password` |
| `current_password` does not match | **422** | `Your current password is not correct.` | `current_password` |
| new password breaks §6.8 | 422 | see §6.8 | `password` |
| confirmation differs | 422 | `The passwords do not match.` | `password` |
| new password equals the current one | 422 | `Choose a password different from the current one.` | `password` |

On success: save the hash, **delete all of this admin's other tokens, keep the current one**
(exactly what `Customer\AuthController::password` does), answer:

```json
{ "success": true, "data": true }
```

Throttle it with `throttle:auth` like sign-in.

### 6.3 `GET /admin/admin-users`

No parameters. Every admin user, **ordered by `id` ascending**, as an array of §5 objects.
The signed-in Super Admin is in the list too (the UI marks that row "You").

```json
{ "success": true, "data": [ { "id": 1, "…": "…" }, { "id": 4, "…": "…" } ] }
```

### 6.4 `POST /admin/admin-users`

Request:

```json
{
  "firstName": "Priya",
  "lastName": "Sharma",
  "email": "priya@lamikanaturals.com",
  "phone": "+91 98765 43210",
  "role": "order_manager",
  "isActive": true,
  "password": "Welcome2026",
  "password_confirmation": "Welcome2026"
}
```

| Field | Rule | Message when broken |
|---|---|---|
| `firstName` | required, string, at least one non-space character, max 100 (store trimmed) | `First name is required.` / `First name may not be longer than 100 characters.` |
| `lastName` | optional, string, max 100, may be `""` (store trimmed; default `""`) | `Last name may not be longer than 100 characters.` |
| `email` | required, valid e-mail, max 191; trim + lower-case **before** the unique check | `Email is required.` / `Enter a valid email address.` |
| `email` unique in `admins` | case-insensitive | **`An admin user with this email already exists.`** |
| `phone` | optional, string, max 20, may be `""`; when not empty must match `^\+?[0-9\s\-().]{7,20}$` (store trimmed, as typed) | `Enter a valid phone number.` |
| `role` | required, one of the six values in §4.2 | `Choose a valid role.` |
| `isActive` | optional boolean, default `true` | `The active flag must be true or false.` |
| `password` + `password_confirmation` | required, §6.8 | §6.8 |

Unknown keys are ignored. An admin user's e-mail may be the same as a **customer's** e-mail —
they are different tables and different sign-in screens.

Success — **`201`** with the created admin (§5); `lastLoginAt` is `null`:

```json
{ "success": true, "data": { "id": 4, "email": "priya@lamikanaturals.com", "firstName": "Priya", "lastName": "Sharma", "phone": "+91 98765 43210", "role": "order_manager", "isActive": true, "lastLoginAt": null, "createdAt": "2026-12-09T07:00:00.000000Z", "updatedAt": "2026-12-09T07:00:00.000000Z" } }
```

Duplicate e-mail:

```json
{ "success": false, "message": "An admin user with this email already exists.", "errors": { "email": ["An admin user with this email already exists."] } }
```

No e-mail is sent to the new user. The Super Admin hands the password over themselves; the new
user changes it from the account menu (§6.2).

### 6.5 `PATCH /admin/admin-users/{id}`

**Merge**: change only the keys that are present. Accepted keys: `firstName`, `lastName`,
`email`, `phone`, `role`, `isActive` — each with the same rule as §6.4 but `sometimes` instead of
`required`. Any other key (including `password`) is **ignored, not an error** — the password is
only ever changed by §6.2 and §6.6.

The frontend sends two kinds of body:

```json
{ "firstName": "Priya", "lastName": "Sharma", "email": "priya@lamikanaturals.com", "phone": "", "role": "catalog_manager", "isActive": true }
```
```json
{ "isActive": false }
```

Note the first one: the Edit dialog **always sends all six fields**, including `role` and
`isActive` when they have not changed. Compare with the stored value before applying a rule —
a Super Admin saving their own name sends `"role": "super_admin", "isActive": true`, and that
must succeed.

Refusals (all `422`, see §7 for the logic):

| Situation | `message` | `errors` key |
|---|---|---|
| `email` belongs to another admin user | `An admin user with this email already exists.` | `email` |
| target is the caller and `role` differs from the stored role | `You cannot change your own role.` | `role` |
| target is the caller and `isActive` is `false` | `You cannot deactivate your own account.` | — |
| the change would leave no active Super Admin | `At least one active Super Admin is required.` | — |
| unknown `{id}` | `404` `Admin user not found.` | — |

Success — `200` with the full updated admin (§5). Side effects in §7.4.

### 6.6 `PUT /admin/admin-users/{id}/password`

```json
{ "password": "Fresh2026pass", "password_confirmation": "Fresh2026pass" }
```

Validation: §6.8. The Super Admin's own current password is **not** asked for. Allowed on any
admin user, including the caller's own row (the UI offers it on every row).

On success: save the hash, **delete all of the target's tokens** — except, when the target is the
caller, keep the caller's current token — and answer:

```json
{ "success": true, "data": true }
```

`404` `Admin user not found.` for an unknown id.

### 6.7 `DELETE /admin/admin-users/{id}`

| Situation | Status | `message` |
|---|---|---|
| target is the caller | 422 | `You cannot delete your own account.` |
| target is the last active Super Admin | 422 | `At least one active Super Admin is required.` |
| unknown `{id}` | 404 | `Admin user not found.` |

On success: delete the target's tokens, delete the row, answer `{ "success": true, "data": true }`.

### 6.8 Password rule (used by §6.2, §6.4, §6.6)

* required, string
* **8 to 72 characters** (72 is bcrypt's limit)
* at least **one letter and one number**
* `password_confirmation` must be present and equal

```php
use Illuminate\Validation\Rules\Password;

'password' => ['required', 'string', 'max:72', 'confirmed', Password::min(8)->letters()->numbers()],
```

Messages (attach all of them to the `password` key):

| Broken rule | Message |
|---|---|
| missing | `Password is required.` |
| shorter than 8 | `The password must be at least 8 characters.` |
| longer than 72 | `The password may not be longer than 72 characters.` |
| no letter or no number | `The password must contain at least one letter and one number.` |
| confirmation differs or missing | `The passwords do not match.` |

Store with the model's `hashed` cast, as today. Never log a password.

---

## 7. Business rules

### 7.1 Only a Super Admin manages admin users

Routes 3–7: if `! $request->user()->isSuperAdmin()` →
`403` `"Only a Super Admin can manage admin users."`. Check this **before** validation and before
looking the target up, so other roles cannot probe which ids exist.

### 7.2 Nobody reduces their own access

When the target `{id}` is the caller's own id:

* `DELETE` → refuse.
* `PATCH` with `isActive: false` → refuse.
* `PATCH` with a `role` different from the stored one → refuse.
* Editing your own `firstName`, `lastName`, `email`, `phone` → **allowed**.
* Resetting your own password through §6.6 → allowed.

### 7.3 There is always at least one active Super Admin

"Active Super Admin" = `role = 'super_admin' AND is_active = 1`.
Refuse any `PATCH` (role away from `super_admin`, or `isActive: false`) or `DELETE` whose target
is an active Super Admin when no **other** active Super Admin exists.

Rule 7.2 already makes this impossible in normal use (the caller is an active Super Admin and
cannot touch themselves), but keep 7.3 as a separate check — it is what protects the panel if the
table is ever edited by a seeder, a command or two simultaneous requests. Run create / update /
delete inside `DB::transaction()` and count with `lockForUpdate()`:

```php
private function assertNotLastSuperAdmin(Admin $target): void
{
    if ($target->role !== 'super_admin' || ! $target->is_active) {
        return;
    }
    $others = Admin::query()
        ->where('role', 'super_admin')->where('is_active', true)
        ->whereKeyNot($target->id)
        ->lockForUpdate()->count();
    if ($others === 0) {
        throw new BusinessRuleException('At least one active Super Admin is required.');
    }
}
```

### 7.4 Token revocation — what makes a change take effect immediately

The role travels in the admin object the browser stored at sign-in. Deleting the person's tokens
makes their next request a `401`, which sends them to the sign-in screen, where they pick up the
new role. So:

| Event | Tokens of the affected admin |
|---|---|
| `role` actually changed (§6.5) | **delete all** |
| `isActive` changed `true → false` (§6.5) | **delete all** |
| password set by a Super Admin (§6.6) | **delete all** (keep the caller's current token if the target is the caller) |
| admin user deleted (§6.7) | **delete all**, then delete the row |
| own password changed (§6.2) | delete all **except the current token** |
| name / e-mail / phone changed, or `isActive` `false → true` | keep |

`$admin->tokens()->delete();`

### 7.5 Deactivated accounts

Unchanged behaviour, now reachable from the UI: a deactivated admin's sign-in answers `403` with
the existing deactivated message, and the `active` middleware turns any request with one of their
old tokens into `401`.

### 7.6 Timelines

`AdminController::actor()` already writes the **token's** admin name into order and return
timelines. With several admin users this now records who really did it — nothing to change, but
never take an actor name from the request body.

---

## 8. Role enforcement on the existing admin routes

Today every signed-in admin can call every admin route. From now on each route checks the
caller's role. This is the part that makes roles real.

### 8.1 Middleware

```php
// app/Http/Middleware/EnsureAdminCan.php   — alias: 'admin.can'
class EnsureAdminCan
{
    /** Passes when the admin's role includes ANY of the listed modules. */
    public function handle(Request $request, Closure $next, string ...$modules): Response
    {
        $admin = $request->user();
        if (! $admin instanceof Admin || ! $admin->hasAnyModule($modules)) {
            return ApiResponse::fail('You do not have permission to do this.', 403);
        }
        return $next($request);
    }
}
```

```php
// bootstrap/app.php
$middleware->alias([
    'active'    => EnsureAccountIsActive::class,
    'admin.can' => EnsureAdminCan::class,
]);
```

Use it per route: `->middleware('admin.can:orders,returns,customers')`.
A `403` is an answer, not a sign-out: **do not** delete tokens on 403.

### 8.2 Routes open to every active admin (no `admin.can`)

These carry nothing a storefront visitor could not already see, or belong to the caller:

```
POST  /admin/auth/logout
GET   /admin/auth/me
PUT   /admin/auth/password
GET   /admin/dashboard/stats          (numbers masked per role — §8.4)

GET   /admin/products                 GET /admin/products/{id}
GET   /admin/categories               GET /admin/concerns
GET   /admin/rituals                  GET /admin/announcements
GET   /admin/faqs                     GET /admin/coupons
GET   /admin/shipping-methods         GET /admin/content
GET   /admin/hero/config              GET /admin/deals/config
GET   /admin/settings
```

They must stay open: the screens read across modules (the Products form loads categories and
concerns, the Rituals / FAQs / Special Offers / Hero screens load products, the Shipping screen
loads settings, the dashboard loads products).

### 8.3 Routes that need a module

"Any of" — the admin needs **one** of the listed modules.

| Route | Module(s) |
|---|---|
| `POST /admin/products`, `DELETE /admin/products/{id}` | `products` |
| `PUT /admin/products/{id}` | `products` **or** `hero` (§8.5) |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/categories` | `categories` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/concerns` | `concerns` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/rituals`; `PUT /admin/rituals/reorder` | `rituals` |
| `GET`, `POST`, `PATCH {id}`, `DELETE {id}` on `/admin/reviews` | `reviews` |
| `GET /admin/orders`, `GET /admin/orders/{id}` | `orders`, `returns`, `customers` |
| `PATCH /admin/orders/{id}`, `POST /admin/orders/{id}/cancel`, `POST /admin/orders/{id}/refund/initiate` · `complete` · `fail` | `orders` |
| `GET /admin/returns`, `GET /admin/returns/{id}`, `POST /admin/returns`, `PATCH /admin/returns/{id}` | `returns` |
| `GET /admin/payments`, `GET /admin/payments/{id}` | `payments`, `orders` |
| `POST /admin/payments/{id}/refund`, `GET /admin/refunds` | `payments` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/coupons` | `coupons` |
| `PUT /admin/deals/config` | `special_offers` |
| `PUT /admin/hero/config`, `PUT /admin/hero/order` | `hero` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/announcements`; `PUT /admin/announcements/reorder` | `announcements` |
| `PATCH /admin/content/{key}` | `content` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/faqs`; `PUT /admin/faqs/reorder` | `faqs` |
| `POST`, `PUT {id}`, `DELETE {id}` on `/admin/shipping-methods` | `shipping` |
| `POST /admin/shipping/shiprocket/order`, `GET /admin/shipping/shiprocket/track/{tracking}` | `shipping`, `orders` |
| `PATCH /admin/settings/{section}` | `settings` — **and** `shipping` when `{section}` is `shipping` (§8.6) |
| `GET /admin/users`, `GET /admin/users/{id}`, `PATCH /admin/users/{id}` | `customers` |
| `GET /admin/leads`, `GET /admin/leads/{id}`, `PATCH /admin/leads/{id}`, `DELETE /admin/leads/{id}` | `leads` |
| everything under `/admin/admin-users` | Super Admin (§7.1) |

Why the cross-module reads exist (do not "tidy" them away):

* The **Returns** screen and the **Users** screen (a customer's order history) read orders.
* The **Orders** screen reads an order's payments.

The route file's `foreach` over the seven simple resources needs splitting so the `GET` stays
open and the writes get their module:

```php
foreach ([
    'categories'       => [A\CategoryController::class, 'categories'],
    'concerns'         => [A\ConcernController::class, 'concerns'],
    'rituals'          => [A\RitualController::class, 'rituals'],
    'announcements'    => [A\AnnouncementController::class, 'announcements'],
    'faqs'             => [A\FaqController::class, 'faqs'],
    'coupons'          => [A\CouponController::class, 'coupons'],
    'shipping-methods' => [A\ShippingMethodController::class, 'shipping'],
] as $resource => [$controller, $module]) {
    Route::get($resource, [$controller, 'index']);                                   // open (§8.2)
    Route::middleware("admin.can:{$module}")->group(function () use ($resource, $controller) {
        Route::post($resource, [$controller, 'store']);
        Route::put("{$resource}/{id}", [$controller, 'update']);
        Route::delete("{$resource}/{id}", [$controller, 'destroy']);
    });
}
```

### 8.4 Dashboard stats are masked per role

`GET /admin/dashboard/stats` stays open and keeps its twelve keys, but a figure the role may not
see is returned as `0`:

| Key | Real value only when the role has |
|---|---|
| `totalRevenue` | `payments` |
| `totalOrders`, `pendingOrders` | `orders` |
| `pendingReturns` | `returns` |
| `totalUsers` | `customers` |
| `activeCoupons` | `coupons` |
| `totalProducts`, `lowStockProducts`, `priceOnLaunchProducts`, `heroProducts`, `activeRituals`, `liveAnnouncements` | always |

(The frontend hides the matching tiles; the masking is so the numbers are not in the response
either. Skip the query when the value will be masked.)

### 8.5 `PUT /admin/products/{id}` when the caller has `hero` but not `products`

The Home & Hero screen saves a product's hero copy by sending the **whole product** back with
two fields changed. For a caller whose role has `hero` but not `products` (the Marketing &
Content Manager), apply **only** `heroHeadline` and `heroSubtext` from the body and ignore every
other key — do not validate or change price, stock, name or anything else. Answer the full
product as usual. A caller with `products` gets today's behaviour unchanged.

### 8.6 `PATCH /admin/settings/{section}`

The Shipping screen saves the `shipping` section of settings (Shiprocket switch and related
fields). So: `{section} = shipping` → allowed for `settings` **or** `shipping`; every other
section → `settings` only. Check it at the top of `SettingsController::update` (after the 404 for
an unknown section), or with a small closure middleware — the section is a route parameter.

---

## 9. Reference implementation

A sketch in the style of the existing controllers. Adjust freely — the contract is §5–§8.

```php
// routes/api.php — inside Route::middleware(['auth:admin', 'active'])->group(…)
Route::get('auth/me', [A\AuthController::class, 'me']);
Route::put('auth/password', [A\AuthController::class, 'password'])->middleware('throttle:auth');

Route::get('admin-users', [A\AdminUserController::class, 'index']);
Route::post('admin-users', [A\AdminUserController::class, 'store']);
Route::patch('admin-users/{id}', [A\AdminUserController::class, 'update']);
Route::put('admin-users/{id}/password', [A\AdminUserController::class, 'password']);
Route::delete('admin-users/{id}', [A\AdminUserController::class, 'destroy']);
```

```php
// app/Http/Controllers/Api/V1/Admin/AdminUserController.php
class AdminUserController extends AdminController
{
    private const NOT_FOUND = 'Admin user not found.';
    private const EMAIL_TAKEN = 'An admin user with this email already exists.';

    public function index(Request $request): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        return ApiResponse::ok(AdminResource::collection(Admin::query()->orderBy('id')->get()));
    }

    public function store(Request $request): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $this->normalise($request);
        $request->validate($this->rules(partial: false) + $this->passwordRules(), $this->messages());

        $admin = DB::transaction(function () use ($request) {
            $this->assertEmailFree($request->input('email'));
            return Admin::query()->create([
                'email'      => $request->input('email'),
                'password'   => (string) $request->input('password'),      // 'hashed' cast
                'first_name' => trim((string) $request->input('firstName')),
                'last_name'  => trim(Input::text($request->input('lastName'))),
                'phone'      => trim(Input::text($request->input('phone'))),
                'role'       => $request->input('role'),
                'is_active'  => Input::bool($request->input('isActive'), true),
            ]);
        });

        return ApiResponse::created(new AdminResource($admin->fresh()));
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $this->normalise($request);
        $request->validate($this->rules(partial: true), $this->messages());

        $admin = DB::transaction(function () use ($request, $id) {
            $target = Admin::query()->lockForUpdate()->find($id)
                ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
            $self = $target->id === $request->user()->id;

            $newRole   = $request->has('role') ? (string) $request->input('role') : $target->role;
            $newActive = $request->has('isActive') ? $request->boolean('isActive') : (bool) $target->is_active;
            $roleChanged   = $newRole !== $target->role;
            $deactivating  = $target->is_active && ! $newActive;

            if ($self && $roleChanged) {
                throw ValidationException::withMessages(['role' => ['You cannot change your own role.']]);
            }
            if ($self && $deactivating) {
                throw new BusinessRuleException('You cannot deactivate your own account.');
            }
            if (($roleChanged && $target->role === 'super_admin') || $deactivating) {
                $this->assertNotLastSuperAdmin($target);
            }
            if ($request->has('email')) {
                $this->assertEmailFree($request->input('email'), $target->id);
                $target->email = $request->input('email');
            }
            if ($request->has('firstName')) $target->first_name = trim((string) $request->input('firstName'));
            if ($request->has('lastName'))  $target->last_name  = trim(Input::text($request->input('lastName')));
            if ($request->has('phone'))     $target->phone      = trim(Input::text($request->input('phone')));
            $target->role = $newRole;
            $target->is_active = $newActive;
            $target->save();

            if ($roleChanged || $deactivating) {
                $target->tokens()->delete();
            }
            return $target;
        });

        return ApiResponse::ok(new AdminResource($admin->fresh()));
    }

    public function password(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);
        $request->validate($this->passwordRules(), $this->messages());

        $target = Admin::query()->find($id) ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
        $target->password = (string) $request->input('password');
        $target->save();

        $keep = $target->id === $request->user()->id ? $request->user()->currentAccessToken()?->id : null;
        $target->tokens()->when($keep, fn ($q, $tokenId) => $q->where('id', '!=', $tokenId))->delete();

        return ApiResponse::ok(true);
    }

    public function destroy(Request $request, int $id): JsonResponse
    {
        $this->authorizeSuperAdmin($request);

        DB::transaction(function () use ($request, $id) {
            $target = Admin::query()->lockForUpdate()->find($id)
                ?? throw new BusinessRuleException(self::NOT_FOUND, 404);
            if ($target->id === $request->user()->id) {
                throw new BusinessRuleException('You cannot delete your own account.');
            }
            $this->assertNotLastSuperAdmin($target);
            $target->tokens()->delete();
            $target->delete();
        });

        return ApiResponse::ok(true);
    }

    private function authorizeSuperAdmin(Request $request): void
    {
        if (! $request->user()->isSuperAdmin()) {
            throw new BusinessRuleException('Only a Super Admin can manage admin users.', 403);
        }
    }

    /** Fold the e-mail before validation so "A@B.com" and "a@b.com" are one address. */
    private function normalise(Request $request): void
    {
        if ($request->has('email')) {
            $request->merge(['email' => Input::email($request->input('email'))]);
        }
    }

    private function rules(bool $partial): array
    {
        $presence = $partial ? 'sometimes' : 'required';
        return [
            'firstName' => [$presence, 'string', 'regex:/\S/', 'max:100'],
            'lastName'  => ['sometimes', 'nullable', 'string', 'max:100'],
            'email'     => [$presence, 'string', 'email', 'max:191'],
            'phone'     => ['sometimes', 'nullable', 'string', 'max:20', 'regex:/^$|^\+?[0-9\s\-().]{7,20}$/'],
            'role'      => [$presence, 'string', Rule::in(array_keys(config('admin_roles.roles')))],
            'isActive'  => ['sometimes', 'boolean'],
        ];
    }

    private function passwordRules(): array
    {
        return ['password' => ['required', 'string', 'max:72', 'confirmed', Password::min(8)->letters()->numbers()]];
    }

    private function assertEmailFree(string $email, ?int $ignoreId = null): void
    {
        $taken = Admin::query()->where('email', $email)
            ->when($ignoreId, fn ($q) => $q->whereKeyNot($ignoreId))->exists();
        if ($taken) {
            throw ValidationException::withMessages(['email' => [self::EMAIL_TAKEN]]);
        }
    }

    // messages(): the sentences of §6.4 and §6.8, keyed 'firstName.required' => 'First name is required.', …
    // assertNotLastSuperAdmin(): §7.3
}
```

`BusinessRuleException` is already rendered as `{ success:false, message }` with its status, and
`ValidationException` as `422` with `errors` — no handler changes are needed.

---

## 10. Other small changes

| Where | Change |
|---|---|
| `AdminSeeder` | It hard-codes `'role' => 'super_admin'`. Read the row instead: `'role' => array_key_exists($row['role'] ?? '', config('admin_roles.roles')) ? $row['role'] : 'super_admin'`, plus `'phone' => Input::text($row['phone'] ?? '')` and `'last_login_at' => Input::date($row['lastLoginAt'] ?? null)`. Localhost `db.json` can now contain admin users with other roles. |
| `php artisan admin:create` | Add `--role=` (default `super_admin`, validated against the config) and `--phone=`. This command stays the way to create the **first** Super Admin on a new server. |
| `php artisan admin:reset-password` | Unchanged. It is also the recovery path if every Super Admin is locked out. Make it delete the admin's tokens after the reset. |
| Postman collection | Add the seven requests of §6. |
| `backend_dev_guideline/ENDPOINT_INDEX.md` | 130 → 137 routes. |

No change to: CORS, the customer guard, the `active` middleware, the sign-in route's behaviour.

---

## 11. Every message in one place

| Status | `message` | When |
|---|---|---|
| 401 | `Unauthenticated.` | bad / expired / revoked token (existing) |
| 401 | `Invalid email or password` | sign-in (existing) |
| 403 | *(existing deactivated message)* | sign-in of a deactivated admin (existing) |
| 403 | `Only a Super Admin can manage admin users.` | `/admin/admin-users…` by another role |
| 403 | `You do not have permission to do this.` | any admin route outside the caller's role (§8) |
| 404 | `Admin user not found.` | unknown id in §6.5–6.7 |
| 422 | `An admin user with this email already exists.` | create / update — `errors.email` |
| 422 | `You cannot change your own role.` | update — `errors.role` |
| 422 | `You cannot deactivate your own account.` | update |
| 422 | `You cannot delete your own account.` | delete |
| 422 | `At least one active Super Admin is required.` | update / delete |
| 422 | `Your current password is not correct.` | own password — `errors.current_password` |
| 422 | `Choose a password different from the current one.` | own password — `errors.password` |
| 422 | `Choose a valid role.` | create / update — `errors.role` |
| 422 | field messages of §6.4 and §6.8 | validation |

---

## 12. Acceptance

### 12.1 The automated check (the frontend's own client against your API)

The repository's live suite has a new test:
**"admin users: me → create → list → update → role enforcement → own password → revocation → delete"**
in `src/services/api.live.test.js`. It runs the real `src/services/api.js` against a **staging**
API, creates one throwaway admin user (`live-admin-…@example.com`) and deletes it again.

```bash
# repository root — never against production
REACT_APP_API_URL=https://<staging-api>/api/v1 REACT_APP_USE_MOCK_API=false \
LIVE_ADMIN_EMAIL=<a super admin> LIVE_ADMIN_PASSWORD=<its password> npm run test:live
```

`LIVE_ADMIN_EMAIL` must be a **Super Admin**. The module is done when that test is green and the
rest of the suite is still green (it proves §8 did not close a route a Super Admin needs).

### 12.2 Checklist (Postman / curl)

Sign in as a Super Admin (`S`), create a Support Agent (`A`) through the API, sign `A` in.

**Admin users**

- [ ] `GET /admin/auth/me` as `S` → 200, the §5 object, no `password` key.
- [ ] `GET /admin/admin-users` → array ordered by id, every item has all ten keys, none has `password`.
- [ ] `POST` with `"email": "NEW@Example.com"` → 201, stored and returned as `new@example.com`, `lastLoginAt: null`.
- [ ] `POST` the same e-mail again in another capitalisation → 422, `errors.email`, exact message.
- [ ] `POST` with `role: "wizard"` → 422 `errors.role`. With `password: "short"` → 422 `errors.password`. With a different `password_confirmation` → 422.
- [ ] `PATCH {id}` with only `{ "firstName": "X" }` → 200, every other field unchanged.
- [ ] `PATCH {id}` with a `password` key → 200, and the old password still signs in (key ignored).
- [ ] `PATCH {own id}` with all six fields unchanged except `firstName` → 200.
- [ ] `PATCH {own id}` `{ "role": "store_manager" }` → 422. `{ "isActive": false }` → 422. `DELETE {own id}` → 422.
- [ ] Feature test for §7.3: with exactly one **active** Super Admin row, acting as a different admin, demote / deactivate / delete that row → 422 `At least one active Super Admin is required.` (The UI cannot reach this case because of §7.2; the rule guards against direct table edits and simultaneous requests.)
- [ ] `PATCH {A}` `{ "role": "catalog_manager" }` → 200; `A`'s old token now gets 401.
- [ ] `PUT {A}/password` → 200 `data: true`; `A`'s old token gets 401; old password 401 at sign-in; new one works.
- [ ] `PATCH {A}` `{ "isActive": false }` → 200; `A` cannot sign in (403); `{ "isActive": true }` → can again.
- [ ] `DELETE {A}` → 200 `data: true`; again → 404; `A`'s `personal_access_tokens` rows are gone.
- [ ] Any `/admin/admin-users` call with `A`'s token → 403 `Only a Super Admin can manage admin users.`

**Own password**

- [ ] Wrong `current_password` → **422** (not 401), token still valid afterwards.
- [ ] Correct → 200 `data: true`; this token still works; a second token of the same admin gets 401.

**Role enforcement** (token of a Support Agent: `dashboard, orders, returns, customers, leads`)

- [ ] 200: `GET /admin/orders`, `GET /admin/returns`, `GET /admin/users`, `GET /admin/leads`, `PATCH /admin/orders/{id}`.
- [ ] 200 (open reads): `GET /admin/products`, `GET /admin/categories`, `GET /admin/settings`, `GET /admin/coupons`.
- [ ] 403: `GET /admin/payments`, `GET /admin/refunds`, `GET /admin/reviews`, `POST /admin/products`, `PUT /admin/products/{id}`, `POST /admin/coupons`, `PATCH /admin/settings/store`, `PUT /admin/hero/config`.
- [ ] `GET /admin/dashboard/stats` → 200 with `totalRevenue: 0`, `activeCoupons: 0`, real `totalOrders`.
- [ ] After a 403 the same token still works on an allowed route.
- [ ] Order Manager: `PATCH /admin/settings/shipping` → 200; `PATCH /admin/settings/store` → 403.
- [ ] Marketing & Content Manager: `PUT /admin/products/{id}` with a changed `price` and `heroHeadline` → 200, **only** `heroHeadline` / `heroSubtext` changed.
- [ ] Super Admin and Store Manager: every existing route behaves exactly as before.

### 12.3 In the browser (staging frontend)

- [ ] Super Admin sees **Settings → Admin Users**; add, edit, reset password, deactivate, activate, delete all work and the list updates without a reload.
- [ ] The new user signs in and sees only their role's screens in the sidebar; the account menu shows the role; **Change Password** works.
- [ ] While that user is signed in, the Super Admin changes their role → the user's next click returns them to the sign-in screen; after signing in the sidebar matches the new role.
- [ ] A Store Manager opens Settings and sees five tabs, no "Admin Users".

---

## 13. Rollout

1. Deploy the backend first (migration, config, endpoints, enforcement). The **current** frontend
   keeps working: the sole admin is a `super_admin`, which passes every check.
2. Then build and upload the frontend. If the new frontend ever meets an older backend, the panel
   still works for the existing admin; only the Admin Users tab reports that it cannot load.
3. Production's first Super Admin is still created with `php artisan admin:create`. The localhost
   sample login must not exist on production.

## 14. Deliberately not part of this module

Do not build these now — the UI has no screen for them:

* e-mailing an invitation or the password to a new admin user;
* "forgot password" for admins (a Super Admin resets it; `admin:reset-password` is the fallback);
* custom roles or per-user permissions;
* an activity / audit log;
* two-factor authentication;
* pagination or server-side search of the admin users list.

---

## Appendix — where the frontend code is

| File | What it holds |
|---|---|
| `src/utils/adminRoles.js` | the role → module table of §4 and the permission helpers |
| `src/utils/adminUsers.js` | the form rules of §6.4 / §6.8, password generator |
| `src/services/api.js` → `admin.getCurrentAdmin`, `changeOwnPassword`, `getAdminUsers`, `createAdminUser`, `updateAdminUser`, `setAdminUserPassword`, `deleteAdminUser` | the seven calls, with a json-server branch that applies the same rules and messages |
| `src/pages/Admin/components/AdminUsersTab.js` | the Admin Users tab |
| `src/components/AdminLayout/ChangePasswordDialog.js` | account menu → Change Password |
| `src/components/AdminLayout/AdminLayout.js` | sidebar filtering, "no access" notice, notification bell |
| `src/context/AdminContext.js` | session refresh through `/admin/auth/me`, sign-out on 401 |
| `src/services/api.live.test.js` | the acceptance test of §12.1 |
