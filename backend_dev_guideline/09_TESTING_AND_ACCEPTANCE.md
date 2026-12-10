# 09 — Testing and Acceptance

Three layers, in the order you should use them:

1. **`curl` type checks** while you build each endpoint (doc 07 §5, doc 08 §A13).
2. **The automated acceptance suite** that already exists in the frontend repository.
3. **A manual pass in the browser** with a real build pointed at staging.

---

## 1. The automated acceptance suite

`src/services/api.live.test.js` — 50 sequential tests that import the **real**
`src/services/api.js` and run it against a live API. Nothing is mocked. If this suite is green,
the frontend's data layer works against your backend.

### 1.1 It writes — staging only

The suite registers a throw-away customer, places three orders, cancels / returns / refunds
them, and creates then deletes a product, category, coupon, shipping method, review,
announcement, concern, ritual, FAQ and two leads. It tags everything `LIVE-TEST-…` and cleans up
what the API lets it delete; the three orders (cancelled / returned) and the customer
(deactivated) remain.

**Never run it against production.**

### 1.2 What staging must contain before a run

| Requirement | Why |
|---|---|
| The `staging` seed profile from doc 07 | catalogue, content, settings |
| At least one active product **with a price**; the cheapest priced product must cost **more than ₹100** and have stock ≥ 5 | the suite buys the cheapest priced product three times and applies a ₹100 deduction when refunding its return |
| The cheapest active shipping method costs ₹0 | the suite sends `shippingAmount: 0`; a server-side shipping charge would make the server total exceed the client total and the order would (correctly) be refused |
| `settings.payment`: `codEnabled: true`, `codFee: 0`, `codMinOrder: 0`, `codMaxOrder: 0` | every test order is COD |
| One active coupon with no per-user limit, not expired, `minOrderAmount` below the cheapest price (the seeded `SAMPLE10`) | coupon tests |
| At least 2 products in the hero (`heroOrder` set) | hero reorder test (skipped otherwise) |
| An admin account whose credentials you pass in | admin half of the suite |
| The `auth` rate limiter allows ≥ 10 attempts/minute | the suite logs in several times in quick succession |

### 1.3 Running it

**Without the frontend repository (hand-over folder):** use `acceptance_suite/`. It runs this
same test file, with the same `api.js`, and needs only Node 18+:

```bash
cd acceptance_suite
npm install
cp .env.example .env        # then edit .env: staging API URL + staging admin login
npm run test:live
```

It works the same on Windows, macOS and Linux, and refuses to run against the production
host. Details are in `acceptance_suite/README.md`.

**With the frontend repository:** from the project root (Node 18+; `npm install` once):

```bash
REACT_APP_API_URL=https://staging-core.lamikanaturals.com/api/v1 \
REACT_APP_USE_MOCK_API=false \
LIVE_ADMIN_EMAIL=admin@staging.example \
LIVE_ADMIN_PASSWORD='the-staging-admin-password' \
npm run test:live
```

- Environment variables given on the command line override the project's `.env` file, so
  nothing in the repository needs editing.
- The npm script uses POSIX `VAR=value command` syntax. On Windows run it from **Git Bash** or
  **WSL**, not from `cmd`/PowerShell.
- The first test asserts the URL matches `https://…/api/v1` — staging must be HTTPS and end in
  `/api/v1`.
- Tests are sequential and share state; after the first failure, later tests usually fail too.
  Fix the first red test, re-run.

### 1.4 What each block verifies

