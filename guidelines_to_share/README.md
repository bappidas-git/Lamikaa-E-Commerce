# LAMIKAA NATURALS — Backend Developer Guideline

**Stack to build:** Laravel (API only) + MySQL, hosted on Cloudways
**Base URL to deliver:** `https://core.lamikanaturals.com/api/v1`
**Consumer:** the React storefront + admin panel in this repository (`src/`)
**Written against commit:** `cdbc897` on `main` (2 Dec 2026), plus the frontend fixes made the
same day (server error messages on screen; online payment methods hidden by default — doc 10 §1–2)

---

## 1. What you are being asked to do

The storefront and the admin panel are **finished and working** on `localhost` against a mock
backend (JSON Server reading `db.json`). Your job is to build the real backend so that the same
frontend works in production **without a single code change on the frontend side**.

The frontend developer will only do three things after you finish:

1. Put your base URL in `.env.production` (it is already there:
   `REACT_APP_API_URL=https://core.lamikanaturals.com/api/v1`, `REACT_APP_USE_MOCK_API=false`).
2. Run `npm run build`.
3. Upload the `build/` folder to a separate Cloudways application.

That means **the frontend is the specification**. Every URL, HTTP method, request body and
response field in these documents was read out of `src/services/api.js` (the single file through
which every screen talks to the backend) and out of the screens that call it. Where this guide and
the code ever disagree, the code wins — tell the frontend developer so the guide can be corrected.

## 2. How the frontend switches between mock and live

`src/services/api.js` has two branches inside every function:

```js
if (IS_MOCK_API) { /* talks to JSON Server (db.json) */ }
/* otherwise: talks to YOUR Laravel API */
```

The live branch already exists for all ~140 functions. You are implementing the server side of
calls that are already written. In mock mode a lot of business logic (payment rows, refunds, the
wallet ledger, coupon counters, stock, review averages) runs **in the browser**. In live mode the
frontend sends one request and expects **the server to do all of that work** inside the same call.
[06_BUSINESS_RULES.md](06_BUSINESS_RULES.md) lists every one of those server-side duties.

## 3. Reading order

| # | Document | What it gives you |
|---|---|---|
| 01 | [01_ARCHITECTURE_AND_GOLDEN_RULES.md](01_ARCHITECTURE_AND_GOLDEN_RULES.md) | How the frontend talks to you, and the 14 rules that break the UI if you miss them. **Read first.** |
| 02 | [02_LARAVEL_SETUP_AND_CONVENTIONS.md](02_LARAVEL_SETUP_AND_CONVENTIONS.md) | Project setup, packages, two-token auth (customer / admin), CORS, response envelope, error handling, route skeleton |
| 03 | [03_DATABASE_SCHEMA.md](03_DATABASE_SCHEMA.md) | Every MySQL table, column, type, index — and how each maps to the JSON the frontend expects |
| 04 | [04_API_PUBLIC_AND_CUSTOMER.md](04_API_PUBLIC_AND_CUSTOMER.md) | Storefront endpoints: catalogue, content, auth, cart, wishlist, orders, wallet, reviews, returns, coupons, leads |
| 05 | [05_API_ADMIN.md](05_API_ADMIN.md) | Admin panel endpoints: every screen under `/admin` |
| 06 | [06_BUSINESS_RULES.md](06_BUSINESS_RULES.md) | Order placement, stock, coupons, wallet, cancellation, refunds, returns, reviews — the logic the server must own |
| 07 | [07_SEED_DATA_FROM_DB_JSON.md](07_SEED_DATA_FROM_DB_JSON.md) | How to load the real catalogue and content from `db.json` into MySQL, and what must **not** be imported |
| 08 | [08_DEPLOYMENT_CLOUDWAYS.md](08_DEPLOYMENT_CLOUDWAYS.md) | Hosting the API on Cloudways, and how the frontend build is deployed next to it |
| 09 | [09_TESTING_AND_ACCEPTANCE.md](09_TESTING_AND_ACCEPTANCE.md) | The automated acceptance suite that already exists in this repo, plus a manual checklist |
| 10 | [10_OPEN_DECISIONS_AND_KNOWN_GAPS.md](10_OPEN_DECISIONS_AND_KNOWN_GAPS.md) | Things the owner must decide and things the current frontend does not do yet (online payment gateway is the big one) |
| 11 | [11_SCREENS_AND_THEIR_API_CALLS.md](11_SCREENS_AND_THEIR_API_CALLS.md) | Which endpoints each storefront and admin screen calls, and how often — the view from the browser |
| — | [ENDPOINT_INDEX.md](ENDPOINT_INDEX.md) | One-page list of all 130 routes — use it as your `routes/api.php` checklist |

