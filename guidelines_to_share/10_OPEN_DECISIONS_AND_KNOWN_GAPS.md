# 10 — Open Decisions and Known Gaps

This document is for **the owner, the frontend developer and the backend developer together**.
It lists what the current frontend does *not* do, what cannot be solved by the backend alone,
and the business decisions the backend developer needs before go-live. Where a decision is
pending, a **default** is given so that work is not blocked.

---

## 1. Online payments — the checkout has no payment gateway yet  ⚠ most important

### 1.1 What the code does today

`src/pages/Checkout/Checkout.js` offers five methods: Card, UPI, Net Banking, Wallet, Cash on
Delivery. For the four online methods it shows input fields, but — in the file's own words —
*"The payment forms are still mock fields — nothing here is read, validated or submitted,
because there is no gateway on this branch."* On "Place order" it simply posts:

```js
paymentMethod: fullyCovered ? "store_credit" : paymentMethod,
paymentStatus: nothingDue ? "paid" : paymentMethod === "cod" ? "pending" : "paid",
// nothingDue = nothing left to pay (store credit covers it, or the order totals zero)
```

So an order paid "by card" is recorded as **paid** although no money moved. There is no
Razorpay/Stripe script in the frontend, no key in `.env.production`, and no call to any payment
endpoint.

> **Update, 2 Dec 2026 — the frontend now hides these four methods by default.**
> A build switch was added: `REACT_APP_ENABLE_ONLINE_PAYMENTS` (read in
> `src/utils/constants.js` as `ONLINE_PAYMENTS_ENABLED`). It is `false` in `.env`,
> `.env.example` and `.env.production`, so the checkout offers **Cash on Delivery and store
> credit only**, the footer's "We accept" row shows only the COD mark, and a customer can no
> longer select a method the live API would refuse. Setting it to `true` and rebuilding brings
> the four mock methods back (useful with `ONLINE_PAYMENTS_MODE=mock` on staging).
> The backend rule below is unchanged — the server must still refuse online methods in
> production, because a request can be sent without the official frontend.

### 1.2 What this means for production

If the live API accepted that request as-is, anyone could choose "Card" and receive goods for
free. The backend therefore **must not trust `paymentStatus` from the browser** (doc 06 §2.3),
and behaviour for online methods is controlled by one setting:

| `ONLINE_PAYMENTS_MODE` | Online methods at checkout | When |
|---|---|---|
| `disabled` **(default for production)** | refused: `422` "Online payment is not available yet. Please choose Cash on Delivery." | launch without a gateway |
| `mock` | accepted and marked paid, exactly like localhost | staging / demo **only** |
| `razorpay` | real payment | after §1.3 is built |

With `disabled`, Cash on Delivery and store credit work fully, which is exactly what the
default frontend build now offers.

Two consequences of a COD-only checkout that the backend should know about:

- If the admin switches COD off, or an order falls outside the COD minimum/maximum, the
  checkout tells the customer that no payment method is available and does not send the order.
- An order whose total is zero (a coupon for the full amount) has nothing to collect. The
  checkout sends it with `paymentMethod: "cod"`, `paymentStatus: "paid"`, `total: 0`; the server
  should accept it as paid (doc 06 §2.1 step 8).

### 1.3 Decision needed from the owner

| Option | Backend work | Frontend work | Result |
|---|---|---|---|
| **A. Launch with COD only** | none beyond this guide | **done** — the options are hidden by default (see the update above) | live quickly; online payments later |
| **B. Integrate Razorpay before launch** | endpoints below + webhook | load Razorpay Checkout, call the endpoints | full online payments |

