# 03 — Database Schema (MySQL)

## 1. Design principles

1. **The API shape is fixed; the table shape is yours.** This schema is the recommended one
   because it reproduces the JSON in `db.json` with the least translation code. If you normalise
   further, the JSON that leaves the API must not change.
2. **Arrays and nested objects are stored as MySQL `JSON` columns.** The frontend owns the inner
   shape of things like `media[]`, `variants[]`, `steps[]`, `addresses[]`, `statusHistory[]` and
   sends the whole array back on every save. Storing them as JSON gives an exact round-trip.
3. **Order lines are snapshots.** `orders.items` copies name, image, SKU and price at purchase
   time. Editing or deleting a product later must not change past orders.
4. **Money** is `DECIMAL(12,2)`, cast to `float` on the way out. Currency is INR; amounts on
   the site are whole rupees, but do not assume integers.
5. **All timestamps in UTC.** `created_at` / `updated_at` are exposed as `createdAt` /
   `updatedAt`.
6. Engine InnoDB, charset `utf8mb4`, collation `utf8mb4_unicode_ci`.
7. Primary keys are `BIGINT UNSIGNED AUTO_INCREMENT`, exposed as JSON numbers.

Column → JSON naming: `snake_case` column ⇒ `camelCase` key (`min_order_amount` ⇒
`minOrderAmount`). Exceptions are called out in each table.

> **About the "Default" column below.** It is the *logical* default — the value the API must
> return for a row that was created without that field. MySQL does not accept a literal
> `DEFAULT` on `TEXT`, `LONGTEXT` or `JSON` columns, so for those set the default in the model
> instead:
>
> ```php
> protected $attributes = ['description' => '', 'media' => '[]', 'tags' => '[]', 'variants' => '[]'];
> ```
>
> and make sure the Resource falls back too (`$this->tags ?? []`, `$this->description ?? ''`).

## 2. Tables at a glance

| Table | Source collection in `db.json` | Notes |
|---|---|---|
| `admins` | `admins` | separate from customers |
| `users` | `users` | customers; `addresses` JSON |
| `personal_access_tokens` | — | Sanctum |
| `categories` | `categories` | self-referencing `parent_id` |
| `concerns` | `concerns` | `slug` is the key products point at |
| `products` | `products` | wide table, many JSON columns |
| `rituals` | `rituals` | `steps` JSON |
| `faqs` | `faqs` | |
| `announcements` | `announcements` | |
| `site_documents` | `siteContent`, `heroConfig`, `dealsConfig`, `settings` | four singleton JSON documents |
| `shipping_methods` | `shipping_methods` | |
| `coupons` | `coupons` | |
| `orders` | `orders` | `items`, addresses, `status_history` JSON |
| `payments` | `payments` | one per order |
| `refunds` | `refunds` | refund ledger |
| `wallet_transactions` | `walletTransactions` | store-credit ledger |
| `returns` | `returns` | model `OrderReturn` |
| `reviews` | `reviews` | |
| `wishlist_items` | `wishlist` | |
| `cart_items` | `cart` | |
| `leads` | `leads` | contact + newsletter |
| `jobs`, `failed_jobs`, `cache` | — | Laravel defaults |

Create migrations in this order (foreign keys): admins → users → categories → concerns →
products → rituals → faqs → announcements → site_documents → shipping_methods → coupons →
orders → payments → returns → refunds → wallet_transactions → reviews → wishlist_items →
cart_items → leads.

---

## 3. Table definitions

### 3.1 `admins`

| Column | Type | Null | Default | JSON key | Notes |
|---|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` | |
| email | VARCHAR(191) UNIQUE | | | `email` | stored lower-case |
| password | VARCHAR(255) | | | — | hashed, never returned |
| first_name | VARCHAR(100) | | `''` | `firstName` | |
| last_name | VARCHAR(100) | | `''` | `lastName` | |
| role | VARCHAR(30) | | `'super_admin'` | `role` | |
| is_active | TINYINT(1) | | 1 | `isActive` | |
| last_login_at | DATETIME | ✓ | | — | optional |
| created_at, updated_at | TIMESTAMP | ✓ | | `createdAt`, `updatedAt` | |

There is **no admin-management screen** in the frontend. Admins are created by seeder or an
artisan command (doc 07 §4).

### 3.2 `users` (customers)

| Column | Type | Null | Default | JSON key | Notes |
|---|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` | |
| email | VARCHAR(191) UNIQUE | | | `email` | stored lower-case |
| password | VARCHAR(255) | | | — | hashed, never returned |
| first_name | VARCHAR(100) | | `''` | `firstName` | |
| last_name | VARCHAR(100) | | `''` | `lastName` | |
| phone | VARCHAR(30) | | `''` | `phone` | sent as `+919876543210` or `""` |
| avatar | TEXT | ✓ | NULL | `avatar` | URL or null |
| addresses | JSON | | `[]` | `addresses` | see below |
| is_active | TINYINT(1) | | 1 | `isActive` | |
| store_credit | DECIMAL(12,2) | | 0 | `storeCredit` | cached wallet balance |
| created_at, updated_at | TIMESTAMP | | | | |

