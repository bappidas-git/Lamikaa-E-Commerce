# 01 — Architecture and Golden Rules

## 1. The system in one picture

```
┌────────────────────────────────────────┐        ┌──────────────────────────────────────┐
│  Cloudways application #1 (static)     │        │  Cloudways application #2 (Laravel)  │
│  https://lamikanaturals.com            │        │  https://core.lamikanaturals.com     │
│                                        │  HTTPS │                                      │
│  React build (storefront + /admin)     │ ─────► │  /api/v1/...   JSON only             │
│  index.html + hashed JS/CSS            │  JSON  │  Laravel + Sanctum bearer tokens     │
│  .htaccess (SPA fallback)              │ ◄───── │  MySQL                               │
└────────────────────────────────────────┘        └──────────────────────────────────────┘
        ▲                                                   
        │  images / videos are plain URLs (Cloudinary etc.) — the API never serves catalogue media
```

- One React app contains **both** the storefront (`/`, `/shop`, `/product/...`, `/checkout` …)
  and the admin panel (`/admin/...`). They share one build and one API.
- The API is **stateless JSON**. No Blade views, no sessions, no cookies, no CSRF.
- Authentication is a **Bearer token** in the `Authorization` header.
- Product images, hero images and videos are **URL strings** the admin pastes in (Cloudinary).
  There is **no file-upload endpoint** anywhere in the frontend. The one exception is customer
  review photos, which arrive as base64 `data:` strings inside JSON (see rule 13).

## 2. How a request is built (read this in `src/services/api.js`, lines 1–70)

```js
const api = axios.create({
  baseURL: BASE_URL,                       // https://core.lamikanaturals.com/api/v1
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  timeout: 30000,                          // 30 seconds — a slower response is shown as an error
});
```

**Which token is sent** (request interceptor):

| If the request URL… | Token attached | Stored in the browser at |
|---|---|---|
| contains `/admin/` | the **admin** token | `sessionStorage.adminToken` |
| anything else | the **customer** token (if logged in) | `sessionStorage.token` or `localStorage.token` ("Remember me") |

Consequences for you:

- A logged-in customer's token is sent to **public** routes too (`GET /products` etc.). Public
  routes must simply ignore it — never reject a public request because of a token.
- Admin screens also call a few **public** routes (`GET /products`, `GET /products/hero`,
  `GET /settings`). Those calls carry the *customer* token or none — never the admin token.
  Do not put those routes behind admin auth.

**What happens on a `401`** (response interceptor):

```js
if (status === 401 && !url.includes("/auth/login")) {
  // url contains "/admin/"  → admin session is wiped, admin is sent to the login screen
  // otherwise               → customer session is wiped, customer is logged out
}
```

> ### ⚠ The 401 rule
> **Return `401` only when the token is missing, invalid, expired or revoked** (and for wrong
> credentials on the two login endpoints). Any other use of `401` logs the user out.
> A wrong *current password* on "change password" must be **`422`**, not `401`.
> "You may not see this order" must be **`403`** or **`404`**, not `401`.

## 3. The response envelope

Every successful response:

```json
{ "success": true, "data": <payload>, "message": "optional human text", "meta": { } }
```

Every error response:

```json
{ "success": false, "message": "One sentence the UI can show to a person.", "errors": { "field": ["…"] } }
```

How the frontend reads it (`extractData` in `src/services/api.js`, `getErrorMessage` in
`src/utils/errorMessage.js`):

```js
export const extractData = (response) => {
  if (response.data && typeof response.data === "object" && "success" in response.data) {
    return response.data.data;          // ← it takes `data` and nothing else
  }
  return response.data;
};

export const getErrorMessage = (error) => {
  const { data } = error.response;
  if (data.message) return data.message;                 // ← first choice
  if (data.errors) { /* first message of the first field */ }
};
```

So:

- `data` is **the payload itself** — an object for a single record, a **plain array** for a list.
  Never `{ "data": { "items": [...] } }`, never a paginator object.
- `message` on errors must be a real sentence. It is printed, word for word, in toasts, pop-ups
  and under form fields on both the storefront and the admin panel.
- For deletes and reorders return `"data": true`. Several callers check the result is truthy.

## 4. The golden rules

Each of these is something a normal Laravel default gets wrong for this frontend.

### Rule 1 — camelCase JSON, both ways
Request bodies arrive camelCase (`minOrderAmount`, `shippingAddress.postalCode`). Responses must
be camelCase. Use API Resources (or a model `toArray` override) to translate. The only
snake_case keys in the API are `password_confirmation` and `current_password`.

### Rule 2 — no pagination, ever
Every list endpoint returns **all** rows as a plain array in `data`. The admin tables, the search
overlay, the shop page and the dashboard all load the full list and work on it in the browser.
The catalogue is small (8 products today); orders will grow — add indexes, not pagination. If a
list ever becomes too large, that is a coordinated frontend change, not a backend decision.

