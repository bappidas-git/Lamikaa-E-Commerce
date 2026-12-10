# 05 — API Reference: Admin Panel

Base URL: `https://core.lamikanaturals.com/api/v1/admin`
All routes below require the **admin** Bearer token except `POST /admin/auth/login`.
A missing/invalid/expired admin token → `401` (the panel then returns to its login screen).
A **customer** token on an admin route → `401`.

Remember:

- Lists are **complete arrays** — no pagination. The admin tables search, filter, sort and page
  in the browser.
- Admin lists include inactive / draft / hidden rows.
- The panel shows whatever `message` you return in error responses for some screens and a
  generic line for others (doc 10 §2), so always send a clear `message`.
- The acting admin's display name for timelines is `"{firstName} {lastName}"` of the token's
  admin (fallback: their email). Never trust a name sent by the client.

---

## 1. Auth and dashboard

### `POST /admin/auth/login`

| | |
|---|---|
| Body | `{ "email": "admin@lamikanaturals.com", "password": "…" }` |
| Returns | `{ "admin": { "id": 1, "email": "…", "firstName": "Store", "lastName": "Admin", "role": "super_admin", "isActive": true, "createdAt": "…" }, "token": "…" }` |

`401` wrong credentials · `403` deactivated. Email compared lower-cased.
The panel stores `admin` in `sessionStorage` and uses `firstName` in its greeting.

### `POST /admin/auth/logout`

Revokes the current token. Returns `true`.

### `GET /admin/dashboard/stats`

Returns twelve numbers (all must be JSON numbers):

```json
{
  "totalProducts": 8, "totalOrders": 41, "totalRevenue": 15230, "totalUsers": 17,
  "pendingOrders": 3, "pendingReturns": 1, "lowStockProducts": 0, "activeCoupons": 2,
  "heroProducts": 8, "activeRituals": 3, "liveAnnouncements": 1, "priceOnLaunchProducts": 2
}
```

| Key | Definition |
|---|---|
| `totalProducts` | all products, drafts included |
| `totalOrders` | all orders |
| `totalRevenue` | `SUM(orders.total)` over all orders (this is how the mock computes it; cancelled orders are included) |
| `totalUsers` | all customers |
| `pendingOrders` | orders with `fulfillmentStatus = 'unfulfilled'` **OR** `paymentStatus = 'pending'` |
| `pendingReturns` | returns with `status NOT IN ('rejected','refunded')` **AND** `refundStatus NOT IN ('processed','completed')` |
| `lowStockProducts` | products with `stock <= COALESCE(NULLIF(lowStockThreshold,0), 10)` |
| `activeCoupons` | coupons with `isActive = true` |
| `heroProducts` | products with `heroOrder IS NOT NULL` |
| `activeRituals` | rituals with `isActive = true` |
| `liveAnnouncements` | announcements that are active, inside their `startsAt…endsAt` window, with non-blank `text` that contains **no** `{{TOKEN}}` (regex `\{\{[A-Z0-9_]+\}\}`) |
| `priceOnLaunchProducts` | products where `priceTBA = true`, or `price IS NULL` and no variant has a price |

The dashboard also calls `GET /admin/orders` (shows the 5 newest) and `GET /admin/products`
(shows the 5 lowest-stock).

---

## 2. Products

Admin product shape = the public shape (doc 04 §1.1) **plus `costPrice`**, and includes drafts.

### `GET /admin/products` → `Product[]` (all, ordered by `id`)
### `GET /admin/products/{id}` → `Product` · `404` if missing

### `POST /admin/products` → `Product` (`201`)
### `PUT /admin/products/{id}` → `Product`

The form sends the complete product. Editable fields:

```
name, shortName, slug, sku, brand, categoryId, categoryIds[], concerns[], ritualStep,
heroHeadline, heroSubtext, heroOrder, heroBackground, promise, shortDescription, description,
price, priceTBA, priceSource, comparePrice, costPrice, currency, size, stock,
lowStockThreshold, weight, dimensions, variants[], badges[], keyIngredients[], benefits[],
howToUse[], ingredientsList, packClaims[], fragranceNote, caution, suitableFor[], media[],
faqs[], tags[], relatedProductIds[], frequentlyBoughtTogetherIds[], featured, trending, hot,
isNew, isActive, metaTitle, metaDescription
```