`addresses` is an array of objects the **client** builds and sends whole:

```json
[{
  "id": "addr-mf3k2x",            // client-generated string OR number (seed uses 1) — keep as sent
  "label": "Home",
  "firstName": "Sample", "lastName": "Customer", "phone": "+91 90000 00000",
  "addressLine1": "12 Sample Lane", "addressLine2": "",
  "city": "Guwahati", "state": "Assam", "postalCode": "781001", "country": "India",
  "isDefault": true
}]
```

Store and return it exactly as received (do not re-key, do not renumber ids).

### 3.3 `categories`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| slug | VARCHAR(191) UNIQUE | | | `slug` |
| name | VARCHAR(191) | | | `name` |
| display_name | VARCHAR(191) | | `''` | `displayName` |
| description | TEXT | | `''` | `description` |
| image | TEXT | | `''` | `image` |
| hero_image | TEXT | | `''` | `heroImage` |
| kind | ENUM('products','rituals') | | `'products'` | `kind` |
| parent_id | BIGINT UNSIGNED FK → categories.id | ✓ | NULL | `parentId` |
| is_active | TINYINT(1) | | 1 | `isActive` |
| sort_order | INT | | 0 | `sortOrder` |
| show_in_main_menu | TINYINT(1) | | 0 | `showInMainMenu` |
| menu_order | INT | | 0 | `menuOrder` |
| created_at, updated_at | TIMESTAMP | | | |

- `parent_id` FK: `ON DELETE RESTRICT` (a category with children cannot be deleted — doc 05).
- Index: `(is_active, sort_order)`, `parent_id`.
- A `kind = 'rituals'` category with no parent is the "Rituals" root; with a parent it is a
  *ritual collection* that rituals are filed under via `rituals.category_id`.

### 3.4 `concerns`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| slug | VARCHAR(191) UNIQUE | | | `slug` |
| name | VARCHAR(191) | | | `name` |
| sort_order | INT | | 0 | **`order`** ← note the JSON key |

No timestamps are required (the seed has none). `ORDER` is a reserved SQL word, hence the
column name `sort_order`; the JSON key must still be `order`.

### 3.5 `products`

