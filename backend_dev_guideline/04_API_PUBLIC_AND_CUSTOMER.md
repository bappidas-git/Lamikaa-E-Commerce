# 04 — API Reference: Storefront and Customer

Base URL: `https://core.lamikanaturals.com/api/v1`
Every response uses the envelope from doc 01 §3. Below, **"Returns"** always means the content of
`data`.

Legend — **Auth**: `public` = no token needed (a customer token may be present; ignore it) ·
`customer` = customer Bearer token required, otherwise `401`.

---

## 1. Data shapes

### 1.1 Product (public)

```json
{
  "id": 1,
  "slug": "black-rice-face-wash",
  "name": "Black Rice Face Wash",
  "shortName": "Face Wash",
  "sku": "LK-BR-FW-001",
  "brand": "LAMIKAA Naturals",
  "categoryId": 1,
  "categoryIds": [1, 3],
  "concerns": ["cleansing", "brightening"],
  "ritualStep": { "order": 1, "label": "Cleanse", "frequency": "Morning and evening" },
  "heroHeadline": "Ancient Wisdom, Modern Beauty.",
  "heroSubtext": "A gentle black rice cleanse…",
  "heroOrder": 1,
  "heroBackground": null,
  "promise": "A gentle daily cleanse…",
  "shortDescription": "A gentle daily cleanse…",
  "description": "Enriched with black rice…",
  "price": 390,
  "priceSource": "packaging-mrp",
  "priceTBA": false,
  "comparePrice": 0,
  "currency": "INR",
  "size": "200 ml",
  "stock": 103,
  "lowStockThreshold": 10,
  "weight": 0,
  "dimensions": null,
  "variants": [],
  "badges": ["Farmer to Consumer", "100% Organic", "Cruelty Free"],
  "keyIngredients": [{ "name": "Black Rice", "benefit": "antioxidant-rich…" }],
  "benefits": ["Deeply cleanses", "…"],
  "howToUse": ["Apply on wet face.", "…"],
  "ingredientsList": "Aqua, Black Rice Extract, …",
  "packClaims": ["Enriched with Anti-Ageing Antioxidants", "…"],
  "fragranceNote": "Mild sandalwood fragrance",
  "caution": "For external use only…",
  "suitableFor": ["All skin types — patch test recommended"],
  "media": [
    { "type": "image", "url": "https://res.cloudinary.com/…/final.png", "alt": "…", "primary": true },
    { "type": "image", "url": "https://res.cloudinary.com/…/2.png", "alt": "…", "placeholder": true },
    { "type": "video", "url": "https://…/clip.mp4", "poster": "https://…/final.png", "title": "…" }
  ],
  "images": ["https://res.cloudinary.com/…/final.png", "https://res.cloudinary.com/…/2.png"],
  "image": "https://res.cloudinary.com/…/final.png",
  "faqs": [{ "q": "How often should I use the face wash?", "a": "Morning and evening…" }],
  "tags": ["black rice", "face wash"],
  "relatedProductIds": [5, 7, 8],
  "frequentlyBoughtTogetherIds": [5, 8],
  "featured": true, "trending": false, "hot": false, "isNew": true, "isActive": true,
  "rating": 0, "totalReviews": 0,
  "metaTitle": "Black Rice Face Wash · LAMIKAA NATURALS",
  "metaDescription": "…",
  "createdAt": "2026-09-06T00:00:00.000000Z",
  "updatedAt": "2026-09-14T13:04:30.000000Z"
}
```

- A product with no price: `"price": null, "priceTBA": true`.
- `priceTBA` may be `true` even when a price is stored (the merchant is holding the listing
  back). Return both as stored.
- **`costPrice` is not present** on public routes. The admin shape (doc 05) adds it.
- The acceptance test asserts, for every product, that `images` equals "the primary image URL
  followed by the other image URLs of `media`".

### 1.2 Category

```json
{ "id": 1, "slug": "face-care", "name": "Face Care", "displayName": "Face Care",
  "description": "Cleanse, refresh, treat and moisturise…",
  "image": "https://…/tile.png", "heroImage": "https://…/hero.png",
  "kind": "products", "parentId": null, "isActive": true,
  "sortOrder": 1, "showInMainMenu": true, "menuOrder": 1,
  "createdAt": "…", "updatedAt": "…" }
```

### 1.3 Concern · Ritual · Announcement · FAQ · Shipping method · Coupon