## 4. Reference files you will need

Throughout these documents, file paths such as `src/services/api.js` are paths in the
**frontend repository**.

> **If you received the hand-over folder (`guidelines_to_share/`) instead of the repository:**
> the same files are in `reference_code/` under the same paths
> (`src/services/api.js` → `reference_code/src/services/api.js`), the data is in `seed/`, and a
> ready-to-run copy of the acceptance test is in `acceptance_suite/`. Start with
> `00_START_HERE.md` in that folder.

| File | Why you need it |
|---|---|
| `src/services/api.js` | **The contract.** Every call the frontend makes. Read the live branch of each function. |
| `src/services/api.live.test.js` | **The acceptance test.** 50 end-to-end tests that drive the real `api.js` against your API. When it passes, you are essentially done. See doc 09. |
| `db.json` (hand-over folder: `seed/db.seed.json`) | The data the site runs on today. Source for your seeders, and the exact shape of every record. |
| `src/utils/product.js` | How the frontend normalises a product (what it tolerates, what it requires) |
| `src/pages/Checkout/Checkout.js` | The order-total arithmetic the server must reproduce |
| `src/utils/returns.js`, `src/utils/orderStatus.js` | Status vocabularies and the refund arithmetic |
| `src/utils/errorMessage.js` | How your error `message` reaches the screen |
| `src/context/*.js` | How the cart, wishlist, session and orders are synchronised with the API |
| `server.js` | The mock server. Only useful to see how deletes behave today. |

## 5. Definition of done

You are finished when **all** of these are true:

- [ ] Every route in [ENDPOINT_INDEX.md](ENDPOINT_INDEX.md) exists under `https://core.lamikanaturals.com/api/v1`.
- [ ] `npm run test:live` (doc 09) passes against a **staging** copy of the API.
- [ ] The manual checklist in doc 09 passes on staging with a real browser build.
- [ ] The production database contains the real catalogue and content (doc 07), **no** sample
      customers / orders / payments, and one admin whose password is **not** `admin123`.
- [ ] CORS allows the storefront domain(s); HTTPS is forced; `APP_DEBUG=false`.
- [ ] Varnish is disabled for the API application on Cloudways (doc 08 explains why).
- [ ] Daily database backups are on.
- [ ] The decisions in doc 10 have been answered by the owner — especially §1 (online payments).

## 6. Three things to know before you write any code

1. **JSON is camelCase in both directions.** The frontend sends `firstName`, `minOrderAmount`,
   `fulfillmentStatus` and expects the same back. Your database can be snake_case; your API
   Resources translate. The only snake_case fields in the whole API are Laravel's own
   `password_confirmation` and `current_password`.
2. **Lists are never paginated.** Every list endpoint returns the **complete array** in `data`.
   The frontend filters, sorts, searches and pages in the browser. A `->paginate(15)` anywhere
   will silently hide data from the admin.
3. **Types are strict.** `id` and every `…Id` must be a JSON **number**. Money must be a JSON
   **number** (not the string `"390.00"` that MySQL `DECIMAL` gives you by default). Booleans
   must be `true`/`false` (not `1`/`0`) — the storefront checks `isActive !== false`, so a `0`
   reads as *visible*.

The remaining rules are in doc 01.