| Column | Type | Null | Default | JSON key | Notes |
|---|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` | |
| slug | VARCHAR(191) UNIQUE | | | `slug` | |
| name | VARCHAR(255) | | | `name` | |
| short_name | VARCHAR(191) | | `''` | `shortName` | |
| sku | VARCHAR(100) | | `''` | `sku` | not required; index, not unique (blank allowed) |
| brand | VARCHAR(191) | | `''` | `brand` | |
| category_id | BIGINT UNSIGNED FK → categories.id | ✓ | NULL | `categoryId` | primary category, `ON DELETE RESTRICT` |
| category_ids | JSON | | `[]` | `categoryIds` | array of **integers**; includes the primary |
| concerns | JSON | | `[]` | `concerns` | array of concern **slugs** |
| ritual_step | JSON | ✓ | NULL | `ritualStep` | `{order,label,frequency}` or null |
| hero_headline | VARCHAR(255) | | `''` | `heroHeadline` | |
| hero_subtext | TEXT | | `''` | `heroSubtext` | |
| hero_order | INT | ✓ | NULL | `heroOrder` | null = not in the hero carousel |
| hero_background | JSON | ✓ | NULL | `heroBackground` | `{url,mobileUrl,position,overlay,blur,showContent}` or null |
| promise | TEXT | | `''` | `promise` | |
| short_description | TEXT | | `''` | `shortDescription` | |
| description | LONGTEXT | | `''` | `description` | |
| price | DECIMAL(12,2) | ✓ | NULL | `price` | **nullable** — golden rule 4 |
| price_tba | TINYINT(1) | | 0 | `priceTBA` | note the capitals in the JSON key |
| price_source | VARCHAR(100) | ✓ | NULL | `priceSource` | e.g. `"packaging-mrp"` |
| compare_price | DECIMAL(12,2) | | 0 | `comparePrice` | |
| cost_price | DECIMAL(12,2) | | 0 | `costPrice` | **admin responses only** |
| currency | CHAR(3) | | `'INR'` | `currency` | |
| size | VARCHAR(100) | | `''` | `size` | e.g. `"200 ml"` |
| stock | INT | | 0 | `stock` | |
| low_stock_threshold | INT | | 10 | `lowStockThreshold` | |
| weight | DECIMAL(8,3) | | 0 | `weight` | |
| dimensions | JSON | ✓ | NULL | `dimensions` | `{length,width,height}` or null |
| variants | JSON | | `[]` | `variants` | `[{id,name,price,stock,sku}]`, **`id` is a string** |
| badges | JSON | | `[]` | `badges` | strings |
| key_ingredients | JSON | | `[]` | `keyIngredients` | `[{name,benefit}]` |
| benefits | JSON | | `[]` | `benefits` | strings |
| how_to_use | JSON | | `[]` | `howToUse` | strings |
| ingredients_list | TEXT | | `''` | `ingredientsList` | |
| pack_claims | JSON | | `[]` | `packClaims` | strings |
| fragrance_note | VARCHAR(255) | | `''` | `fragranceNote` | |
| caution | TEXT | | `''` | `caution` | |
| suitable_for | JSON | | `[]` | `suitableFor` | strings |
| media | JSON | | `[]` | `media` | see below |
| images | JSON | | `[]` | `images` | **derived** from `media` |
| image | TEXT | | `''` | `image` | **derived**: `images[0]` |
| faqs | JSON | | `[]` | `faqs` | `[{q,a}]` |
| tags | JSON | | `[]` | `tags` | strings |
| related_product_ids | JSON | | `[]` | `relatedProductIds` | integers |
| frequently_bought_together_ids | JSON | | `[]` | `frequentlyBoughtTogetherIds` | integers |
| featured, trending, hot, is_new | TINYINT(1) | | 0 | `featured`, `trending`, `hot`, `isNew` | |
| is_active | TINYINT(1) | | 1 | `isActive` | false = draft |
| rating | DECIMAL(2,1) | | 0 | `rating` | **server-managed** (doc 06 §9) |
| total_reviews | INT | | 0 | `totalReviews` | **server-managed** |
| meta_title | VARCHAR(255) | | `''` | `metaTitle` | |
| meta_description | TEXT | | `''` | `metaDescription` | |
| created_at, updated_at | TIMESTAMP | | | | |

Indexes: `slug` (unique), `category_id`, `is_active`, `hero_order`, `featured`, `trending`.
Optional `FULLTEXT(name, short_name, description, ingredients_list)` for `?search=`.

**`media[]` — the gallery**

```json
[
  { "type": "image", "url": "https://res.cloudinary.com/…/face_wash.png", "alt": "…", "primary": true },
  { "type": "image", "url": "https://…/lifestyle.png", "alt": "…", "placeholder": true },
  { "type": "video", "url": "https://…/clip.mp4", "poster": "https://…/poster.png", "title": "How to use" }
]
```

- Order is authored — never sort it.
- Exactly one **image** row has `primary: true`. Videos never do.
- Unknown keys on a row (`placeholder`, `title`, `poster`, …) must be preserved.

**`images[]` and `image` are mirrors of `media[]`** — on every product write, the server
recomputes them:

```
images = [ url of the primary image, …urls of the other image rows in authored order ]
image  = images[0] ?? ""
```

The client sends all three already in step; recomputing keeps them honest. (If a legacy payload
has `images[]` but no `media[]`, build `media` from `images`, first one primary.)

**`variants[]`**

```json
[{ "id": "v-1757412345678-412", "name": "100 ml", "price": 249, "stock": 40, "sku": "LK-BR-FW-100" }]
```

All eight launch products have `variants: []`. When a product has variants, cart lines and order
items carry `variantId` (that string) and stock is tracked **per variant** as well as on the
product (doc 06 §3).

**Querying JSON arrays**

```php
Product::whereJsonContains('category_ids', (int) $id)     // integers must be stored as integers
       ->orWhere('category_id', $id);