```json
{ "id": 1, "slug": "cleansing", "name": "Cleansing", "order": 1 }

{ "id": 1, "slug": "morning-glow", "name": "The Morning Glow Ritual",
  "tagline": "Clear, refreshed, quietly radiant.", "story": "Four unhurried steps…",
  "image": "https://…/morning.png", "duration": "About five minutes", "categoryId": 7,
  "steps": [ { "order": 1, "productId": 1, "note": "Begin with a clean slate", "frequency": "Morning and evening" },
             { "order": 2, "productId": 2, "alternativeProductId": 3, "note": "…", "frequency": "…" } ],
  "isActive": true, "sortOrder": 1, "createdAt": "…", "updatedAt": "…" }

{ "id": 1, "text": "Farmer-owned. Assam-grown.", "link": "", "isActive": true,
  "sortOrder": 0, "startsAt": null, "endsAt": null, "createdAt": "…", "updatedAt": "…" }

{ "id": 1, "question": "Who owns LAMIKAA Naturals?", "answer": "…", "group": "brand",
  "placements": ["home", "help", "product"], "productIds": [], "isActive": true,
  "sortOrder": 0, "createdAt": "…", "updatedAt": "…" }

{ "id": 1, "name": "Standard Delivery", "carrier": "", "description": "…", "rateType": "flat",
  "flatRate": 0, "freeAbove": null, "estimatedDays": "", "isActive": true, "createdAt": "…" }

{ "id": 1, "code": "SAMPLE10", "description": "…", "type": "percentage", "value": 10,
  "minOrderAmount": 0, "maxDiscount": 100, "usageLimit": 1000, "usedCount": 0,
  "perUserLimit": null, "isActive": true, "expiresAt": "2027-12-31T23:59:59.000000Z",
  "createdAt": "…", "updatedAt": "…" }
```

### 1.4 User (customer)

```json
{ "id": 12, "email": "asha@example.com", "firstName": "Asha", "lastName": "Das",
  "phone": "+919876543210", "avatar": null,
  "addresses": [ { "id": "addr-mf3k2x", "label": "Home", "firstName": "Asha", "lastName": "Das",
                   "phone": "+919876543210", "addressLine1": "…", "addressLine2": "",
                   "city": "Guwahati", "state": "Assam", "postalCode": "781001",
                   "country": "India", "isDefault": true } ],
  "isActive": true, "storeCredit": 0,
  "createdAt": "…", "updatedAt": "…" }
```

Never includes `password`.

### 1.5 Order

```json
{
  "id": 41,
  "orderNumber": "ORD-20261202-7K3Q",
  "userId": 12,
  "items": [ { "productId": 1, "variantId": null, "name": "Black Rice Face Wash",
               "image": "https://…/final.png", "sku": "LK-BR-FW-001",
               "price": 390, "quantity": 1, "subtotal": 390 } ],
  "shippingAddress": { "firstName": "Asha", "lastName": "Das", "phone": "+919876543210",
                       "addressLine1": "…", "addressLine2": "", "city": "Guwahati",
                       "state": "Assam", "postalCode": "781001", "country": "India" },
  "billingAddress":  { "…same shape…" },
  "subtotal": 390, "discountAmount": 0, "couponCode": null, "couponRestored": false,
  "shippingAmount": 0, "taxAmount": 0, "codFee": 0, "total": 390,
  "storeCreditUsed": 0, "amountPayable": 390,
  "paymentMethod": "cod", "paymentStatus": "pending",
  "fulfillmentStatus": "unfulfilled", "shippingStatus": "pending",
  "trackingNumber": null, "trackingUrl": null, "shiprocketOrderId": null,
  "notes": "",
  "statusHistory": [ { "at": "2026-12-02T13:30:00.000000Z", "by": "Customer", "action": "Order placed" } ],
  "deliveredAt": null, "cancelledAt": null, "cancelReason": null, "recall": null,
  "refundStatus": null, "refundMethod": null, "pendingRefund": null,
  "refundedAmount": 0, "refundCompletedAt": null,
  "createdAt": "2026-12-02T13:30:00.000000Z", "updatedAt": "2026-12-02T13:30:00.000000Z"
}
```

### 1.6 Return · Review · Wallet transaction · Lead

