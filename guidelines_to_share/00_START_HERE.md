# LAMIKAA NATURALS — Backend Hand-over Package

**For:** the backend developer
**To build:** a Laravel + MySQL API, hosted on Cloudways at `https://core.lamikanaturals.com/api/v1`
**Prepared from:** frontend commit `4bf6e36` (2 Dec 2026)

You do not have — and do not need — the frontend repository. Everything required to build,
seed, test and deploy the backend is in this folder.

---

## 1. The job in five sentences

A React storefront and admin panel are finished and running against a mock backend.
You are building the real backend so that the same frontend works in production with **no
frontend code changes** — the frontend owner will only set your base URL and build.
The frontend is therefore the specification: every URL, method, request body and response field
in these documents was read out of the frontend's API client, which is included here.
On localhost much of the business logic (payments, refunds, wallet, coupons, stock, ratings)
runs in the browser; in production **your server must do all of it** inside single requests.
You are done when the included acceptance suite passes on staging and the checklist in
section 6 is complete.

## 2. What is in this folder

```
guidelines_to_share/
├── 00_START_HERE.md                     ← you are here
├── README.md                            index of the guideline + definition of done
├── 01_ARCHITECTURE_AND_GOLDEN_RULES.md  how the frontend talks to you; 14 rules that break the UI if missed
├── 02_LARAVEL_SETUP_AND_CONVENTIONS.md  project setup, customer/admin tokens, CORS, error format, routes
├── 03_DATABASE_SCHEMA.md                every table and column, mapped to the JSON
├── 04_API_PUBLIC_AND_CUSTOMER.md        storefront endpoints with request/response examples
├── 05_API_ADMIN.md                      admin panel endpoints
├── 06_BUSINESS_RULES.md                 order totals, stock, coupons, wallet, cancel, refunds, returns
├── 07_SEED_DATA_FROM_DB_JSON.md         loading the real catalogue and content
├── 08_DEPLOYMENT_CLOUDWAYS.md           hosting on Cloudways
├── 09_TESTING_AND_ACCEPTANCE.md         how your work is accepted
├── 10_OPEN_DECISIONS_AND_KNOWN_GAPS.md  open business decisions and their defaults
├── 11_SCREENS_AND_THEIR_API_CALLS.md    which screen calls which endpoint, and how often
├── ENDPOINT_INDEX.md                    all 130 routes on one page — your routes checklist
│
├── reference_code/                      read-only files from the frontend (same paths as the repo)
│   ├── README.md                        what each file is for
│   ├── server.js, env.production.txt, env.example.txt
│   └── src/ …                           services/api.js is THE contract
│
├── seed/
│   ├── README.md
│   ├── db.seed.json                     catalogue + content + configuration → import this
│   └── db.examples_anonymised.json      orders, payments, returns … → shape reference, never import
│
└── acceptance_suite/                    runs the frontend's own API test against your staging API
    ├── README.md
    ├── package.json, jest.config.js, run.js, .env.example
```

**About file paths in the documents.** The guideline was written inside the frontend
repository, so it refers to files as `src/services/api.js`, `src/pages/Checkout/Checkout.js`
and so on. In this package those files are under **`reference_code/`** with the same path:

| The documents say | Open |
|---|---|
| `src/…/anything.js` | `reference_code/src/…/anything.js` |
| `server.js` | `reference_code/server.js` |
| `db.json` | `seed/db.seed.json` (and `seed/db.examples_anonymised.json` for the collections that are not imported) |
| `.env.production` | `reference_code/env.production.txt` |
| "run `npm run test:live` in the frontend project" | `acceptance_suite/` — see its README |
| `src/pages/Admin/*.js`, `CartDrawer.js`, `Cart.js` and other screens not in `reference_code/` | not included; the documents already contain everything those files would tell you |

## 3. Suggested order of work