Product::whereJsonContains('concerns', $slug);
```

On every product write, normalise: `category_ids` → unique ints; if `category_id` is set and not
in `category_ids`, add it; `related_product_ids` / `frequently_bought_together_ids` → ints.

### 3.6 `rituals`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| slug | VARCHAR(191) UNIQUE | | | `slug` |
| name | VARCHAR(255) | | | `name` |
| tagline | VARCHAR(255) | | `''` | `tagline` |
| story | TEXT | | `''` | `story` |
| image | TEXT | | `''` | `image` |
| duration | VARCHAR(100) | | `''` | `duration` |
| category_id | BIGINT UNSIGNED FK → categories.id | ✓ | NULL | `categoryId` |
| steps | JSON | | `[]` | `steps` |
| is_active | TINYINT(1) | | 1 | `isActive` |
| sort_order | INT | | 0 | `sortOrder` |
| created_at, updated_at | TIMESTAMP | | | |

`category_id`: `ON DELETE SET NULL`.

```json
"steps": [
  { "order": 1, "productId": 1, "note": "Begin with a clean slate", "frequency": "Morning and evening" },
  { "order": 2, "productId": 2, "alternativeProductId": 3, "note": "…", "frequency": "…" }
]
```

`alternativeProductId` is **omitted** when there is none (not `null`). Return the array as stored.

### 3.7 `faqs`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| question | TEXT | | | `question` |
| answer | TEXT | | `''` | `answer` |
| group | VARCHAR(50) | | `'general'` | `group` |
| placements | JSON | | `[]` | `placements` (`home` / `help` / `product`) |
| product_ids | JSON | | `[]` | `productIds` (integers) |
| is_active | TINYINT(1) | | 1 | `isActive` |
| sort_order | INT | | 0 | `sortOrder` |
| created_at, updated_at | TIMESTAMP | | | |

`group` is a reserved word in MySQL — quote it (`` `group` ``) or name the column `faq_group`
and map it. The JSON key must be `group`.

### 3.8 `announcements`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| text | VARCHAR(500) | | | `text` |
| link | VARCHAR(500) | | `''` | `link` |
| is_active | TINYINT(1) | | 1 | `isActive` |
| sort_order | INT | | 0 | `sortOrder` |
| starts_at | DATETIME | ✓ | NULL | `startsAt` |
| ends_at | DATETIME | ✓ | NULL | `endsAt` |
| created_at, updated_at | TIMESTAMP | | | |

### 3.9 `site_documents` — four singleton JSON documents

| Column | Type | Notes |
|---|---|---|
| key | VARCHAR(50) PK | `settings`, `heroConfig`, `dealsConfig`, `siteContent` |
| value | JSON (use `LONGTEXT` with a JSON cast if your MySQL build limits JSON size) | the whole document |
| updated_at | TIMESTAMP | |

These four records are edited as whole objects or by section, and their inner shape is owned by
the frontend (the hero config alone has ~40 nested keys and is still evolving). **Do not model
their fields as columns.** Read the document, merge or replace as the endpoint says, write it
back. Full shapes are in doc 04 §3 and `db.json`.

`settings.shipping.shiprocketPassword` is a credential: encrypt it at rest
(`Crypt::encryptString`) and never include it in any response.

### 3.10 `shipping_methods`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| name | VARCHAR(191) | | | `name` |
| carrier | VARCHAR(191) | | `''` | `carrier` |
| description | TEXT | | `''` | `description` |
| rate_type | ENUM('flat','free','calculated') | | `'flat'` | `rateType` |
| flat_rate | DECIMAL(12,2) | | 0 | `flatRate` |
| free_above | DECIMAL(12,2) | ✓ | NULL | `freeAbove` |
| estimated_days | VARCHAR(50) | | `''` | `estimatedDays` (free text, e.g. `"5-7"`) |
| is_active | TINYINT(1) | | 1 | `isActive` |
| created_at, updated_at | TIMESTAMP | | | |

### 3.11 `coupons`

| Column | Type | Null | Default | JSON key | Notes |
|---|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` | |
| code | VARCHAR(50) UNIQUE | | | `code` | stored **UPPER-CASE, trimmed** |
| description | TEXT | | `''` | `description` | |
| type | ENUM('percentage','fixed') | | | `type` | |
| value | DECIMAL(12,2) | | | `value` | percent or rupees |
| min_order_amount | DECIMAL(12,2) | | 0 | `minOrderAmount` | |
| max_discount | DECIMAL(12,2) | ✓ | NULL | `maxDiscount` | null/0 = no cap |
| usage_limit | INT | ✓ | NULL | `usageLimit` | null/0 = unlimited |
| used_count | INT | | 0 | `usedCount` | **server-managed** |
| per_user_limit | INT | ✓ | NULL | `perUserLimit` | null/0 = unlimited |
| is_active | TINYINT(1) | | 1 | `isActive` | |
| expires_at | DATETIME | ✓ | NULL | `expiresAt` | |
| created_at, updated_at | TIMESTAMP | | | | |