```json
{ "id": 3, "returnNumber": "RET-20261003-XULK", "orderId": 2, "orderNumber": "ORD-20260904-0002",
  "userId": 1,
  "items": [ { "productId": 6, "variantId": null, "name": "Black Rice Exfoliating Face Scrub",
               "sku": "LK-BR-SC-006", "price": 349, "quantity": 1, "subtotal": 349, "image": "https://…" } ],
  "reason": "defective", "reasonDetails": "Cap arrived cracked",
  "status": "requested", "refundStatus": "pending", "refundMethod": "original_payment",
  "refundAmount": 349, "deductionAmount": 0, "restocked": false,
  "returnTrackingNumber": null, "returnTrackingUrl": null, "returnCarrier": null,
  "pickupScheduledAt": null, "rejectReason": null, "images": [], "notes": "",
  "statusHistory": [ { "at": "…", "by": "Customer", "action": "Return requested", "note": "Reason: defective" } ],
  "createdAt": "…", "updatedAt": "…" }

{ "id": 9, "productId": 1, "userId": 12, "userName": "Asha D.", "rating": 5,
  "title": "Gentle and fresh", "body": "…", "status": "approved", "source": "customer",
  "isSample": false, "isVerifiedPurchase": true, "featured": false, "helpfulCount": 0,
  "avatar": "https://core.lamikanaturals.com/storage/reviews/a1b2.jpg",
  "photos": ["https://core.lamikanaturals.com/storage/reviews/c3d4.jpg"],
  "orderId": 41, "orderNumber": "ORD-20261202-7K3Q", "createdAt": "…", "updatedAt": "…" }

{ "id": 2, "userId": 3, "type": "credit", "amount": 390,
  "reason": "Refund for order ORD-MTWV5I8V-O93P",
  "orderId": 4, "orderNumber": "ORD-MTWV5I8V-O93P", "refundId": null, "refundNumber": null,
  "balanceBefore": 0, "balanceAfter": 390, "createdAt": "…" }

{ "id": 1, "type": "contact", "name": "Asha Das", "email": "asha@example.com", "phone": "",
  "orderNumber": "", "category": "product", "subject": "Ingredient question", "message": "…",
  "status": "new", "notes": "", "createdAt": "…", "updatedAt": "…" }
```

---

## 2. Catalogue (public)

### `GET /products`

| | |
|---|---|
| Auth | public |
| Query | none, **or** `search=<text>`, **or** `concern=<slug>` |
| Returns | `Product[]` — active products only, ordered by `id` ascending |

- No query → the whole active catalogue. This is the most-called endpoint on the site: the
  home page, shop, search overlay, rituals pages, related-products rails and the testimonials
  band all read it and filter in the browser.
- `concern=<slug>` → products whose `concerns[]` contains that slug.
- `search=<text>` → case-insensitive match in, at minimum: `name`, `shortName`, `tags[]`,
  `concerns[]`, `keyIngredients[].name`, `benefits[]`, `description`. (A simple
  `LIKE %text%` over those columns, JSON columns cast to text, is sufficient.) Ranking is done in
  the browser.

### `GET /products/{id}`

Public. Returns one `Product`. `404` when the id does not exist **or the product is a draft**
(`isActive = false`).

### `GET /products/slug/{slug}`

Public. Same as above, by slug. `404` for unknown or draft.
The product page tries the slug first and falls back to the id (old links), and treats a `404`
as "not found" — any other error shows a "try again" panel.

### `GET /products/featured?limit=10` · `GET /products/trending?limit=10`

Public. Active products with `featured = true` (or `trending = true`), at most `limit` rows
(default 10), ordered by `id`.

### `GET /products/hero`

Public. Active products with `heroOrder != null`, ordered by `heroOrder` ascending. These are
the slides of the home-page hero carousel.

### `GET /products/category/{categoryId}`

Public. Active products whose primary `categoryId` equals the id **or** whose `categoryIds[]`
contains it.

### `GET /products/category/slug/{slug}`

Public. Returns

```json
{ "category": { …Category… }, "products": [ …Product… ] }
```

Membership: let `scope` = the category's own id **plus the ids of all its descendants**
(children, grandchildren, by `parentId`). A product belongs when its `categoryId` is in `scope`
or any of its `categoryIds[]` is in `scope`. So the parent "Face Care" page also lists what is
filed under its sub-categories. Active products only. `404` for an unknown slug.

### `GET /products/{productId}/reviews?includeSample=0|1`

Public. `Review[]` for that product with `status = approved`, newest first.

- `includeSample=0` (what the storefront sends) → exclude rows with `isSample = true`.
- `includeSample=1` → include them.
- Parameter missing → treat as `0`.

### `GET /categories`

Public. Active categories ordered by `sortOrder`. Includes sub-categories (`parentId` set) and
ritual collections (`kind = "rituals"`); the menus build their tree in the browser.

### `GET /categories/{id}` · `GET /categories/slug/{slug}`

Public. One `Category`. `404` when it does not exist.

### `GET /concerns`

Public. All concerns ordered by `order`.

### `GET /rituals`

Public. Active rituals ordered by `sortOrder`.

### `GET /rituals/slug/{slug}`

Public. One active `Ritual`.

> **Unknown slug → `200` with `"data": null`** (not `404`). The ritual page shows its
> "not found" state for a `null` and a "something went wrong, try again" panel for any HTTP
> error. Returning `null` reproduces the localhost behaviour.

