# Acceptance suite

This folder runs the **frontend's own API layer** against your API. It is the same test the
frontend team runs (`npm run test:live` in their repository), packaged so that it works without
the rest of the React application.

- The test file: `../reference_code/src/services/api.live.test.js` (50 tests, run in order)
- The code it drives: `../reference_code/src/services/api.js` — the real client the storefront
  and the admin panel use. Nothing is mocked.

When all 50 tests pass against your **staging** API, the data layer of the storefront and the
admin panel works against your backend. What each block of tests checks is listed in
`../09_TESTING_AND_ACCEPTANCE.md` §1.4.

## ⚠ Staging only

The suite **writes**. It registers a customer, places three orders and cancels / returns /
refunds them, and creates and deletes a product, a category, a coupon, a shipping method,
reviews, an announcement, a concern, a ritual, an FAQ and two leads. Everything it creates is
tagged `LIVE-TEST-…`. The three orders (cancelled / returned) and the customer (deactivated)
cannot be deleted through the API and remain.

The runner refuses to start if `API_URL` is the production host.

## Requirements

- Node.js 18 or newer
- A staging API that is reachable over **https** and ends in `/api/v1`
- Staging data as described in `../09_TESTING_AND_ACCEPTANCE.md` §1.2 — in short: the seed from
  `../seed/db.seed.json` (it includes the `SAMPLE10` coupon the tests use), free shipping on the
  cheapest shipping method, Cash on Delivery enabled with no fee, and an admin account

## Run

```bash
cd acceptance_suite
npm install

cp .env.example .env          # Windows:  copy .env.example .env
# edit .env  →  API_URL, LIVE_ADMIN_EMAIL, LIVE_ADMIN_PASSWORD

npm run test:live
```

Useful variations (everything after `--` is passed to Jest):

```bash
npm run test:live -- --bail              # stop at the first failing test
npm run test:live -- -t "coupons"        # only tests whose name contains "coupons"
```

The tests share state and run in sequence (customer → cart → orders → admin → clean-up). After
the first failure the later ones usually fail as a consequence — **fix the first red test and
run again**. Running a single test with `-t` only works for the early, independent ones
(public reads, guest protection).

## Reading a failure

```
● Live API — https://staging…/api/v1 › products.getAll returns only visible products …
    expect(received).toBe(expected)
    Expected: "number"
    Received: "string"
      at … api.live.test.js:179
```

Open `../reference_code/src/services/api.live.test.js` at the line shown. Each assertion is one
rule from the guideline — this one is "ids are JSON numbers" (`../01_ARCHITECTURE_AND_GOLDEN_RULES.md`,
rule 3).

| What you see | Usual cause |
|---|---|
| Every test fails with `Network Error` / `ENOTFOUND` / `ECONNREFUSED` | wrong `API_URL`, staging is down, or its certificate is invalid |
| First test fails on the URL | `API_URL` is not `https://…/api/v1` |
| `401` on public reads | a public route is behind auth |
| `404` on a route | route missing, or swallowed by an `{id}` route (`../ENDPOINT_INDEX.md`, last table) |
| `TypeError: Cannot read properties of undefined` | an earlier test failed and left no data — scroll up |
| Admin tests fail at login | `LIVE_ADMIN_EMAIL` / `LIVE_ADMIN_PASSWORD` do not match a staging admin |
| `429` part-way through | login rate limit too strict for the suite (`../02_LARAVEL_SETUP_AND_CONVENTIONS.md` §9) |

## What is in this folder

| File | Purpose |
|---|---|
| `package.json` | dependencies: Jest, Babel, axios — nothing else |
| `jest.config.js` | points Jest at `../reference_code` and compiles its ES modules for Node |
| `run.js` | reads `.env`, validates it, refuses production, starts Jest |
| `.env.example` | template for your `.env` (never commit the real one) |

Keep the folder layout as delivered: this folder must stay next to `reference_code/`.
