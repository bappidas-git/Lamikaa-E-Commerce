# 07 — Loading the Real Data from `db.json`

The site that works on localhost today **is** `db.json`. The catalogue, the menus, the hero, the
story pages, the policies, the FAQs and the store settings were all entered through the admin
panel and live in that file. For the live site to look the same on day one, that content must be
copied into MySQL.

`db.json` also contains **test activity** — throw-away customers, orders, payments and
100 %-off coupons. That must **not** reach production.

> **Hand-over folder.** If you were given `guidelines_to_share/` rather than the repository, you
> do not have the raw `db.json` (it contains test customers' personal details and plain-text
> passwords). You have instead:
>
> - `seed/db.seed.json` — the collections marked ✅ below, exactly as they are in `db.json`,
>   plus the `SAMPLE10` coupon and the two sample reviews for staging. **This is the file your
>   importer reads.** Wherever this document says `db.json`, use it.
> - `seed/db.examples_anonymised.json` — the ❌ collections (users, orders, payments, refunds,
>   wallet, returns, wishlist, leads, admins) with every personal field replaced. It is there
>   so you can see the exact shape of those records. **Never import it.**
>
> `seed/README.md` lists precisely what was removed or changed.

## 1. What to import and what to leave behind

| Collection in `db.json` | Rows | → Table | Production | Staging |
|---|---|---|---|---|
| `categories` | 7 | `categories` | ✅ import, keep ids | ✅ |
| `concerns` | 11 | `concerns` | ✅ import, keep ids | ✅ |
| `products` | 8 | `products` | ✅ import, keep ids | ✅ |
| `rituals` | 3 | `rituals` | ✅ import, keep ids | ✅ |
| `faqs` | 8 | `faqs` | ✅ import, keep ids | ✅ |
| `announcements` | 3 | `announcements` | ✅ import, keep ids | ✅ |
| `siteContent` | 1 object | `site_documents` (`siteContent`) | ✅ | ✅ |
| `heroConfig` | 1 object | `site_documents` (`heroConfig`) | ✅ | ✅ |
| `dealsConfig` | 1 object | `site_documents` (`dealsConfig`) | ✅ | ✅ |
| `settings` | 1 object | `site_documents` (`settings`) | ✅ then review (§3) | ✅ |
| `shipping_methods` | 1 | `shipping_methods` | ✅ | ✅ |
| `coupons` | 3 | `coupons` | ❌ **do not import** (§3) | ✅ `SAMPLE10` only |
| `admins` | 1 | `admins` | ❌ create a real admin (§4) | ✅ with a hashed password |
| `users` | 5 | `users` | ❌ | optional (hash the passwords) |
| `orders`, `payments`, `refunds`, `walletTransactions`, `returns` | 8 / 8 / 6 / 2 / 3 | — | ❌ | ❌ |
| `reviews` | 2 | `reviews` | ❌ (both are `isSample` placeholders) | optional |
| `wishlist`, `cart`, `leads` | 2 / 0 / 4 | — | ❌ | ❌ |

**Why ids must be preserved.** Records point at each other by numeric id inside JSON:
`rituals.steps[].productId`, `products.relatedProductIds`, `products.categoryIds`,
`faqs.productIds`, `heroConfig.slides[].productId`, `dealsConfig.featuredProductIds`,
`rituals.categoryId`. Insert with the original `id` values, then set each table's
`AUTO_INCREMENT` to `MAX(id) + 1`.

## 2. Build it as an artisan command

```bash
php artisan lamikaa:import-db-json storage/app/seed/db.json --profile=production
php artisan lamikaa:import-db-json storage/app/seed/db.json --profile=staging
```

Requirements:

- **Refuses to run on a non-empty catalogue** unless `--force` is given, so nobody wipes live
  data by accident. Never run it on production after go-live.
- One transaction; all or nothing.
- Maps camelCase keys to your columns (the reverse of your API Resources).
- Writes PHP arrays to JSON columns (never pre-encoded strings).
- Parses ISO timestamps (`2026-09-06T00:00:00.000Z`) into `created_at` / `updated_at` and keeps
  them (disable automatic timestamps during the import).