**Proposed design for option B** (to be agreed with the frontend developer before either side
builds it — these routes are **not** called by today's frontend):

```
POST /orders                                    as today → order created with paymentStatus "pending",
                                                payment row "pending", stock held
POST /payments/razorpay/order   { orderId }     server creates a Razorpay Order for amountPayable
                                                → { keyId, razorpayOrderId, amount, currency, name, prefill }
        … browser opens Razorpay Checkout …
POST /payments/razorpay/verify  { orderId, razorpay_order_id, razorpay_payment_id, razorpay_signature }
                                                server verifies the HMAC signature with the key SECRET
                                                → payment "captured", order "paid", timeline entry → Order
POST /webhooks/razorpay                         (server-to-server, signature-verified) payment.captured /
                                                payment.failed / refund.processed — the source of truth
                                                if the browser closes before /verify
```

Plus: a scheduled job that cancels unpaid online orders after ~30 minutes and returns their
stock; `original_payment` refunds call Razorpay's refund API at "initiate" and are completed by
the `refund.processed` webhook. The key **secret** lives only in the backend `.env`; the public
key id may be exposed through `GET /settings → payment.razorpayKeyId`.

The backend `POST /payments/razorpay/order` and `POST /payments/razorpay/verify` endpoints are
implemented. The first creates the gateway order from the server-stored payable amount; the
second verifies the Checkout signature and records the payment. The current storefront does not
call them yet. The internal order service also supports fetching a Razorpay order, updating its
notes, and fetching its payments; these operations are not exposed as HTTP routes. Webhooks
remain unimplemented.

**Default until decided:** `ONLINE_PAYMENTS_MODE=disabled` in production, `mock` in staging.

---

## 2. Server error messages on screen — fixed in the frontend (2 Dec 2026)

**What the problem was.** For an HTTP error, axios's own `error.message` is
`"Request failed with status code 422"`. Many screens printed that instead of the sentence the
server sent, so against the live API a refused coupon or a blocked admin action would have shown
a status line. Localhost hid the problem because the mock branch throws its own
`Error("Coupon has expired")`.

**What was changed.** The helper that extracts the server's `message` now lives in
`src/utils/errorMessage.js` (still re-exported from `services/api.js`) and is used everywhere a
failure is shown:

| Place | Now shows |
|---|---|
| Apply coupon — cart drawer, cart page, checkout | the server's `message` ("Coupon has expired") |
| Every admin error pop-up / toast (orders, returns, payments, products, categories, coupons, shipping, reviews, users, leads, content, hero, FAQs, rituals, concerns, announcements, settings, special offers) | the server's `message` |
| Admin → Categories → delete | a `409` is shown as the calm "Category in use" notice, with your message |
| Place order | the server's reason on a 4xx ("Only 2 left of Black Rice Face Mask."), both in the alert and in the checkout's failure panel; its own generic line for a 5xx or a network failure |
| Cancel order, raise a return, submit a review (customer) | the server's reason on a 4xx; the screen's own line otherwise |

**What this means for the backend.** The `message` field of every `4xx` response is now read by
a customer or the admin, word for word. Write each one as a complete, polite sentence that makes
sense on its own, in the store's voice — not `"Validation failed"`, not `"ERR_STOCK"`, not a
field name. For `5xx` the frontend shows its own wording, so those only need to be safe.

## 3. Features that do not exist in the frontend (do not build server sides for them yet)

| Feature | Current state | Interim solution |
|---|---|---|
| Forgot / reset password | The link says "Password reset isn't available yet." | `php artisan user:reset-password {email}` for support (doc 07 §4) |
| E-mail verification on signup | none | — |
| Guest checkout | not possible — checkout requires login at step 1 | — |
| File upload for product / category / hero images | none — the admin pastes image URLs (Cloudinary) | — |
| Admin user management, roles, permissions | one `super_admin`; no screen | `php artisan admin:create` |
| Shiprocket shipping automation | two API functions exist, no screen calls them | return `501` (doc 05 §11) |
| Notification preferences for customers | profile shows an explanatory empty state | — |
| "Helpful" votes on reviews | `helpfulCount` is displayed but nothing increments it | keep at `0` |
| Editing `settings.notifications`, `settings.seo`, Razorpay/Stripe keys | no form sends these sections | values come from the import; change them in the database if needed |
| Server-side pagination / filtering | everything is loaded whole | see §7 |

---

## 4. E-mails

The mock sends no e-mail at all, so the frontend expects none. In production customers will
expect at least an order confirmation. `settings.notifications` already holds the switches:

```json
{ "orderConfirmationEmail": true, "shippingUpdateEmail": true, "adminNewOrderEmail": true,
  "adminEmail": "…", "lowStockAlert": true, "lowStockEmail": "…" }
```

| E-mail | Trigger | To | Decision |
|---|---|---|---|
| Order confirmation | `POST /orders` succeeded | customer | recommended for launch |
| New order alert | same | `notifications.adminEmail` | recommended for launch |
| Shipped, with tracking link | admin sets `shippingStatus: "shipped"` | customer | recommended |
| Order cancelled / refund initiated / refund completed | doc 06 §5–6 | customer | optional |
| Return received / refunded | doc 06 §7 | customer | optional |
| Low stock | a product's stock falls to or below its threshold | `notifications.lowStockEmail` | optional |
| Contact-form message received | `POST /leads/contact` | admin | optional |

Rules: always queued, never able to fail the request; skip any recipient that is blank or still
contains a `{{TOKEN}}`; links point to `FRONTEND_URL` (e.g. `/orders`).

**Needed from the owner:** SMTP provider and credentials, the "from" address, and approval of
the wording. **Default:** build the first three with simple text templates; send only when SMTP
is configured.

---

## 5. Values that live in two places

| Value | Frontend | Backend | If they differ |
|---|---|---|---|
| Return window (7 days) | `STOREFRONT_CONFIG.returnsWindowDays` in `src/theme/tokens.js` | `RETURN_WINDOW_DAYS` | the "Return" button and the server's acceptance disagree |
| Show sample reviews (off) | `brand.flags.showSampleReviews` in `src/config/brand.js` | `REVIEWS_INCLUDE_SAMPLE` | card ratings and product-page reviews disagree |
| Review photo limit (3) and size | `src/utils/imageFile.js` | validation in the review endpoints | uploads rejected unexpectedly |
| Password minimum (6) | signup form | validation rule | signup form accepts what the server refuses |

Changing any of them is a change on both sides.

---

## 6. Behaviour that is *better* on the live API than on localhost (intended differences)

| Area | Localhost (mock) | Live API |
|---|---|---|
| Stock | never reduced when an order is placed | reduced on order, restored on cancel / return |
| Passwords | plain text in `db.json` | hashed |
| Prices at checkout | whatever the browser sends is stored | recomputed from the database |
| A customer reading another customer's order by id | possible | refused |
| Email case | historically case-sensitive | always case-insensitive |
| Store credit overspend | silently capped | refused with a message |
| Cart price after a price change | stale snapshot | live price |
| Deleting a row | mock server needed a special safe-delete patch | ordinary delete |

None of these needs a frontend change.

---

## 7. Scaling note — no pagination

Every list is fetched whole. That is right for a catalogue of 8 products and the first thousands
of orders. The endpoints that will grow without bound are `GET /admin/orders`,
`GET /admin/payments`, `GET /admin/refunds`, `GET /admin/returns`, `GET /admin/reviews`,
`GET /admin/users`, `GET /admin/leads` — and `GET /admin/orders` is also polled by the admin
header for its notification bell and loaded by the dashboard.

Until the frontend supports paging: keep these queries lean (no N+1, indexed sort), enable gzip
on the API, and watch payload size. When `GET /admin/orders` approaches ~2–3 MB, plan a
coordinated change (server-side pagination + filters, and a small `/admin/notifications`
endpoint for the bell). Do **not** paginate unilaterally — the admin screens would silently show
only the first page.

---

## 8. Decisions needed from the owner — summary

| # | Question | Default used in this guide |
|---|---|---|
| 1 | Online payments at launch: COD only, or Razorpay first? (§1) | COD + store credit only; online methods refused by the API and hidden by the frontend |
| 2 | Which transactional e-mails, from which address, via which SMTP? (§4) | confirmation + admin alert + shipped; sent once SMTP is configured |
| 3 | Review photos: keep as base64 in the database, or store as files on the server / Cloudinary? | files on the API server's public disk, URL returned |
| 4 | "Total revenue" on the dashboard: all orders (as on localhost) or only paid, non-cancelled ones? | all orders, to match localhost |
| 5 | May the admin create a return after the 7-day window? | yes (support exception); customers cannot |
| 6 | Refunds to "original payment method": manual by the admin (as designed) or automatic through the gateway? | manual two-step (initiate → complete) |
| 7 | Order number format | `ORD-YYYYMMDD-XXXX`, generated by the server |
| 8 | Real coupons, shipping charges, stock quantities, contact details, social links, policy text (doc 07 §3) | entered by the owner in the admin panel after go-live seed |
| 9 | Exact storefront domain(s) for CORS — `lamikanaturals.com`, `www.`, both? | both |
| 10 | Token lifetime: customer 24 h / 30 days with "Remember me"; admin 12 h | as stated |

---

## 9. Notes for the frontend developer / owner (not backend work)

- `brand.seo.siteUrl` in `src/config/brand.js` is still the placeholder `{{LAMIKAA_DOMAIN}}`.
  Set it, run `npm run sitemap`, and uncomment the `Sitemap:` line in `public/robots.txt`
  before the production build (see the README, "Deployment").
- The API domain in `.env.production` is spelled `lamikanaturals.com` (one "a" after "lamik"),
  while the brand is LAMIKA**A**. Make sure the DNS record and the SSL certificate use exactly
  the spelling in `.env.production`, otherwise every API call fails.
- `.env.production` sets `REACT_APP_ENABLE_ANALYTICS=true`; analytics ids come from
  `settings.seo` and are blank today.
- The README still lists the mock admin login (`admin@store.com / admin123`). It must not exist
  in production.
- `npm run test:live` in the README says it uses `.env.local`; under Jest, Create React App does
  not read `.env.local`. Pass the variables on the command line as shown in doc 09 §1.3.