---

## 3. Content and configuration (public)

### `GET /content`

Public. The whole site-content document — one object keyed by section:

```json
{
  "about":      { "heroImage": "", "image2": "", "eyebrow": "", "title": "", "lede": "", "body": "", "ctaLabel": "", "ctaTo": "" },
  "whyLamikaa": { "heroImage": "", "eyebrow": "", "title": "", "body": "",
                  "pillars": [ { "key": "indigenous-knowledge", "title": "", "text": "", "icon": "mdi:leaf" } ],
                  "difference": "", "vision": "" },
  "impact":     { "eyebrow": "", "title": "", "intro": "",
                  "items": [ { "key": "", "title": "", "image": "", "points": [""], "body": "" } ] },
  "home":       { "aboutTeaser":  { "eyebrow": "", "title": "", "text": "", "image": "", "ctaLabel": "", "ctaTo": "" },
                  "whyBlackRice": { "eyebrow": "", "title": "", "points": [""], "image": "" },
                  "fullPageCta":  { "lines": [""], "primaryLabel": "", "primaryTo": "", "secondaryLabel": "", "secondaryTo": "", "image": "" } },
  "contact":    { "eyebrow": "", "title": "", "lede": "", "hoursNote": "" },
  "policies":   { "privacy": { "title": "", "updatedAt": "", "body": "" }, "terms": { "title": "", "body": "" },
                  "shippingReturns": { "title": "", "body": "" }, "cookies": { "title": "", "body": "" } },
  "faqPage":    { "eyebrow": "", "title": "", "groups": [ { "key": "brand", "label": "The farmer-owned brand" } ] }
}
```

The long text fields use a small markdown-like syntax (`## heading`, `- item`, `**bold**`,
`::callout Title … ::`). It is plain text to you — store and return it byte-for-byte, including
line breaks.

This is the `siteContent` row of `site_documents`. Return it exactly as stored.

### `GET /content/{key}`

Public. One section (`about`, `whyLamikaa`, `impact`, `home`, `contact`, `policies`, `faqPage`).
Unknown key → `200` with `"data": null`.

### `GET /announcements`

Public. Rows that are showing **right now**: `isActive = true` AND (`startsAt` is null or
≤ now) AND (`endsAt` is null or ≥ now), ordered by `sortOrder`.

### `GET /hero/config`

Public. The `heroConfig` document, as stored:

```json
{
  "enabled": true, "source": "products", "autoplay": true, "intervalMs": 6500,
  "transition": "fade", "pauseOnHover": true,
  "showControls": true, "showCounter": true, "showProgress": true, "showArrows": true, "showPause": true,
  "theme": "light", "height": "standard", "eyebrowLabel": "Black Rice Ritual", "showEyebrow": true,
  "layout": { "preset": "text-left", "align": "auto", "vertical": "center", "panel": "auto",
              "panelStrength": 0, "mediaScale": { "desktop": 100, "tablet": 100, "mobile": 100 },
              "showCopy": true, "showMedia": true, "showActions": true, "theme": "inherit" },
  "background": { "url": "https://…", "mobileUrl": "https://…", "videoUrl": "", "mobileVideoUrl": "",
                  "position": "center", "overlay": 20, "blur": 0, "showContent": true },
  "slides": [
    { "id": "product-1", "kind": "product", "productId": 1, "enabled": true, "label": "", "eyebrow": "",
      "headline": "", "subtext": "", "badges": [],
      "media": { "url": "", "mobileUrl": "", "alt": "" },
      "primaryCta": { "label": "", "href": "" }, "secondaryCta": { "label": "", "href": "" },
      "background": { "url": "https://…", "mobileUrl": "", "videoUrl": "https://res.cloudinary.com/…/video/upload/…/clip.mp4",
                      "mobileVideoUrl": "", "position": "center", "overlay": 55, "blur": 0, "showContent": true },
      "layout": { "theme": "dark" }, "theme": "inherit" },
    { "id": "hs-mu168lak-1", "kind": "custom", "productId": null, "enabled": true, "label": "Poster 1", "…": "…" }
  ],
  "updatedAt": "2026-09-29T07:34:55.212Z"
}
```

A `background` may carry a video as well as (or instead of) a picture: `videoUrl` and
`mobileVideoUrl` are plain link strings, `""` when unset, and older records simply lack them.
The storefront decides what can play; the server stores the strings as sent.

**Treat this document as opaque.** The admin's hero editor owns its structure and sends the
whole object on save. Do not validate inner keys, do not drop unknown keys, keep `null`s as
`null`. If the record does not exist yet return `{}` (the storefront falls back to built-in
defaults) — but the acceptance test expects `enabled` and `autoplay` to be booleans, so seed it
(doc 07).