- For each product, **recomputes `images` and `image` from `media`** rather than trusting the
  file.
- Normalises: `categoryIds`, `relatedProductIds`, `frequentlyBoughtTogetherIds`, `productIds` →
  integers; coupon `code` → upper-case; emails → lower-case; `perUserLimit: 0` → `null`.
- Tolerates missing keys (older rows lack `heroBackground`, `categoryId` on rituals,
  `storeCredit` on users, `featured`/`avatar` on reviews) by applying the defaults in doc 03.

Reference sketch:

```php
$db = json_decode(file_get_contents($path), true, flags: JSON_THROW_ON_ERROR);

DB::transaction(function () use ($db, $profile) {
    Model::unguard();

    foreach ($db['categories'] as $row) {                // parents before children
        Category::create([
            'id' => $row['id'], 'slug' => $row['slug'], 'name' => trim($row['name']),
            'display_name' => $row['displayName'] ?? '', 'description' => $row['description'] ?? '',
            'image' => $row['image'] ?? '', 'hero_image' => $row['heroImage'] ?? '',
            'kind' => $row['kind'] ?? 'products', 'parent_id' => $row['parentId'] ?? null,
            'is_active' => $row['isActive'] ?? true, 'sort_order' => $row['sortOrder'] ?? 0,
            'show_in_main_menu' => $row['showInMainMenu'] ?? false, 'menu_order' => $row['menuOrder'] ?? 0,
            'created_at' => $row['createdAt'] ?? now(), 'updated_at' => $row['updatedAt'] ?? now(),
        ]);
    }

    foreach ($db['products'] as $row) {
        $media  = $row['media'] ?? [];
        $images = ProductMedia::imagesOf($media);        // primary first — same helper the API uses
        Product::create([/* … every column from doc 03 §3.5 … */
            'media' => $media, 'images' => $images, 'image' => $images[0] ?? '',
            'rating' => 0, 'total_reviews' => 0,          // recomputed from real reviews later
        ]);
    }

    foreach (['siteContent', 'heroConfig', 'dealsConfig', 'settings'] as $key) {
        SiteDocument::updateOrCreate(['key' => $key], ['value' => $db[$key]]);
    }
    // concerns, rituals, faqs, announcements, shipping_methods …

    if ($profile === 'staging') { /* SAMPLE10 coupon, test users with Hash::make() */ }
});

foreach (['categories','concerns','products','rituals','faqs','announcements','shipping_methods'] as $t) {
    $next = (int) DB::table($t)->max('id') + 1;
    DB::statement("ALTER TABLE `$t` AUTO_INCREMENT = $next");
}
```

Insert categories so that a parent exists before its child (sort by `parentId` null first; today
every category is top-level).

**Take `db.json` from the commit the owner signs off for launch**, not from an arbitrary
working copy — the file changes every time someone uses the admin panel on localhost.

## 3. Things in today's `db.json` that need a decision before production

Found while preparing this guide (commit `cdbc897`). None of them is a backend bug; they are
content left over from testing that would go live if the file were imported blindly.

