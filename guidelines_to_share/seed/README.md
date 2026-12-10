# Seed data

Two files, generated from the project's `db.json` (the data the site runs on today).

| File | What it is | Import it? |
|---|---|---|
| `db.seed.json` | The catalogue, the content and the store configuration | **Yes** — this is what your importer reads (`../07_SEED_DATA_FROM_DB_JSON.md`) |
| `db.examples_anonymised.json` | Customers, orders, payments, refunds, wallet, returns, wishlist, leads, admins — with personal data replaced | **Never.** Shape reference only. |

## `db.seed.json`

| Collection | Rows | Target | Production | Staging |
|---|---|---|---|---|
| `products` | 8 | `products` | ✅ | ✅ |
| `categories` | 7 | `categories` | ✅ | ✅ |
| `concerns` | 11 | `concerns` | ✅ | ✅ |
| `rituals` | 3 | `rituals` | ✅ | ✅ |
| `faqs` | 8 | `faqs` | ✅ | ✅ |
| `announcements` | 3 | `announcements` | ✅ | ✅ |
| `siteContent` | 1 document | `site_documents` → `siteContent` | ✅ | ✅ |
| `heroConfig` | 1 document | `site_documents` → `heroConfig` | ✅ | ✅ |
| `dealsConfig` | 1 document | `site_documents` → `dealsConfig` | ✅ | ✅ |
| `settings` | 1 document | `site_documents` → `settings` | ✅ | ✅ |
| `shipping_methods` | 1 | `shipping_methods` | ✅ | ✅ |
| `coupons` | 1 (`SAMPLE10`) | `coupons` | ❌ | ✅ — the acceptance suite needs it |
| `reviews` | 2 (flagged `isSample`) | `reviews` | ❌ | optional |

**Keep the `id` values.** Records point at each other by id inside JSON
(`rituals.steps[].productId`, `products.relatedProductIds`, `heroConfig.slides[].productId` …).

Everything in the ✅ collections is byte-for-byte what is in `db.json`, with these exceptions:

- `settings.social` — the five links were one test URL pasted five times; exported as empty
  strings (an empty link simply hides that icon on the storefront).
- `settings.shipping.shiprocketPassword` — always exported blank.
- `categories[].name` — surrounding whitespace trimmed.
- `coupons` — only `SAMPLE10`, with `usedCount` reset to 0. The other coupons in `db.json` were
  test codes (two of them 100 % off) and are not exported.
- `reviews` — only the two placeholder rows.

Still present on purpose: `{{TOKENS}}` such as `{{LAMIKAA_EMAIL}}` in settings, announcements,
FAQs and policy text (golden rule 9 — store and return them untouched), products with
`"price": null, "priceTBA": true`, and media rows flagged `"placeholder": true`.
`../07_SEED_DATA_FROM_DB_JSON.md` §3 lists what the owner will replace through the admin panel
after go-live.

## `db.examples_anonymised.json`

The collections that must **not** be imported, kept so you can see real record shapes and follow
a cascade from one record to the next (an order → its payment → its refund-ledger rows → the
wallet transaction → the return).

- Ids, amounts, statuses, timestamps, order / return / refund numbers and the links between
  records are real.
- Names, e-mail addresses, phone numbers, postal addresses and free-text notes are replaced
  with placeholders. Passwords are removed (the mock stored them in plain text; yours are
  hashed).
- These rows were produced by the **mock** backend, whose rules were looser than yours will be.
  A few are internally inconsistent — for example one payment shows `refundAmount` larger than
  `amount`, because the mock allowed a second refund your API must reject. Treat the file as a
  guide to *shape*, and `../06_BUSINESS_RULES.md` as the guide to *behaviour*.

## Regenerating

These files are a snapshot. If the catalogue or content changes before go-live, ask the
frontend owner for a fresh export (they run `node scripts/export-backend-seed.js` in the
frontend repository).