| Step | Do | Read |
|---|---|---|
| 1 | Read the rules before writing code | `README.md`, `01`, then skim `11` and `ENDPOINT_INDEX.md` |
| 2 | Create the Laravel project, guards, envelope, CORS, error handling | `02` |
| 3 | Migrations and models | `03` |
| 4 | Importer for `seed/db.seed.json`; seed a **staging** database | `07`, `seed/README.md` |
| 5 | Public read endpoints (catalogue, content, configuration). Check types with `curl` | `04` §1–3, `07` §5 |
| 6 | Customer auth, cart, wishlist | `04` §5–7 |
| 7 | **Order placement** — the centre of the system | `06` §2, `04` §8, `reference_code/src/pages/Checkout/Checkout.js` |
| 8 | Admin auth and catalogue CRUD | `05` §1–4 |
| 9 | Admin orders, cancel, refunds, returns, payments, wallet | `05` §5–7, `06` §3–8 |
| 10 | Reviews, users, leads, dashboard | `04` §10, `05` §8–10, `06` §9 |
| 11 | Deploy staging to Cloudways; run the acceptance suite until green | `08` part A, `09`, `acceptance_suite/README.md` |
| 12 | Hand staging to the frontend owner for the browser checklist | `09` §2 |
| 13 | Production: fresh database, production seed, real admin, go-live checklist | `07`, `08` part C |

Run the acceptance suite early (from step 5 onward) — its first tests cover only public reads,
and each later block switches from red to green as you build.

## 4. Things that are easy to get wrong (read these twice)

1. **JSON is camelCase in both directions.** `firstName`, `minOrderAmount`, `fulfillmentStatus`.
2. **No pagination anywhere.** Every list is a complete, plain array in `data`.
3. **Types are strict.** Ids and money are JSON numbers, flags are `true`/`false`, empty lists
   are `[]`. A `0` for `isActive` makes a draft product visible; a `"3"` for `productId` breaks
   the wishlist.
4. **`price: null` is valid** (a product not yet on sale). Never turn it into `0`.
5. **`401` only for a bad or missing token.** Anything else that returns `401` logs the user
   out — a wrong current password is `422`.
6. **Never trust money or payment status from the browser.** Recompute every order from your
   database (`06` §2).
7. **One request, whole cascade, one transaction** — placing, cancelling, refunding, returning.
8. **`PATCH` merges; `PUT /auth/user` also merges; settings and content sections merge.**
9. **Error `message`s are shown to customers word for word.** Write sentences.
10. **Disable Varnish for the API application on Cloudways** (`08` §A7).
11. **Online card/UPI payments are refused in production for now** (`ONLINE_PAYMENTS_MODE`,
    `10` §1) — the storefront offers Cash on Delivery and store credit only.

## 5. Decisions and defaults

`10_OPEN_DECISIONS_AND_KNOWN_GAPS.md` §8 lists ten business questions for the store owner
(payments, e-mails, review image storage, token lifetime …). **Each has a default so you are
never blocked** — build to the default unless told otherwise, and say which defaults you used
when you hand over.

If something in these documents contradicts `reference_code/src/services/api.js`, the code
wins. Tell the frontend owner so the document can be corrected — do not guess silently.

## 6. What to hand back

**For staging**

- [ ] Staging base URL (https, ending in `/api/v1`) and a staging admin login
- [ ] `acceptance_suite` result: all 50 tests passing (paste the summary), or the list of any
      test you believe is wrong, with your reasoning
- [ ] The defaults from `10` §8 you built to, and anything you deliberately did differently
      from the guideline
- [ ] CORS allows the origin the frontend owner will test from (ask them for it)

**For production**

- [ ] Base URL `https://core.lamikanaturals.com/api/v1` live over HTTPS
- [ ] Production admin e-mail (password sent separately, by a secure channel)
- [ ] Confirmation of each item in the backend go-live checklist (`08` part C)
- [ ] Database: catalogue and content from `seed/db.seed.json`; no sample coupon, no sample
      reviews, no test customers or orders
- [ ] How to run: migrations, the importer, `admin:create`, `user:reset-password`
- [ ] Where logs and backups are, and how a database restore is done
- [ ] Repository access (or an archive) for the Laravel project

## 7. What you were deliberately not given

- **The rest of the frontend** (layout, styling, the other screens) — not needed for the API.
- **The raw `db.json`** — it contains test customers' names, e-mail addresses, phone numbers,
  postal addresses and plain-text passwords. `seed/db.seed.json` has everything you need to
  import, and `seed/db.examples_anonymised.json` shows the shape of the rest.
- **Production credentials** of any kind. You create the admin account; SMTP and payment keys
  come from the owner when those features are switched on.

## 8. Not verified

These documents were derived from the frontend code and its mock backend; the Laravel snippets
in `02` are reference code that has not been executed, and the Cloudways steps in `08` come
from Cloudways' documentation rather than from this project's server. The acceptance suite's
packaging was checked (it installs, loads the API client and runs), but it has not yet been run
against a real implementation of this API — yours will be the first.