### `GET /faqs`

Public. **All FAQ rows, including inactive ones**, ordered by `sortOrder`.

> Do not filter by `isActive` here. The storefront filters itself — and if this endpoint ever
> returns an **empty array**, the storefront assumes "FAQs were never configured" and shows a
> built-in default set. An admin who hides every FAQ must get an empty FAQ block, which only
> works when the hidden rows are still returned.

### `GET /settings`

Public. The storefront's view of the `settings` document:

```json
{
  "store":   { "name": "LAMIKAA NATURALS", "tagline": "Indigenous Wisdom. Modern Beauty. Shared Prosperity.",
               "email": "care@lamikanaturals.com", "phone": "+91 …", "address": "…",
               "currency": "INR", "currencySymbol": "₹", "timezone": "Asia/Kolkata",
               "logo": null, "favicon": null, "taxRate": 0, "taxIncluded": true },
  "payment": { "razorpayEnabled": false, "razorpayKeyId": "", "stripeEnabled": false, "stripePublishableKey": "",
               "codEnabled": true, "codFee": 0, "codMinOrder": 0, "codMaxOrder": 0 },
  "seo":     { "metaTitle": "…", "metaDescription": "…", "googleAnalyticsId": "", "facebookPixelId": "" },
  "social":  { "facebook": "", "instagram": "", "twitter": "", "youtube": "", "whatsapp": "" }
}
```

- Return `store`, `payment`, `seo`, `social`. **Omit** `notifications` and `shipping` (the
  latter holds Shiprocket credentials). Never expose a gateway *secret* here; `razorpayKeyId`
  and `stripePublishableKey` are public keys and may stay.
- `store.taxRate` must be a number, `store.taxIncluded` and `payment.codEnabled` booleans.
- `payment.codMaxOrder: 0` means **no maximum**.
- This is fetched on every page load and again whenever the browser tab regains focus. Keep it
  fast (cache it).

### `GET /shipping/methods`

Public. Active shipping methods, ordered by `id`. At least one active method must exist or
checkout cannot proceed past the shipping step.

### `GET /deals/config`

Public. The `dealsConfig` document:

```json
{ "enabled": false,
  "hero":  { "tag": "Offers", "title": "Offers", "subtitle": "Launch offers will appear here." },
  "timer": { "enabled": true, "endAt": "", "onExpiry": "endOfDay" },
  "featuredCouponIds": [], "dealOfTheDayIds": [], "featuredProductIds": [],
  "updatedAt": "…" }
```

`enabled` must be a boolean. `timer.endAt` is an ISO string or `""`. Opaque otherwise.

### `GET /coupons`

Public. Coupons that can be advertised on the Special Offers page: `isActive = true` and not
expired. (The page itself also hides exhausted ones.) Full `Coupon` shape.

### `GET /reviews/testimonials?limit=60&includeSample=0|1`

Public. Approved reviews across **all** products, newest first, at most `limit` rows (default
60, cap it at 200). Same `includeSample` rule as product reviews. Each row must include
`avatar`, `photos` and `featured`. This feeds the "What our customers say" band that sits on
most pages — it must never error; on failure the band simply disappears.

---

## 4. Coupon validation and leads (public)

### `POST /coupons/validate`

| | |
|---|---|
| Auth | public; if a customer token is present, use it for the per-user limit |
| Body | `{ "code": "sample10", "orderAmount": 780, "userId": 12 }` — ignore `userId`, use the token |
| Returns | the **`Coupon` object itself** (not `{ valid: true, coupon }`) |

The storefront keeps the returned object as the applied coupon and reads `code`, `type`,
`value`, `maxDiscount`, `minOrderAmount` from it to compute the discount.

Checks, in this order (first failure wins) — all `422` except the first, which may be `404`:

| # | Condition | `message` |
|---|---|---|
| 1 | no active coupon with that code (compare trimmed, case-insensitive) | `Invalid coupon code` |
| 2 | `expiresAt` in the past | `Coupon has expired` |
| 3 | `usageLimit` set (> 0) and `usedCount >= usageLimit` | `Coupon usage limit reached` |
| 4 | customer known, `perUserLimit` set (> 0), and the customer's redemptions `>= perUserLimit` | `You have already used this coupon` (limit 1) / `You have already used this coupon N times` |
| 5 | `orderAmount < minOrderAmount` | `Minimum order amount is ₹500` |

"The customer's redemptions" = number of that customer's orders with this `couponCode` where
`couponRestored = false` (a fully cancelled/returned order gives the redemption back).

This endpoint only *checks*. Nothing is counted until the order is placed (doc 06 §4).
It is called when the customer presses Apply, and again automatically on every page load while a
coupon is held in the cart.