### 3.12 `orders`

| Column | Type | Null | Default | JSON key | Notes |
|---|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` | |
| order_number | VARCHAR(40) UNIQUE | | | `orderNumber` | server-generated |
| user_id | BIGINT UNSIGNED FK → users.id | | | `userId` | `ON DELETE RESTRICT` |
| items | JSON | | | `items` | snapshot, see below |
| shipping_address | JSON | | | `shippingAddress` | |
| billing_address | JSON | | | `billingAddress` | |
| subtotal | DECIMAL(12,2) | | | `subtotal` | |
| discount_amount | DECIMAL(12,2) | | 0 | `discountAmount` | |
| coupon_code | VARCHAR(50) | ✓ | NULL | `couponCode` | |
| coupon_restored | TINYINT(1) | | 0 | `couponRestored` | |
| shipping_amount | DECIMAL(12,2) | | 0 | `shippingAmount` | |
| tax_amount | DECIMAL(12,2) | | 0 | `taxAmount` | |
| cod_fee | DECIMAL(12,2) | | 0 | `codFee` | |
| total | DECIMAL(12,2) | | | `total` | includes `codFee` |
| store_credit_used | DECIMAL(12,2) | | 0 | `storeCreditUsed` | |
| store_credit_returned | TINYINT(1) | | 0 | `storeCreditReturned` | |
| amount_payable | DECIMAL(12,2) | | | `amountPayable` | `total − storeCreditUsed` |
| payment_method | VARCHAR(20) | | | `paymentMethod` | |
| payment_status | VARCHAR(30) | | `'pending'` | `paymentStatus` | |
| fulfillment_status | VARCHAR(30) | | `'unfulfilled'` | `fulfillmentStatus` | |
| shipping_status | VARCHAR(30) | | `'pending'` | `shippingStatus` | |
| tracking_number | VARCHAR(100) | ✓ | NULL | `trackingNumber` | |
| tracking_url | VARCHAR(500) | ✓ | NULL | `trackingUrl` | |
| shiprocket_order_id | VARCHAR(100) | ✓ | NULL | `shiprocketOrderId` | |
| notes | TEXT | | `''` | `notes` | |
| status_history | JSON | | `[]` | `statusHistory` | timeline, see below |
| delivered_at | DATETIME | ✓ | NULL | `deliveredAt` | |
| cancelled_at | DATETIME | ✓ | NULL | `cancelledAt` | |
| cancel_reason | TEXT | ✓ | NULL | `cancelReason` | |
| recall | JSON | ✓ | NULL | `recall` | `{trackingNumber,trackingUrl,carrier,scheduledAt,by}` |
| refund_status | VARCHAR(20) | ✓ | NULL | `refundStatus` | |
| refund_method | VARCHAR(30) | ✓ | NULL | `refundMethod` | |
| pending_refund | JSON | ✓ | NULL | `pendingRefund` | `{amount,method,reason,reference,initiatedAt,by}` |
| refunded_amount | DECIMAL(12,2) | | 0 | `refundedAmount` | |
| refund_completed_at | DATETIME | ✓ | NULL | `refundCompletedAt` | |
| created_at, updated_at | TIMESTAMP | | | | |

Indexes: `order_number` (unique), `user_id`, `created_at`, `fulfillment_status`,
`payment_status`, `coupon_code`.

The admin order list additionally returns two computed keys, **not stored**:
`customerEmail` and `customerName` (from the `users` row).

```json
"items": [{
  "productId": 1, "variantId": null,
  "name": "Black Rice Face Wash",          // "Name - Variant" when a variant was chosen
  "image": "https://res.cloudinary.com/…/face_wash.png",
  "sku": "LK-BR-FW-001",
  "price": 390, "quantity": 1, "subtotal": 390
}],
"shippingAddress": {
  "firstName": "…", "lastName": "…", "phone": "…",
  "addressLine1": "…", "addressLine2": "…", "city": "…", "state": "…",
  "postalCode": "…", "country": "India"
  // when the customer picked a saved address, its "id", "label" and "isDefault" ride along too — keep them
},
"statusHistory": [
  { "at": "2026-09-11T11:19:00.512Z", "by": "Customer",    "action": "Order placed" },
  { "at": "2026-09-11T11:26:23.505Z", "by": "Store Admin", "action": "Fulfilled & shipped", "note": "Tracking LK123" }
]
```

`statusHistory` entries: `at` (ISO), `by` (a display name: `"Customer"`, the admin's
`"First Last"`, or `"System"`), `action` (short label), `note` (optional — omit the key when
empty). Append only; never rewrite history.

### 3.13 `payments`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| order_id | BIGINT UNSIGNED FK → orders.id | | | `orderId` |
| order_number | VARCHAR(40) | | | `orderNumber` |
| user_id | BIGINT UNSIGNED | ✓ | | `userId` |
| amount | DECIMAL(12,2) | | | `amount` |
| currency | CHAR(3) | | `'INR'` | `currency` |
| payment_method | VARCHAR(20) | | | `paymentMethod` |
| gateway | VARCHAR(30) | | | `gateway` |
| transaction_id | VARCHAR(100) | ✓ | NULL | `transactionId` |
| gateway_order_id | VARCHAR(100) | ✓ | NULL | `gatewayOrderId` |
| status | VARCHAR(30) | | `'pending'` | `status` |
| store_credit_applied | DECIMAL(12,2) | | 0 | `storeCreditApplied` |
| gateway_response | JSON | | `{}` | `gatewayResponse` |
| pending_refund | JSON | ✓ | NULL | `pendingRefund` |
| refund_amount | DECIMAL(12,2) | | 0 | `refundAmount` |
| refund_reason | TEXT | | `''` | `refundReason` |
| refunds | JSON | | `[]` | `refunds` |
| created_at, updated_at | TIMESTAMP | | | |

Indexes: `order_id`, `status`, `transaction_id`. One payment row per order.

```json
"refunds": [
  { "id": "ref_mu18ywutlfj9", "amount": 570, "reason": "Return RET-20260914-ILQE",
    "at": "2026-09-14T13:01:42.872Z", "by": "Store Admin" }
]
```

### 3.14 `refunds` — the refund ledger

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| refund_number | VARCHAR(40) UNIQUE | | | `refundNumber` (`REF-YYYYMMDD-XXXX`) |
| type | VARCHAR(30) | | | `type` |
| order_id | BIGINT UNSIGNED | ✓ | | `orderId` |
| order_number | VARCHAR(40) | ✓ | | `orderNumber` |
| return_id | BIGINT UNSIGNED | ✓ | NULL | `returnId` |
| return_number | VARCHAR(40) | ✓ | NULL | `returnNumber` |
| payment_id | BIGINT UNSIGNED | ✓ | NULL | `paymentId` |
| amount | DECIMAL(12,2) | | | `amount` |
| method | VARCHAR(30) | | | `method` |
| reason | TEXT | | `''` | `reason` |
| reference | VARCHAR(191) | ✓ | NULL | `reference` |
| status | VARCHAR(20) | | `'pending'` | `status` |
| coupon_restored | TINYINT(1) | | 0 | `couponRestored` |
| initiated_at | DATETIME | | | `initiatedAt` |
| settled_at | DATETIME | ✓ | NULL | `settledAt` |
| actor | VARCHAR(191) | | | **`by`** ← JSON key |
| created_at, updated_at | TIMESTAMP | | | |

(`BY` is a reserved SQL word, so the column is `actor`; the JSON key is `by`.)
Indexes: `order_id`, `status`, `return_id`.

### 3.15 `wallet_transactions` — the store-credit ledger

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| user_id | BIGINT UNSIGNED FK → users.id | | | `userId` |
| type | ENUM('credit','debit') | | | `type` |
| amount | DECIMAL(12,2) | | | `amount` (always positive) |
| reason | VARCHAR(255) | | `''` | `reason` |
| order_id | BIGINT UNSIGNED | ✓ | NULL | `orderId` |
| order_number | VARCHAR(40) | ✓ | NULL | `orderNumber` |
| refund_id | BIGINT UNSIGNED | ✓ | NULL | `refundId` |
| refund_number | VARCHAR(40) | ✓ | NULL | `refundNumber` |
| balance_before | DECIMAL(12,2) | | | `balanceBefore` |
| balance_after | DECIMAL(12,2) | | | `balanceAfter` |
| created_at | TIMESTAMP | | | `createdAt` |

Index: `(user_id, created_at)`, `(user_id, order_id, type)`.
**The ledger is the source of truth**; `users.store_credit` is a cache that must always equal
`SUM(credits) − SUM(debits)`.

### 3.16 `returns` (model `OrderReturn`)

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| return_number | VARCHAR(40) UNIQUE | | | `returnNumber` (`RET-YYYYMMDD-XXXX`) |
| order_id | BIGINT UNSIGNED FK → orders.id | | | `orderId` |
| order_number | VARCHAR(40) | | | `orderNumber` |
| user_id | BIGINT UNSIGNED | ✓ | | `userId` |
| items | JSON | | | `items` |
| reason | VARCHAR(40) | | | `reason` |
| reason_details | TEXT | | `''` | `reasonDetails` |
| status | VARCHAR(30) | | `'requested'` | `status` |
| refund_status | VARCHAR(20) | | `'pending'` | `refundStatus` |
| refund_method | VARCHAR(30) | | `'original_payment'` | `refundMethod` |
| refund_amount | DECIMAL(12,2) | | 0 | `refundAmount` |
| deduction_amount | DECIMAL(12,2) | | 0 | `deductionAmount` |
| restocked | TINYINT(1) | | 0 | `restocked` |
| store_credit_credited | TINYINT(1) | | 0 | `storeCreditCredited` |
| return_tracking_number | VARCHAR(100) | ✓ | NULL | `returnTrackingNumber` |
| return_tracking_url | VARCHAR(500) | ✓ | NULL | `returnTrackingUrl` |
| return_carrier | VARCHAR(100) | ✓ | NULL | `returnCarrier` |
| pickup_scheduled_at | DATETIME | ✓ | NULL | `pickupScheduledAt` |
| reject_reason | TEXT | ✓ | NULL | `rejectReason` |
| images | JSON | | `[]` | `images` |
| notes | TEXT | | `''` | `notes` |
| status_history | JSON | | `[]` | `statusHistory` |
| created_at, updated_at | TIMESTAMP | | | |

`items` rows: `{ productId, variantId, name, sku, price, quantity, subtotal, image? }`.
Indexes: `order_id`, `user_id`, `status`.

### 3.17 `reviews`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| product_id | BIGINT UNSIGNED FK → products.id | | | `productId` (`ON DELETE CASCADE`) |
| user_id | BIGINT UNSIGNED FK → users.id | ✓ | NULL | `userId` (null for admin-written; `ON DELETE SET NULL`) |
| user_name | VARCHAR(191) | | | `userName` |
| rating | TINYINT UNSIGNED | | | `rating` (1–5) |
| title | VARCHAR(255) | | `''` | `title` |
| body | TEXT | | `''` | `body` |
| status | ENUM('pending','approved','rejected') | | `'pending'` | `status` |
| source | VARCHAR(20) | | `'customer'` | `source` |
| is_sample | TINYINT(1) | | 0 | `isSample` |
| is_verified_purchase | TINYINT(1) | | 0 | `isVerifiedPurchase` |
| featured | TINYINT(1) | | 0 | `featured` |
| helpful_count | INT | | 0 | `helpfulCount` |
| avatar | LONGTEXT | ✓ | NULL | `avatar` (URL or `data:` string) |
| photos | JSON / LONGTEXT | | `[]` | `photos` (≤ 3 URLs or `data:` strings) |
| order_id | BIGINT UNSIGNED | ✓ | NULL | `orderId` |
| order_number | VARCHAR(40) | ✓ | NULL | `orderNumber` |
| created_at, updated_at | TIMESTAMP | | | |

Unique `(user_id, product_id)` — one review per customer per product (MySQL allows many rows
with `user_id NULL`, which is what admin-written reviews need).
Indexes: `(product_id, status)`, `(status, created_at)`.

### 3.18 `wishlist_items`

| Column | Type | Null | JSON key |
|---|---|---|---|
| id | BIGINT UNSIGNED PK | | `id` |
| user_id | BIGINT UNSIGNED FK (`CASCADE`) | | `userId` |
| product_id | BIGINT UNSIGNED FK (`CASCADE`) | | `productId` |
| created_at | TIMESTAMP | | `addedAt` |

Unique `(user_id, product_id)`. Everything else in the response (name, image, price …) is read
live from `products` — see doc 04 §7.

### 3.19 `cart_items`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| user_id | BIGINT UNSIGNED FK (`CASCADE`) | | | `userId` |
| product_id | BIGINT UNSIGNED FK (`CASCADE`) | | | `productId` |
| variant_id | VARCHAR(100) | ✓ | NULL | `variantId` |
| variant_name | VARCHAR(191) | ✓ | NULL | `variantName` |
| name | VARCHAR(255) | | | `name` |
| image | TEXT | | `''` | `image` |
| price | DECIMAL(12,2) | | 0 | `price` |
| compare_price | DECIMAL(12,2) | | 0 | `comparePrice` |
| currency | CHAR(3) | | `'INR'` | `currency` |
| quantity | INT | | 1 | `quantity` |
| created_at, updated_at | TIMESTAMP | | | |

Index `(user_id)`. The response also carries a live `stock` number (doc 04 §6).

### 3.20 `leads`

| Column | Type | Null | Default | JSON key |
|---|---|---|---|---|
| id | BIGINT UNSIGNED PK | | | `id` |
| type | ENUM('contact','newsletter') | | | `type` |
| name | VARCHAR(191) | ✓ | NULL | `name` |
| email | VARCHAR(191) | | | `email` |
| phone | VARCHAR(30) | ✓ | NULL | `phone` |
| order_number | VARCHAR(40) | ✓ | NULL | `orderNumber` |
| category | VARCHAR(50) | ✓ | NULL | `category` |
| subject | VARCHAR(255) | ✓ | NULL | `subject` |
| message | TEXT | ✓ | NULL | `message` |
| status | VARCHAR(20) | | | `status` |
| notes | TEXT | | `''` | `notes` |
| created_at, updated_at | TIMESTAMP | | | |

Index `(type, status)`, `email`.

---

## 4. Relationships

```
categories.parent_id ───────────────► categories.id
products.category_id ───────────────► categories.id          (primary category)
products.category_ids[]  ··········► categories.id           (JSON, all memberships)
products.concerns[]      ··········► concerns.slug            (JSON, by slug)
products.related_product_ids[] ····► products.id             (JSON)
rituals.category_id ────────────────► categories.id           (kind = rituals)
rituals.steps[].productId ·········► products.id             (JSON)
faqs.product_ids[]       ··········► products.id             (JSON)
faqs.group               ··········► siteContent.faqPage.groups[].key
orders.user_id ─────────────────────► users.id
orders.items[].productId ··········► products.id             (snapshot — no FK)
payments.order_id ──────────────────► orders.id               (1 : 1)
refunds.order_id / return_id / payment_id
wallet_transactions.user_id ────────► users.id                Σ ledger = users.store_credit
returns.order_id ───────────────────► orders.id
reviews.product_id / user_id / order_id
wishlist_items, cart_items: user_id + product_id
dealsConfig.featuredCouponIds[] / dealOfTheDayIds[] / featuredProductIds[] ··► coupons / products
heroConfig.slides[].productId ·····► products.id
```

Dotted lines are references held inside JSON — there is no database constraint, so:

- When a **product is deleted**, cart and wishlist rows cascade; orders are untouched
  (snapshots). References left inside rituals, FAQs, related-product lists, the hero config and
  the deals config are simply ignored by the frontend (it skips ids it cannot resolve). You do
  not need to scrub them.
- When a **category is deleted** it must have no products (by `category_id` **or**
  `category_ids`) and no child categories — otherwise refuse with `409` (doc 05 §4).
- A **concern's slug must never change** after creation; products reference it by slug.

## 5. Integrity rules the database cannot express

| Rule | Where enforced |
|---|---|
| `users.store_credit` = ledger balance | `WalletService`, inside the same transaction as the ledger insert |
| `products.rating` / `total_reviews` = aggregate of approved, non-sample reviews | `ReviewRatingService` after every review write |
| `products.images` / `image` mirror `media` | product create/update |
| At most one product per `hero_order` value | `PUT /admin/hero/order` rewrites all of them at once |
| `coupons.used_count` never negative, never reset by an edit | `CouponService` |
| Stock never negative | row lock (`lockForUpdate`) in `OrderPlacementService` |
| One payment per order | created with the order, same transaction |