Rules:

- **Required:** `name`, `slug`. Everything else optional.
- `slug` unique → otherwise `422` `That slug is already in use.`
- `price` may be `null`. `categoryId` may be `null`.
- The body also carries `id`, `images`, `image`, `rating`, `totalReviews`, `createdAt`,
  `updatedAt` (and on `PUT`, everything the list returned). **Ignore them** — never `422`, and
  never let a `PUT` overwrite `rating` / `totalReviews` with stale client values.
- After saving, **recompute `images` and `image` from `media`** (doc 03 §3.5).
- Normalise `categoryIds` to unique integers and make sure it contains `categoryId`.
- `PUT` is also used by the hero editor to change only `heroHeadline` / `heroSubtext`; it sends
  the full product spread with those two keys changed, so a normal full update handles it.
- Keys present in a `variants[]`, `media[]`, `keyIngredients[]`, `faqs[]` row that you do not
  recognise must be preserved.

### `DELETE /admin/products/{id}` → `true`

Hard delete. Cascade the product's cart lines, wishlist rows and reviews. Past orders are
unaffected (their lines are snapshots). `404` if it is already gone.

---

## 3. Catalogue vocabulary

All of the following use the same four routes — `GET` list, `POST`, `PUT /{id}`,
`DELETE /{id}` — and there is no single-record `GET`. `POST` returns the created record
(`201`), `PUT` the updated record, `DELETE` `true`.

### Categories — `/admin/categories`

Body fields: `name`*, `slug`* (unique), `displayName`, `description`, `image`, `heroImage`,
`kind` (`products`|`rituals`), `parentId` (number or `null`), `isActive`, `sortOrder`,
`showInMainMenu`, `menuOrder`.

- `GET` returns **all** categories (inactive too).
- `PUT`: reject (`422`) a `parentId` that is the category itself or one of its descendants.
- **`DELETE` must refuse while anything references the category** — `409`:
  - child categories (`parentId = id`), or
  - products with `categoryId = id` **or** `categoryIds[]` containing `id`.

  Message format (the panel prints it):
  `Cannot delete this category — 2 subcategories and 3 products still reference it. Reassign or remove them first.`
  (singular forms: `1 subcategory`, `1 product`, `references it`, `it first`.)
  Never cascade-delete products.
- Rituals pointing at a deleted category get `categoryId = null`.

### Concerns — `/admin/concerns`

Body: `slug`* (unique), `name`*, `order`.

- `PUT` may change the slug (the panel warns the admin first). Do not block it; do not rewrite
  products.
- `DELETE`: the panel already refuses when products use the concern; the API just deletes.

### Rituals — `/admin/rituals` (+ `PUT /admin/rituals/reorder`)

Body: `name`*, `slug`* (unique), `tagline`, `story`, `image`, `duration`, `categoryId`
(number or `null`), `steps[]`, `isActive`, `sortOrder`.

- `steps[]` rows: `{ order, productId, alternativeProductId?, note, frequency }`. Store as sent.
- `GET` returns inactive rituals too.

### Announcements — `/admin/announcements` (+ `PUT /admin/announcements/reorder`)

Body: `text`*, `link`, `isActive`, `sortOrder`, `startsAt` (ISO or `null`), `endsAt` (ISO or
`null`). `GET` returns every row.

### FAQs — `/admin/faqs` (+ `PUT /admin/faqs/reorder`)

Body: `question`*, `answer`, `group`, `placements[]`, `productIds[]`, `isActive`, `sortOrder`.
`group` defaults to `"general"` when absent.

### The three `reorder` endpoints

```
PUT /admin/rituals/reorder
PUT /admin/announcements/reorder
PUT /admin/faqs/reorder
Body:    { "order": [7, 3, 9, 1] }
Returns: true
```