### `POST /leads/contact`

| | |
|---|---|
| Auth | public |
| Body | `{ "name": "Asha Das", "email": "asha@example.com", "phone": "", "orderNumber": "", "category": "general", "subject": "…", "message": "…" }` |
| Returns | `Lead` with `type: "contact"`, `status: "new"`, `notes: ""` — `201` |

Required: `name`, `email` (valid format), `subject`, `message`. `phone`, `orderNumber`,
`category` optional (store what is sent, `""` included).

### `POST /leads/newsletter`

| | |
|---|---|
| Auth | public |
| Body | `{ "email": "asha@example.com" }` |
| Returns | `Lead` with `type: "newsletter"`, `status: "subscribed"`, and `name`, `phone`, `orderNumber`, `category`, `subject`, `message` all `null`, `notes: ""` |

If that email is already subscribed, return the existing row with `200` (do not create a
duplicate, do not error — the form shows a success message either way). If it was
`unsubscribed`, set it back to `subscribed`.

---

## 5. Customer authentication

### `POST /auth/register`

| | |
|---|---|
| Auth | public |
| Body | `{ "firstName": "Asha", "lastName": "Das", "email": "Asha@Example.com", "phone": "+919876543210", "password": "secret1", "password_confirmation": "secret1" }` |
| Returns | `{ "user": User }` — `201` |

- `firstName`, `lastName`, `email`, `password` (min 6, confirmed) required. `phone` may be `""`.
- Lower-case the email before the uniqueness check and before saving.
- Duplicate email → `422`, message e.g. `An account with this email already exists. Please log in instead.` (must contain the word "email").
- New user: `isActive: true`, `addresses: []`, `avatar: null`, `storeCredit: 0`.
- The UI then asks the customer to log in; no token is needed in this response.

### `POST /auth/login`

| | |
|---|---|
| Auth | public |
| Body | `{ "email": "asha@example.com", "password": "secret1", "remember": false }` |
| Returns | `{ "user": User, "token": "12\|Xy…" }` |

Errors: `401` wrong credentials · `403` deactivated (doc 02 §4).
`remember` only affects token lifetime.

### `POST /auth/logout`

Customer. Revokes the current token. Returns `true`.

### `GET /auth/user`

Customer. Returns the `User`.

### `PUT /auth/user`

| | |
|---|---|
| Auth | customer |
| Body | **any subset** of `firstName`, `lastName`, `phone`, `avatar`, `addresses` |
| Returns | the updated `User` |

⚠ **Merge, do not replace.** The profile page sends `{ firstName, lastName, phone }`; the
address book sends `{ "addresses": [ …the whole list… ] }`. A field that is not in the body must
keep its value. `addresses`, when present, replaces the whole array as sent. Ignore `email`,
`password`, `storeCredit`, `isActive`, `id` if they appear.

### `PUT /auth/password`

| | |
|---|---|
| Auth | customer |
| Body | `{ "current_password": "secret1", "password": "secret2", "password_confirmation": "secret2" }` |
| Returns | `true` |

- Wrong current password → **`422`** `Your current password is not correct.` (never `401` —
  that would log the customer out).
- Mismatch / shorter than 6 → `422`.
- Keep the **current** token valid. You may revoke the user's other tokens.

> There is **no "forgot password" flow** in the frontend yet (the link shows "Password reset
> isn't available yet"). Provide an artisan command so support can reset a customer's password:
> `php artisan user:reset-password {email}`. See doc 10 §3.

---

## 6. Cart (customer)

The cart lives in the browser (`localStorage`) and works for guests. For a logged-in customer
the browser **mirrors** its cart to the server so it follows them between devices:

1. On login: `GET /cart`, merge with the local cart.
2. After every change (debounced 600 ms): `GET /cart` → `DELETE /cart/{id}` for every row →
   `POST /cart` once per local line (in parallel).

So expect bursts of deletes followed by bursts of creates. Keep these endpoints cheap and
never throttle them tightly.

### Cart line

```json
{ "id": 318, "userId": 12, "productId": 1, "variantId": null, "variantName": null,
  "name": "Black Rice Face Wash", "image": "https://…/final.png",
  "price": 390, "comparePrice": 0, "currency": "INR", "quantity": 2, "stock": 103 }
```

### `GET /cart`

Customer. The customer's lines. For each line, overlay **live** values from the product (or
the variant, when `variantId` is set): `price`, `comparePrice`, `stock`, `image`. Skip lines
whose product no longer exists or is inactive.

### `POST /cart`