| Tests | Verifies | Doc |
|---|---|---|
| public reads | products visible only; `id` is a number; `price` number or `null` with `priceTBA`; `media`/`images`/`categoryIds`/`concerns`/`variants` are arrays; `images` mirrors `media`; by id / slug / featured / trending / category / search / reviews; hero order strictly ascending; category-by-slug and concern membership; unknown id → 404; categories active only, unknown slug → 404; announcements, concerns, rituals, content, hero config, settings, shipping, FAQs, deals, coupons | 04 §2–3 |
| guest protection | `GET /cart`, `/wishlist`, `/orders`, `/auth/user` → 401 | 02 §4 |
| customer auth | register; duplicate → 422 mentioning "email"; wrong password → 401; login stores a token and returns a user without `password`; profile update merges; address book round-trip; change password, wrong current → 401/422 (use 422) | 04 §5 |
| cart / wishlist | add, list, update quantity, remove, clear; wishlist row carries a numeric `productId` and the product name | 04 §6–7 |
| coupons | valid code returns the coupon; unknown → 404/422; below minimum → 422 | 04 §4 |
| order A | COD order created `pending` / `unfulfilled` with a timeline; listed, read by id and by number; **stock decremented** | 06 §2 |
| admin auth + dashboard | wrong password → 401; token stored; eight numeric stats | 05 §1 |
| admin orders | customer e-mail and name joined; `?userId=` filter; fulfil + tracking with a timeline event; delivered; mark paid | 05 §5 |
| payments | COD payment shows `captured` after "mark paid", amount = order total | 05 §5, 06 §2.2 |
| reviews | customer review is `pending`, hidden publicly; admin approves → public | 04 §10, 06 §9 |
| returns | create → approve → pickup → in transit → received → refund to store credit with restock; wallet credited, ledger row, payment and order updated, stock restored | 06 §7 |
| refund guard | refund above the remainder → 422 | 06 §6.4 |
| order B | coupon redemption counted; initiate → fail → initiate → complete; admin cancel with refund + restock; coupon count restored | 06 §4–6 |
| order C | customer cancel: `voided`, stock restored, second cancel rejected (409/422) | 06 §5 |
| leads | contact + newsletter created, listed, read, updated, deleted, 404 afterwards | 04 §4, 05 §10 |
| admin catalogue | product draft hidden → published → deleted; category in use → 409; coupon duplicate → 422 and `usedCount` survives an update; shipping method inactive hidden | 05 §2–3 |
| admin reviews / users | admin review has `userId: null`; reject hides it; deactivated user's login → 403 with "deactivated" | 05 §8–9 |
| settings / config | section patch merges and round-trips; unknown section → 404; deals and hero config round-trip | 05 §4 |
| announcements / concerns / rituals / content / hero order / FAQs | CRUD, reorder returns truthy, content patch keeps the section's other keys, hero order set and read back | 05 §3–4 |
| shiprocket | both endpoints answer with a status ≥ 400 | 05 §11 |
| logout | revoked customer and admin tokens are refused with 401 | 02 §4 |

---

## 2. Manual acceptance in the browser

The suite covers the data layer. It does not click through screens. Before go-live, the
frontend developer builds against staging and walks this list. (The default build offers Cash
on Delivery only. To exercise the card/UPI rows as well, use `ONLINE_PAYMENTS_MODE=mock` on the
staging API **and** build the frontend with `REACT_APP_ENABLE_ONLINE_PAYMENTS=true`.)

### 2.1 Storefront

- [ ] Home page: hero carousel shows the products in the admin's order; announcement bar; shop
      by category / concern; rituals; testimonials band (after at least one approved review)