`order` is the **complete** list of ids, top first. Set each row's `sortOrder` to its index in
the array (`0, 1, 2, …`). Ids not in the list keep their value. One transaction.

### Coupons — `/admin/coupons`

Body: `code`*, `description`, `type`* (`percentage`|`fixed`), `value`* (> 0), `minOrderAmount`,
`maxDiscount`, `usageLimit`, `perUserLimit`, `isActive`, `expiresAt` (ISO or `null`).

- Store `code` trimmed and **upper-cased**. Unique → duplicate is `422`
  `Coupon code "ABC" already exists`.
- `POST`: the body contains `usedCount: 0` — always start at 0 whatever is sent.
- `PUT`: the body contains the form fields only (no `usedCount`) — **keep the stored
  `usedCount`**. The acceptance test updates a coupon and expects `usedCount` to stay `0`, and
  a real coupon must not lose its redemption count on an edit.
- `GET` supports no filters; returns all.

### Shipping methods — `/admin/shipping-methods`

> Note the **hyphen**. The public route is `/shipping/methods`; the admin route is
> `/admin/shipping-methods`.

Body: `name`*, `carrier`, `description`, `rateType` (`flat`|`free`|`calculated`), `flatRate`,
`freeAbove` (number or `null`), `estimatedDays` (free text), `isActive`.
`GET` returns inactive methods too.

---

## 4. Hero, deals, content, settings (singleton documents)

### `GET /admin/hero/config` → the `heroConfig` document
### `PUT /admin/hero/config` → the saved document

**Replace** the whole document with the body (it carries `updatedAt` from the client; you may
overwrite that with server time). Opaque JSON — see doc 04 §3.

### `PUT /admin/hero/order`

```
Body:    { "order": [3, 1, 7, 2] }          // product ids, first slide first
Returns: true
```

In one transaction: for each listed product set `heroOrder` = position (1-based: `1, 2, 3 …`);
**for every product not in the list set `heroOrder = null`**. That second half is what removes
a product from the carousel and keeps the numbers unique.

When the admin presses "Save" in the hero editor the panel calls, in this order:
`PUT /admin/hero/config` → `PUT /admin/hero/order` → `PUT /admin/products/{id}` for each
product whose headline/subtext changed.

### `GET /admin/deals/config` → the `dealsConfig` document
### `PUT /admin/deals/config` → the saved document (**replace**)

### `GET /admin/content` → the whole `siteContent` document
### `PATCH /admin/content/{key}` → the updated section

`key` ∈ `about`, `whyLamikaa`, `impact`, `home`, `contact`, `policies`, `faqPage`.

**Shallow-merge the body into the stored section:**
`stored[key] = array_merge(stored[key] ?? [], body)`.
Top-level keys of the section that are not in the body must survive. Keys that are in the body
replace the stored value entirely (arrays such as `pillars` are replaced, not merged
item-by-item). Unknown `key` → `404`.

### `GET /admin/settings` → the whole `settings` document

Six sections: `store`, `shipping`, `payment`, `notifications`, `seo`, `social`.
Return `shipping.shiprocketPassword` as `""` always (never echo the secret).

### `PATCH /admin/settings/{section}` → the updated section (or the whole document)

`section` ∈ the six names above; anything else → `404`.

**Shallow-merge the body into the stored section** — the forms send only their own fields:

| Screen | Section | Body |
|---|---|---|
| Settings → General | `store` | `{ name, tagline, email, phone, address, currency, currencySymbol, taxRate, taxIncluded }` |
| Settings → General | `payment` | `{ codEnabled, codFee, codMinOrder, codMaxOrder }` |
| Settings → Social | `social` | `{ facebook, instagram, youtube, twitter, whatsapp }` (blank string = remove the icon) |
| Shipping → Shiprocket toggle | `shipping` | `{ shiprocketEnabled }` |
| Shipping → Shiprocket save | `shipping` | `{ shiprocketEnabled, shiprocketEmail, shiprocketPassword? }` |