| | |
|---|---|
| Body | `{ "productId": 1, "variantId": null, "variantName": null, "name": "…", "image": "…", "price": 390, "comparePrice": 0, "currency": "INR", "quantity": 2, "stock": 103, "userId": 12 }` |
| Returns | the created line (`201`) — **must include `id`** |

- Owner = the token's user; ignore `userId`.
- `productId` must exist (`422` otherwise). `quantity` ≥ 1.
- If a line with the same `productId` + `variantId` already exists for this user, update its
  quantity to the one sent and return that line (no duplicates).
- Do not reject on stock here; stock is enforced when the order is placed.

### `PATCH /cart/{id}`

Body `{ "quantity": 3 }`. Returns the line. `404` if it is not the caller's.

### `DELETE /cart/{id}`

Returns `true`. Deleting a line that is already gone should still return `200` (the sync fires
deletes in parallel and ignores failures, but a clean `200` keeps the logs quiet).

### `DELETE /cart`

Deletes all of the caller's lines. Returns `true`.

---

## 7. Wishlist (customer)

Also browser-first; the server copy exists for logged-in customers.

### Wishlist row

```json
{ "id": 77, "userId": 12, "productId": 1, "slug": "black-rice-face-wash",
  "name": "Black Rice Face Wash", "image": "https://…/final.png", "brand": "LAMIKAA Naturals",
  "price": 390, "comparePrice": 0, "rating": 0, "totalReviews": 0,
  "shortDescription": "…", "variants": [], "stock": 103,
  "featured": true, "isNew": true, "trending": false, "hot": false,
  "addedAt": "2026-12-02T13:00:00.000000Z" }
```

Build every field except `id`, `userId`, `productId`, `addedAt` from the **live product**, so a
wishlist never shows a stale price. `featured`, `isNew`, `trending` and `hot` are the product's
four merchant flags (Admin → Products → Visibility & flags); the wishlist card prints a mark for
each one that is `true`, so send all four. `productId` must be a number — the UI matches on it with
`===`.

### `GET /wishlist`

Customer. The caller's rows, oldest first. Skip rows whose product was deleted.

### `POST /wishlist`

Body: the row above without `id` (the client sends a snapshot plus `userId`). You only need
`productId`. Returns the row with its `id` (`201`). If the product is already in the caller's
wishlist, return the existing row (`200`).

### `DELETE /wishlist/{id}`

Returns `true`.

---

## 8. Orders (customer)

### `POST /orders`

Customer. **The most important endpoint in the system.** Full algorithm: doc 06 §2.

Request body, exactly as the checkout sends it:

```json
{
  "items": [
    { "productId": 1, "variantId": null, "name": "Black Rice Face Wash",
      "image": "https://…/final.png", "sku": "", "price": 390, "quantity": 1, "subtotal": 390 }
  ],
  "shippingAddress": { "firstName": "Asha", "lastName": "Das", "phone": "+919876543210",
                       "addressLine1": "…", "addressLine2": "", "city": "Guwahati", "state": "Assam",
                       "postalCode": "781001", "country": "India" },
  "billingAddress":  { "…identical to shippingAddress…" },
  "subtotal": 390,
  "discountAmount": 0,
  "couponCode": null,
  "shippingAmount": 0,
  "taxAmount": 0,
  "codFee": 0,
  "total": 390,
  "storeCreditUsed": 0,
  "amountPayable": 390,
  "paymentMethod": "cod",
  "paymentStatus": "pending",
  "fulfillmentStatus": "unfulfilled",
  "shippingStatus": "pending",
  "trackingNumber": null,
  "notes": "",
  "userId": 12,
  "orderNumber": "ORD-MF3K2X9A-7Q1Z",
  "shiprocketOrderId": null,
  "createdAt": "2026-12-02T13:30:00.000Z",
  "updatedAt": "2026-12-02T13:30:00.000Z"
}
```