### Rule 3 — strict JSON types
| Kind | Must be | Typical Laravel mistake |
|---|---|---|
| `id`, `userId`, `productId`, `orderId`, `categoryId`, `parentId`… | number (`7`) | — |
| ids **inside arrays** (`categoryIds`, `relatedProductIds`, `productIds`) | numbers (`[1,3]`) | stored as `["1","3"]` |
| money and counts (`price`, `total`, `stock`, `rating`, `usedCount`) | number (`390`, `4.5`) | `DECIMAL` serialises as `"390.00"` → cast to `float` |
| flags (`isActive`, `featured`, `priceTBA`, `isDefault`, `restocked`) | `true` / `false` | `1` / `0` → cast to `boolean` |
| list fields (`images`, `media`, `tags`, `variants`, `items`, `statusHistory`) | array (`[]` when empty) | `null` |
| nullable things (`price`, `heroOrder`, `parentId`, `expiresAt`, `trackingNumber`) | `null` when unset | `0` or `""` |

The comparison code in the frontend is full of `===`:
`wishlistItems.some((item) => item.productId === product.id)` — a string `"3"` never equals `3`.
`product.isActive !== false` — a `0` is "not false", so a draft product would become **visible**.

**Variant ids are the exception: they are strings** (`"v-1757412345678-412"`), generated by the
admin form. Store and return them untouched.

### Rule 4 — `price: null` is a valid product
Some launch products have **no price yet** (two of the eight at the time of writing):
`"price": null, "priceTBA": true`.
The storefront shows "Price on launch" and disables Add to Cart. Never coerce `null` to `0`,
never make `price` a required/NOT NULL field. The server must refuse to sell such a product
(doc 06 §2).