- A missing `shiprocketPassword` means "keep the stored one".
- `store.timezone`, `store.logo`, `store.favicon` and the Razorpay/Stripe keys in `payment` are
  never sent by today's forms — the merge is what keeps them.
- Keep value types as sent (`taxRate` number, `taxIncluded` boolean, `codFee` number).
- Do not validate `store.email` / `phone` as real addresses: they may hold `{{TOKENS}}` or `""`.
- After a successful save the panel re-reads `GET /admin/settings`, and every open storefront
  tab re-reads `GET /settings` — if you cache the public settings, flush it here.

---

## 5. Orders

Admin `Order` = the customer shape (doc 04 §1.5) plus two computed keys:

```json
"customerEmail": "asha@example.com",
"customerName": "Asha Das"
```

taken from the order's user (`null` if the user no longer exists). The orders table searches on
them.

### `GET /admin/orders` → `Order[]`

All orders. Optional exact-match filter **`userId`** (the Users screen calls
`GET /admin/orders?userId=12`). Order by `id` or newest first — the screens sort themselves.

### `GET /admin/orders/{id}` → `Order`

### `PATCH /admin/orders/{id}` → `Order`

Partial update with an optional timeline entry:

```json
{
  "fulfillmentStatus": "fulfilled",
  "shippingStatus": "shipped",
  "trackingNumber": "LK123456",
  "trackingUrl": "https://track.courier.com/LK123456",
  "notes": "",
  "event": { "action": "Fulfilled & shipped", "note": "Tracking LK123456 · tracking link added" }
}
```

Updatable keys: `fulfillmentStatus`, `shippingStatus`, `paymentStatus`, `trackingNumber`,
`trackingUrl`, `notes`, `deliveredAt`, `shippingAddress`.

- If `event` is present (not `null`), append
  `{ at: now, by: <admin name>, action: event.action, note: event.note }` to `statusHistory`
  (omit `note` when blank).