What to **use** from it: `items[].productId`, `items[].variantId`, `items[].quantity`,
`shippingAddress`, `billingAddress`, `couponCode`, `shippingAmount` (validated), `storeCreditUsed`
(validated), `paymentMethod`, `notes`, and `total` (only for the "never charge more than was
shown" check).

What to **ignore and compute yourself**: every price and money figure, `userId`, `orderNumber`,
`paymentStatus`, `fulfillmentStatus`, `shippingStatus`, `trackingNumber`, `createdAt`,
`updatedAt`.

Returns the created `Order` (`201`). The storefront then navigates to
`/order-confirmation/{orderNumber}` using the `orderNumber` **from your response**.

Errors (`422` with a clear `message`): empty cart · unknown/inactive product · product without a
price · insufficient stock (name the product) · invalid coupon (same messages as
`/coupons/validate`) · store credit above balance · COD not available for this amount ·
online payment not available (doc 10 §1) · total higher than the customer was shown.

### `GET /orders`

Customer. The caller's orders, newest first. (The client sends `?userId=`; ignore it.)

### `GET /orders/{id}`

Customer. One of the caller's orders. `404` if it is not theirs.

### `GET /orders/number/{orderNumber}`

Customer. The caller's order with that number.

> **Not found or not theirs → `200` with `"data": null`** (not `404`). The order-confirmation
> page shows "order not found" for `null` and a "try again" panel for an HTTP error.

### `POST /orders/{id}/cancel`

| | |
|---|---|
| Auth | customer (own order only) |
| Body | `{ "reason": "Cancelled by customer" }` (optional) |
| Returns | the updated `Order` |

Allowed only while the order has not shipped: `fulfillmentStatus = "unfulfilled"` and
`shippingStatus = "pending"`. Otherwise `409`/`422` (already cancelled, already shipped,
delivered). The server decides refund vs. void by itself — doc 06 §5.

---

## 9. Store-credit wallet (customer)

### `GET /wallet/balance`

Customer. Returns `{ "balance": 390 }`. (A bare number is also accepted by the client.)

### `GET /wallet/transactions`

Customer. The caller's ledger, **newest first**.

There is no endpoint for a customer to add or spend credit directly: credits come from refunds
(doc 06 §6–§7), debits from `POST /orders` with `storeCreditUsed > 0`.

---

## 10. Reviews (customer)

### `GET /reviews/mine`

Customer. Every review written by the caller, **any status** — the order history shows
"Pending / Approved / Rejected" per product.

### `POST /products/{productId}/reviews`

| | |
|---|---|
| Auth | customer |
| Body | `{ "rating": 5, "title": "Gentle and fresh", "body": "…", "orderId": 41, "photos": ["data:image/jpeg;base64,…"], "avatar": "data:image/jpeg;base64,…" }` |
| Returns | the `Review` (`201` new, `200` updated) with `status: "pending"` |

- **One review per customer per product.** If the caller already reviewed this product, update
  that row instead of creating a second one.
- Every create **and every edit** sets `status = "pending"` (an edited approved review leaves
  the storefront until re-approved) — then recompute the product's rating (doc 06 §9).
- `userName` = `"First L."` (first name + last initial), or the first name, or the part of the
  email before `@`. `userId` = caller. `source = "customer"`.
- `isVerifiedPurchase` = `true` when the caller has an order containing this product whose
  shipping status is `delivered` (and which is not cancelled). **Purchase-gate:** if they have
  no such order, respond `403` `You can review a product after it has been delivered.`
- `photos`: 0–3 entries, `avatar`: one or `null`. Each is an `https://` URL or a
  `data:image/…;base64,` string (golden rule 13). The body **always** carries the full current
  set: an empty `photos` array means "remove my photos".
- `rating` integer 1–5 required; `title`, `body` optional strings.

---

## 11. Returns (customer)

### `POST /returns`

| | |
|---|---|
| Auth | customer |
| Returns | the created `Return` (`201`) |

Body, as sent by the "Return items" dialog in My Orders:

```json
{
  "orderId": 41,
  "orderNumber": "ORD-20261202-7K3Q",
  "userId": 12,
  "items": [ { "productId": 1, "variantId": null, "name": "Black Rice Face Wash", "sku": "LK-BR-FW-001",
               "price": 390, "quantity": 1, "subtotal": 390, "image": "https://…/final.png" } ],
  "reason": "defective",
  "reasonDetails": "Cap arrived cracked",
  "refundAmount": 390,
  "refundMethod": "original_payment"
}
```

The server builds the record (doc 06 §7): generates `returnNumber`, sets
`status: "requested"`, `refundStatus: "pending"`, `deductionAmount: 0`, `restocked: false`,
tracking fields `null`, `images: []`, `notes: ""`, and the first timeline entry
`{ by: "Customer", action: "Return requested", note: "Reason: defective" }`.

Validate: the order is the caller's; it is delivered; each item is on the order; the quantity
does not exceed what is still returnable; `refundMethod` is `original_payment` or
`store_credit`. Recompute `refundAmount` server-side (doc 06 §7.2).

### `GET /returns`

Customer. The caller's returns, newest first.

### `GET /returns/{id}`

Customer. One of the caller's returns. `404` otherwise.

---

## 12. Endpoints the storefront does **not** have

So you do not build them by habit: no guest checkout, no forgot/reset password, no email
verification, no social login, no address CRUD endpoints (addresses ride on `PUT /auth/user`),
no product-level "helpful" vote on reviews, no file upload, no payment-gateway callbacks (see
doc 10 §1), no order tracking for guests, no currency conversion.