- [ ] Shop, category page (including a parent category listing its sub-categories' products),
      concern filter, search overlay and search results
- [ ] Product page by slug; "Price on launch" product cannot be added to the cart
- [ ] Rituals list and a ritual page; an unknown ritual URL shows "not found", not an error panel
- [ ] About, Why Lamikaa, Contact, FAQ, the four policy pages render the admin's text
- [ ] Register → log in → log out → log in with "Remember me" → close and reopen the browser
- [ ] Guest adds to cart → logs in → cart is still there; log in on a second browser → same cart
- [ ] Wishlist add / remove; survives logout + login
- [ ] Checkout: saved address and new address; coupon apply / remove; invalid coupon shows a
      reason; shipping method; COD; place order → confirmation page shows the same totals
- [ ] Checkout with store credit (partial and full)
- [ ] Refreshing `/order-confirmation/<number>` still shows the order
- [ ] My Orders: timeline, tracking link after the admin ships, cancel while processing, review
      after delivery (with photos), raise a return within 7 days
- [ ] Profile: edit name/phone, add / edit / delete / default address, change password (wrong
      current password shows an error and does **not** log the customer out), wallet history
- [ ] Contact form and newsletter signup arrive in Admin → Leads
- [ ] Special Offers page appears when enabled in the admin and lists active coupons

### 2.2 Admin panel (`/admin`)

- [ ] Login; wrong password message; session survives a page refresh; logout
- [ ] Dashboard tiles, recent orders, low stock
- [ ] Products: create with media links, variants and every field; edit; draft toggle hides it
      from the storefront; delete
- [ ] Categories: create parent and child; menu toggles; delete blocked while in use
- [ ] Concerns, Rituals (with a collection), Announcements (scheduled window), FAQs — create,
      edit, reorder by drag, delete; changes appear on the storefront after a reload
- [ ] Home & Hero: reorder slides, change background, edit a headline → storefront hero follows
- [ ] Content: edit a paragraph in About and one policy → storefront follows
- [ ] Special Offers: enable / disable
- [ ] Orders: fulfil with tracking, mark delivered, mark COD paid, edit address, print invoice,
      cancel (unshipped, and shipped with recall), initiate → complete refund, initiate → fail
- [ ] Returns: approve, schedule pickup, in transit, received, process refund with deduction and
      restock; reject; create a return by order number
- [ ] Payments: transactions and refunds tabs agree with what was done in Orders / Returns;
      direct refund; over-refund blocked
- [ ] Coupons: create, edit (usage count unchanged), usage bar moves after an order, delete
- [ ] Shipping: add a method with a free-shipping threshold → checkout shows it
- [ ] Reviews: approve / reject / feature; write a review as admin with avatar and photos
- [ ] Users: deactivate → that customer is logged out and cannot log in; reactivate
- [ ] Leads: update status and notes; delete
- [ ] Settings: store info, currency, tax mode, COD rules, social links → storefront footer,
      prices and checkout follow without a redeploy

### 2.3 Cross-checks after the pass

- [ ] Sum of each customer's wallet ledger equals `users.store_credit`
- [ ] Every order has exactly one payment row
- [ ] No product has negative stock
- [ ] `products.rating` / `total_reviews` match the approved reviews
- [ ] `storage/logs/laravel.log` has no errors from the session

---

## 3. Suggested backend tests (PHPUnit / Pest)

The money paths deserve their own tests in the Laravel project, independent of the frontend:

| Test | Assert |
|---|---|
| order totals | the two worked examples in doc 06 §2.4 produce exactly those figures |
| stock race | two concurrent orders for the last unit: one succeeds, one gets 422, stock ends at 0 |
| price tampering | client sends `price: 1` → order is priced from the database |
| "never charge more" | client `total` lower than the server's → 422; higher → accepted at the server's figure |
| coupon limits | usage limit, per-user limit (with a restored redemption), expiry, minimum |
| cancel matrix | each row of doc 06 §5.1 for both actors |
| refund lifecycle | initiate → complete, initiate → fail → initiate, over-refund, double complete |
| return cascade | partial vs full return; coupon restored only on full; store-credit credited once when the request is repeated |
| wallet | ledger sum equals cached balance after every scenario; a debit can never exceed the balance |
| rating | approve / reject / edit / delete each recompute the aggregate; sample rows excluded |
| auth isolation | admin token on a customer route and customer token on an admin route → 401 |
| ownership | customer A cannot read customer B's order, return, cart line or wishlist row |
| serialisation | ids are ints, money is numeric, booleans are booleans, empty lists are `[]` |