### Rule 5 — dates are ISO-8601 UTC strings
`"2026-09-06T00:00:00.000000Z"` (Laravel's default serialisation) is perfect. The frontend does
`new Date(value)`, `value.slice(0, 16)` and `value.slice(0, 10)`. Run the app in `UTC`
(`APP_TIMEZONE=UTC`) and let the browser localise. Nullable dates are `null`, never `""`.

### Rule 6 — `PATCH` merges, `PUT` replaces… with three exceptions
| Method | Meaning here |
|---|---|
| `PATCH` | **Partial update.** Change only the keys sent; keep everything else. |
| `PUT` on a collection row (`/admin/products/1`, `/admin/categories/1` …) | The client sends the **whole** record. Update every field you recognise, **ignore** fields you do not manage (see rule 7). |
| `PUT /auth/user` | ⚠ The client sends **only the changed fields** (`{ "phone": "…" }` or `{ "addresses": [...] }`). Treat it as a **merge**. |
| `PUT /admin/coupons/{id}` | Whole coupon form — but **never reset `usedCount`**. |
| `PATCH /admin/settings/{section}` and `PATCH /admin/content/{key}` | Shallow-merge the sent keys **into the stored section**. Replacing the section loses fields the form did not send. |

### Rule 7 — be liberal in what you accept
On create/update the frontend sends the full object it holds, which includes fields that are
yours to manage: `id`, `createdAt`, `updatedAt`, `rating`, `totalReviews`, `usedCount`,
`image`, `images`, `customerEmail`, … **Do not reject unknown or read-only fields with a 422.**
Ignore them silently. Use `$request->only([...])` / explicit assignment, not
`$request->validate()` with a "prohibited" rule.

Likewise the client stamps `createdAt` / `updatedAt` on many writes. Ignore them; the server
clock is the truth.

### Rule 8 — empty string is not null
Laravel's `ConvertEmptyStringsToNull` middleware turns `""` into `null`. The mock backend keeps
`""`. Most screens survive a `null`, but to stay byte-compatible with what was tested on
localhost: **text fields the frontend sends as `""` should come back as `""`**. The simplest way
is to remove `ConvertEmptyStringsToNull` from the API middleware stack and handle the handful of
nullable numeric/date fields yourself (`"" → null` for `freeAbove`, `maxDiscount`, `usageLimit`,
`perUserLimit`, `expiresAt`, `startsAt`, `endsAt`, `price`). Doc 02 §6 shows how.

### Rule 9 — placeholder tokens are legal data
Strings like `{{LAMIKAA_EMAIL}}`, `{{FREE_SHIPPING_THRESHOLD}}`, `{{RETURN_WINDOW_DAYS}}` and
single-brace `{freeShipping}` are stored on purpose in settings, announcements, FAQs and policy
text until the owner supplies the real value. The frontend hides or fills them. Store and return
them **untouched** — no HTML escaping, no "invalid email" validation on `settings.store.email`.

### Rule 10 — never trust money or status sent by the browser
`POST /orders` arrives with `price`, `subtotal`, `total`, `paymentStatus: "paid"` etc. computed
in the browser. The server must recompute every figure from its own database and decide the
payment status itself. Doc 06 §2 gives the exact algorithm, so your numbers match the ones the
customer was shown.

### Rule 11 — one request, whole cascade
Placing an order must, in one DB transaction: validate stock, decrement stock, create the order,
create the payment row, count the coupon redemption, debit the wallet, and write the first
timeline entry. Cancelling, refunding and processing a return have similar cascades (doc 06).
The frontend makes **one** call and then re-reads lists; it never performs step two itself in
live mode.

### Rule 12 — storefront reads hide drafts; admin reads show everything
| | Public route | Admin route |
|---|---|---|
| Products | only `isActive = true` | all |
| Categories, rituals, shipping methods, coupons | only active | all |
| Announcements | active **and** inside `startsAt…endsAt` | all |
| Reviews | only `status = approved`, sample rows excluded by default | all |
| FAQs | **all rows** (the client filters by `isActive` and placement) | all |

The client re-applies the same filters, so being stricter than this table breaks nothing, but
being looser leaks drafts and `costPrice`. **Never return `costPrice` on public product routes.**

### Rule 13 — review photos arrive as base64
`POST /products/{id}/reviews` and the admin review form send `avatar` (one image) and `photos`
(up to 3) as either `https://…` URLs **or** `data:image/jpeg;base64,…` strings already resized
in the browser (≈20 KB avatar, ≈150–250 KB per photo, so a request body can reach ~1 MB).
You may store them as given (`LONGTEXT`) — or, better, decode them to files on a public disk and
store/return the resulting `https://` URL. Either way the same field must come back as something
an `<img src>` can load. Make sure `post_max_size` / the web server body limit is ≥ 8 MB.

### Rule 14 — errors the UI treats as "expected"
| Situation | Status | `message` must say |
|---|---|---|
| Wrong email/password on login | `401` | "Invalid email or password" |
| Account deactivated by admin | `403` | must contain the word **deactivated** (or disabled / inactive) |
| Email already registered | `422` | must contain the word **email** |
| Wrong current password | `422` | "Your current password is not correct." |
| Unknown / expired / exhausted / below-minimum coupon | `422` (or `404` for unknown) | the reason, e.g. "Coupon has expired" |
| Deleting a category that still has products or sub-categories | `409` | "Cannot delete this category — 3 products still reference it…" |
| Refund larger than what the payment still holds | `422` | "Refund exceeds the remaining ₹120" |
| Cancelling an order that is already cancelled / shipped | `409` or `422` | the reason |
| Unknown id or slug | `404` | "Not found" |
| Out of stock / price not announced at order time | `422` | which item |

## 5. Vocabulary — the status values the UI knows

Use exactly these strings. An unknown value renders as a grey "unknown" chip or hides a button.

| Field | Allowed values |
|---|---|
| `order.paymentStatus` | `pending`, `paid`, `failed`, `partially_refunded`, `refunded`, `voided` |
| `order.fulfillmentStatus` | `unfulfilled`, `partially_fulfilled`, `fulfilled`, `cancelled`, `returned` |
| `order.shippingStatus` | `pending`, `shipped`, `delivered`, `recalled` |
| `order.refundStatus` | `null`, `processing`, `completed`, `failed` |
| `order.paymentMethod` | `card`, `upi`, `net_banking`, `wallet`, `cod`, `store_credit` |
| `payment.status` | `pending`, `captured`, `failed`, `refund_pending`, `partially_refunded`, `refunded`, `voided` |
| `payment.gateway` | `razorpay`, `cod`, `store_credit` |
| `refund.type` | `order_cancellation`, `recall_refund`, `order_refund`, `return_refund`, `payment_refund` |
| `refund.status` | `pending`, `completed`, `failed` |
| refund `method` (orders, returns, refunds) | `original_payment`, `store_credit`, `bank_transfer`, `upi` |
| `return.status` | `requested`, `approved`, `pickup_scheduled`, `in_transit`, `received`, `refunded`, `rejected` |
| `return.refundStatus` | `pending`, `processed` |
| `return.reason` | `defective`, `wrong_item`, `not_as_described`, `size_issue`, `changed_mind`, `other` |
| `review.status` | `pending`, `approved`, `rejected` |
| `review.source` | `customer`, `admin` |
| `lead.type` | `contact`, `newsletter` |
| `lead.status` | contact: `new`, `contacted`, `resolved`, `spam` · newsletter: `subscribed`, `unsubscribed` |
| `faq.placements[]` | `home`, `help`, `product` |
| `coupon.type` | `percentage`, `fixed` |
| `shippingMethod.rateType` | `flat`, `free`, `calculated` |
| `category.kind` | `products`, `rituals` |
| `walletTransaction.type` | `credit`, `debit` |
| `admin.role` | `super_admin` (only role in use) |

How the storefront turns the three order statuses into the one word a customer sees
(`src/utils/orderStatus.js`) — useful when you test:

```
fulfillmentStatus = returned                                   → "Returned"
fulfillmentStatus = cancelled OR paymentStatus ∈ {failed, refunded} → "Cancelled"
shippingStatus = delivered                                     → "Delivered"
shippingStatus = shipped                                       → "Shipped"
otherwise                                                      → "Processing"
```