| Where | What is there now | Risk | Suggested action |
|---|---|---|---|
| `coupons` | `444` and `101010` — **100 % off**, active, no expiry | `GET /coupons` is public and the Special Offers page advertises active coupons | Do not import any coupon into production. The owner creates real ones in Admin → Coupons. |
| `coupons` | `SAMPLE10` — "Sample coupon … Replace before launch" | a real 10 % discount | Staging only |
| `settings.social` | all five links point at a GitHub pull-request URL | footer icons would link there | Import as empty strings; the owner fills Admin → Settings → Social |
| `settings.store.email` / `phone` / `address` | `{{LAMIKAA_EMAIL}}`, `{{LAMIKAA_PHONE}}`, `{{LAMIKAA_ADDRESS}}` | none technically (the site hides unresolved tokens) but contact details are blank | Keep the tokens; the owner fills Admin → Settings → General |
| `settings.notifications.adminEmail` / `lowStockEmail` | `{{LAMIKAA_EMAIL}}` | emails to the admin cannot be sent | Skip admin emails while the value still contains `{{` |
| `settings.shipping` | Shiprocket disabled, blank credentials | — | Keep |
| `shipping_methods[0]` | "Standard Delivery", flat ₹0, no free-shipping threshold, blank ETA | shipping is free for everyone | Owner sets the real rate in Admin → Shipping |
| `products[*].stock` | 100–103 (test values) | overselling | Owner enters real stock in Admin → Products |
| `products[*].media` | 3–4 rows per product flagged `"placeholder": true` | stand-in pictures on product pages | Owner replaces them in Admin → Products → Media |
| `products` 5 and 7 | `price: null`, `priceTBA: true` | shown as "Price on launch", cannot be bought — intended | Keep |
| `rituals[0].name` | "The Morning Glow Ritual outcome" | looks like a test edit | Owner to confirm |
| `categories[0].name` | `"Face Care "` (trailing space) | cosmetic | Trim on import |
| `announcements` | row 3 is `{{LAUNCH_OFFER_TEXT}}` (hidden by the site while unresolved) | none | Keep |
| `faqs` | 5 of 8 are switched off | FAQ blocks are short | Owner to confirm |
| `heroConfig.slides` | one slide points at product id 9, which does not exist (disabled) | none (ignored) | Keep |
| `reviews` | two rows marked "Sample review — replace before launch" | fabricated social proof | Do not import into production |
| `admins[0]` | `admin@store.com` with a well-known password in plain text | full admin access | Never import — §4 |
| text in `siteContent` (policies) and `faqs` | still contains `{{GSTIN}}`, `{{CIN}}`, `{{JURISDICTION}}`, `{{REFUND_TIMELINE}}`, `{{SUPPORT_HOURS}}`, `{{DISPATCH_SLA}}`, `{{RETURN_WINDOW_DAYS}}` | sentences carrying a token are hidden on the site | Owner completes them in Admin → Content |

## 4. The first admin account

Do not seed a default password. Provide a command:

```bash
php artisan admin:create --email=owner@lamikanaturals.com --first="Store" --last="Admin"
# prompts for the password twice, stores Hash::make()
```

and, for forgotten passwords (there is no reset screen in the panel):

```bash
php artisan admin:reset-password owner@lamikanaturals.com
php artisan user:reset-password customer@example.com        # for customer support
```

## 5. After the import — sanity checks

Run these against the freshly seeded API (replace the host for staging):

```bash
B=https://core.lamikanaturals.com/api/v1
curl -s $B/products            | jq '.data | length'                    # 8
curl -s $B/products            | jq '.data[0] | {id, price, isActive, images: (.images|length), type: (.price|type)}'
curl -s $B/products/hero       | jq '[.data[].heroOrder]'               # ascending, no nulls
curl -s $B/categories          | jq '[.data[] | {id, slug, kind, parentId}]'
curl -s $B/concerns            | jq '.data | length'                    # 11
curl -s $B/rituals             | jq '[.data[] | {slug, steps: (.steps|length)}]'
curl -s $B/content             | jq '.data | keys'                      # about, contact, faqPage, home, impact, policies, whyLamikaa
curl -s $B/hero/config         | jq '.data | {enabled, autoplay, slides: (.slides|length)}'
curl -s $B/settings            | jq '.data | keys'                      # payment, seo, social, store  (no shipping, no notifications)
curl -s $B/shipping/methods    | jq '.data | length'                    # ≥ 1
curl -s $B/faqs                | jq '.data | length'                    # 8 (inactive rows included)
curl -s $B/coupons             | jq '.data | length'                    # 0 on production
```

Type checks worth doing by eye on the first product: `"id": 1` (not `"1"`), `"price": 390`
(not `"390.00"`), `"isActive": true` (not `1`), `"categoryIds": [1,3]` (not `["1","3"]`),
`"variants": []` (not `null`), `"heroBackground": null`.

## 6. Keeping staging and production apart

- Two Cloudways applications (or at least two databases): **staging** and **production**.
- The acceptance suite (doc 09) **writes** — it registers a customer, places orders, creates and
  deletes catalogue rows. Run it only against staging.
- When staging is verified, production is built from migrations + the `production` import
  profile + `admin:create`. Do not copy the staging database to production.