- **When `paymentStatus` is in the body, mirror it onto the order's payment row:**
  `paid` → payment `captured`; `failed` → payment `failed`. Skip if the payment is already
  `refunded`, `partially_refunded` or `refund_pending`. This is the daily COD workflow ("Mark as
  paid" after delivery) — without it the Payments screen keeps showing the cash as pending.
- `shippingStatus: "delivered"` arrives together with `deliveredAt` (client clock). Prefer the
  server time for `deliveredAt`. The 7-day return window is counted from it.

The calls the Orders screen makes:

| Button | Body (without `event`) |
|---|---|
| Fulfil / update tracking | `fulfillmentStatus`, `shippingStatus`, `trackingNumber`, `trackingUrl`, `notes` |
| Mark delivered | `shippingStatus: "delivered"`, `deliveredAt`, `notes` |
| Mark as paid / change payment status | `paymentStatus`, `notes` |
| Edit address | `shippingAddress` (whole object) |

### `POST /admin/orders/{id}/cancel` → `Order`

```json
{
  "reason": "Customer asked to cancel",
  "restock": true,
  "refund": { "method": "original_payment", "amount": 390, "reference": "UTR123" },
  "voidPayment": true,
  "recall": { "trackingNumber": "RTO123", "trackingUrl": "https://…", "carrier": "Delhivery" }
}
```

Only `reason` is always present. `refund`, `voidPayment` and `recall` are each optional; `refund`
and `voidPayment` are never sent together. Full cascade: doc 06 §5.
`409`/`422` if the order is already cancelled or returned, or is delivered (a delivered order
goes through Returns).

### Refund lifecycle on an order

Refunds are **two-step**: the admin *initiates* a refund, the money travels for a few days, then
the admin *completes* it (or marks it *failed*). Doc 06 §6 has the cascade for each step.

#### `POST /admin/orders/{id}/refund/initiate` → `Order`

```json
{ "amount": 150, "method": "original_payment", "reason": "Damaged item", "reference": null }
```

`method` ∈ `original_payment`, `bank_transfer`, `upi`, `store_credit`. `amount` > 0 and not
more than the payment still holds (`payment.amount − payment.refundAmount`) → else `422`.

#### `POST /admin/orders/{id}/refund/complete` → `Order`

Body `{}`. Settles the order's `pendingRefund`. `422` if there is none.

#### `POST /admin/orders/{id}/refund/fail` → `Order`

Body `{ "note": "Bank rejected the transfer" }` (optional). `422` if there is no pending refund.

---

## 6. Returns

### `GET /admin/returns` → `Return[]` (all)
### `GET /admin/returns/{id}` → `Return`

### `POST /admin/returns` → `Return` (`201`)

Created by the admin from an order number ("New Return"):

```json
{
  "orderId": 41, "orderNumber": "ORD-20261202-7K3Q", "userId": 12,
  "items": [ { "productId": 1, "variantId": null, "name": "Black Rice Face Wash", "sku": "LK-BR-FW-001",
               "price": 390, "quantity": 1, "subtotal": 390 } ],
  "reason": "defective", "reasonDetails": "…",
  "refundAmount": 390, "refundMethod": "original_payment"
}
```

Same record as a customer-raised return (doc 04 §11) except the first timeline entry is
`{ by: <admin name>, action: "Return created", note: "Reason: defective" }` and
`refundMethod` may be any of the four methods.

### `PATCH /admin/returns/{id}` → `Return`

```json
{
  "status": "refunded",
  "refundStatus": "processed",
  "deductionAmount": 0,
  "refundMethod": "store_credit",
  "notes": "",
  "event":   { "action": "Refund processed (₹390)", "note": "" },
  "restock": true
}
```

- All keys optional except that something must change. Updatable: `status`, `refundStatus`,
  `refundMethod`, `deductionAmount`, `notes`, `rejectReason`, `returnTrackingNumber`,
  `returnTrackingUrl`, `returnCarrier`, `pickupScheduledAt`.
- `event` (may be `null`) → append to the return's `statusHistory` with the admin's name.
- `restock` (boolean, default `false`).
- **When the result is `status = "refunded"` or the body has `refundStatus = "processed"`,
  run the refund cascade** (doc 06 §7.3): book the refund on the payment, update the order,
  write the refund-ledger row, credit the wallet for store-credit refunds, and — if
  `restock` is true — put the items back in stock and set `restocked = true`.
  Make it idempotent: a second identical call must not refund twice.

The calls the Returns screen makes:

| Button | Body |
|---|---|
| Approve | `{ status: "approved", notes }`, event "Return approved" |
| Schedule pickup | `{ status: "pickup_scheduled", returnTrackingNumber, returnTrackingUrl, returnCarrier, pickupScheduledAt }`, event "Return pickup scheduled" |
| In transit | `{ status: "in_transit" }`, event "Return in transit" |
| Mark received | `{ status: "received", notes }`, event "Items received" |
| Reject | `{ status: "rejected", rejectReason, notes }`, event "Return rejected" |
| Process refund | `{ status: "refunded", refundStatus: "processed", deductionAmount, refundMethod, notes }`, event "Refund processed (…)", `restock` |

---

## 7. Payments and refunds

### Payment shape

```json
{ "id": 40, "orderId": 41, "orderNumber": "ORD-20261202-7K3Q", "userId": 12,
  "amount": 390, "currency": "INR", "paymentMethod": "cod", "gateway": "cod",
  "transactionId": null, "gatewayOrderId": null, "status": "pending",
  "storeCreditApplied": 0, "gatewayResponse": {},
  "pendingRefund": null, "refundAmount": 0, "refundReason": "",
  "refunds": [ { "id": "ref_mu18ywutlfj9", "amount": 150, "reason": "Damaged item", "at": "…", "by": "Store Admin" } ],
  "createdAt": "…", "updatedAt": "…" }
```

### Refund-ledger shape

```json
{ "id": 6, "refundNumber": "REF-20261003-H2J1", "type": "return_refund",
  "orderId": 2, "orderNumber": "ORD-20260904-0002", "returnId": 3, "returnNumber": "RET-20261003-XULK",
  "paymentId": 2, "amount": 349, "method": "original_payment", "reason": "Return RET-20261003-XULK",
  "reference": null, "status": "completed", "couponRestored": false,
  "initiatedAt": "…", "settledAt": "…", "by": "Store Admin", "createdAt": "…", "updatedAt": "…" }
```

### `GET /admin/payments` → `Payment[]`

All payments. Optional exact-match filter **`orderId`** (`GET /admin/payments?orderId=41` is
called by the order dialog and expects the order's payment as the first element).

### `GET /admin/payments/{id}` → `Payment`

### `GET /admin/refunds` → `Refund[]`

All ledger rows. Optional exact-match filters `orderId`, `status`.

### `POST /admin/payments/{paymentId}/refund` → the updated `Payment`

```json
{ "amount": 100, "reason": "Goodwill" }
```

A direct, immediately-settled refund from the Payments screen. `amount` must be > 0 and
≤ `payment.amount − payment.refundAmount`, else **`422`**
`Refund exceeds the remaining ₹290`. Cascade: doc 06 §6.4.

---

## 8. Reviews

### `GET /admin/reviews` → `Review[]` (all statuses, all sources, sample rows included)

### `POST /admin/reviews` → `Review` (`201`)

An admin-written review / testimonial:

```json
{ "productId": 1, "userName": "Asha D.", "rating": 5, "title": "…", "body": "…",
  "status": "approved", "isVerifiedPurchase": false, "featured": true,
  "avatar": "https://… or data:image/…", "photos": ["https://… or data:image/…"] }
```

Server sets `userId = null`, `source = "admin"`, `helpfulCount = 0`. `status` defaults to
`approved` when absent. Then recompute the product rating.

### `PATCH /admin/reviews/{id}` → `Review`

Partial. Used three ways:

- `{ "status": "approved" }` / `{ "status": "rejected" }` — moderation
- `{ "featured": true }` — pin to the testimonials band
- the full edit form (`productId`, `userName`, `rating`, `title`, `body`, `status`,
  `isVerifiedPurchase`, `featured`, `avatar`, `photos`)

Preserve `isSample`, `source`, `userId`. Recompute the rating of the product (and of the
previous product if `productId` changed).

### `DELETE /admin/reviews/{id}` → `true` — then recompute the product rating.

---

## 9. Users (customers)

### `GET /admin/users` → `User[]` — all customers, **never** with `password`
### `GET /admin/users/{id}` → `User`

### `PATCH /admin/users/{id}` → `User`

Today's only use is `{ "isActive": false }` / `{ "isActive": true }`.

- On deactivation, delete all of that user's tokens.
- A deactivated user's next `POST /auth/login` → `403` with a message containing
  "deactivated".
- Do not let this endpoint change `email`, `password` or `storeCredit`.

The Users screen also calls `GET /admin/orders?userId={id}` to show a customer's orders.

---

## 10. Leads

### `GET /admin/leads` → `Lead[]` (contact and newsletter, all)
### `GET /admin/leads/{id}` → `Lead` · `404` after deletion
### `PATCH /admin/leads/{id}` → `Lead` — body `{ "status": "contacted", "notes": "Called back" }`
### `DELETE /admin/leads/{id}` → `true`

The admin header polls `GET /admin/orders` and `GET /admin/leads` to build its notification
bell (orders with `fulfillmentStatus = "unfulfilled"`, leads with `status = "new"`).

---

## 11. Shiprocket (optional — not required for launch)

```
POST /admin/shipping/shiprocket/order            body { "orderId": 41 }
GET  /admin/shipping/shiprocket/track/{tracking}
```

These two calls exist in the API layer but **no screen uses them today** — tracking numbers are
typed in by hand. Until the integration is built, answer both with
`501 { "success": false, "message": "Shiprocket integration is not enabled." }`.
The acceptance test only checks that they respond with a status ≥ 400.
