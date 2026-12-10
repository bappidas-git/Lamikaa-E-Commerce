# 11 — Screens and the API Calls They Make

You will build this API without being able to run the frontend. This document is the view from
the browser: for every screen, which endpoints it calls when it opens and which it calls when
someone clicks. Use it to understand load, to decide what to cache and index, and to follow a
bug report ("the Returns screen shows nothing") back to a route.

All paths are relative to `https://core.lamikanaturals.com/api/v1`.

---

## 1. Calls made on *every* page (storefront **and** admin)

The React app wraps every route in the same providers, so these fire on each full page load
whatever the URL is:

| Call | When | Notes |
|---|---|---|
| `GET /settings` | on load, **again every time the browser tab regains focus**, and after the admin saves settings | The most frequent request in the system. Cache it. |
| `GET /cart` | on load, if a customer is logged in | followed by the cart sync below |
| `GET /wishlist` | on load, if a customer is logged in | |
| `GET /orders` | on load, if a customer is logged in | |

A customer session is restored from browser storage without calling the API; `GET /auth/user`
is not called on page load.

**Cart sync** (logged-in customers): about 600 ms after any change to the cart, the browser
sends `GET /cart`, then one `DELETE /cart/{id}` per existing line, then one `POST /cart` per
line now in the cart. Adding one product to a 3-line cart is therefore 1 + 3 + 4 = 8 requests.

## 2. Calls made on every *storefront* page

| Call | Made by |
|---|---|
| `GET /faqs` | FAQ provider |
| `GET /deals/config` | decides whether the "Offers" link is shown |
| `GET /announcements` | announcement bar |
| `GET /categories`, `GET /concerns`, `GET /products/hero`, `GET /rituals` | header menu |
| `GET /categories`, `GET /products/hero`, `GET /rituals` | mobile menu |
| `GET /categories`, `GET /rituals` | footer |
| `GET /products`, `GET /reviews/testimonials?limit=60&includeSample=0` | "What our customers say" band (on most pages) |

So a first visit to any storefront page issues roughly 12–15 `GET`s in parallel before the page's
own data. They are all public, all cacheable, and several are duplicates of each other
(`/categories` three times). A short server-side cache on these eight routes removes most of the
database load of the whole site.

## 3. Storefront screens

| Screen (URL) | On open | On action |
|---|---|---|
| **Home** `/` | `GET /products`, `/products/hero`, `/categories`, `/concerns`, `/rituals`, `/content`, `/hero/config` (and `/products/featured` only if no product is in the hero) | — |
| **Shop** `/shop`, **Category** `/category/{slug}`, **Search** `/search` | `GET /products`, `/categories`, `/concerns` — filtering, sorting and searching happen in the browser | — |
| **Search overlay** | `GET /products`, `/categories`, `/concerns` when opened | — |
| **Product** `/product/{slug}` | `GET /products/slug/{slug}` (falls back to `/products/{id}` for old numeric links), `GET /products/{id}/reviews?includeSample=0`, `GET /products` (related products), `GET /rituals` | add to cart / wishlist → §1 sync, `POST /wishlist` |
| **Rituals** `/rituals` | `GET /rituals`, `GET /products` | — |
| **Ritual** `/rituals/{slug}` | `GET /rituals/slug/{slug}`, `GET /products` | — |
| **About, Why Lamikaa, Contact** | `GET /content` | Contact form → `POST /leads/contact` |
| **FAQ** `/faq` | `GET /content/faqPage` (+ the global `/faqs`) | — |
| **Policy pages** | `GET /content/policies` | — |
| **Special offers** `/special-offers` | `GET /products`, `/categories`, `/coupons` | — |
| **Wishlist** `/wishlist` | `GET /products` (suggestions) or `/products/featured` | remove → `DELETE /wishlist/{id}` |
| **Cart** `/cart` and cart drawer | — | Apply coupon → `POST /coupons/validate` |
| **Checkout** `/checkout` | `GET /shipping/methods`, `GET /wallet/balance` | Apply coupon → `POST /coupons/validate`; Place order → `POST /orders` |
| **Order confirmation** `/order-confirmation/{orderNumber}` | `GET /orders/number/{orderNumber}` | — |
| **My orders** `/orders` | `GET /orders`, `/reviews/mine`, `/returns` | Cancel → `POST /orders/{id}/cancel`; Review → `POST /products/{id}/reviews` then `GET /reviews/mine`; Return → `POST /returns` |
| **Profile** `/profile` | `GET /orders`, `/reviews/mine`, `/wallet/balance`, `/wallet/transactions` | Save profile / addresses → `PUT /auth/user`; Change password → `PUT /auth/password` |
| **Login / signup dialog** | — | `POST /auth/login`, `POST /auth/register`; Logout → `POST /auth/logout` |
| **Newsletter box** (footer, home) | — | `POST /leads/newsletter` |

A coupon held in the cart is also re-checked with `POST /coupons/validate` once on every page
load, so that an expired code is dropped before checkout.

## 4. Admin screens (`/admin/...`)

**The admin header polls every 30 seconds** while any admin screen is open:
`GET /admin/orders` and `GET /admin/leads` (to build the notification bell). One admin tab left
open for a day is about 2,900 full order-list reads and as many lead-list reads. Keep both
cheap — see doc 10 §7.

| Screen | On open | On action |
|---|---|---|
| **Login** | — | `POST /admin/auth/login` |
| **Dashboard** | `GET /admin/dashboard/stats`, `/admin/orders`, `/admin/products` | — |
| **Products** | `GET /admin/products`, `/admin/categories`, `/admin/concerns` | `POST /admin/products`, `PUT /admin/products/{id}`, `DELETE /admin/products/{id}` |
| **Categories** | `GET /admin/categories`, `/admin/products` | `POST`, `PUT /{id}` (also for the "show in menu" switch), `DELETE /{id}` |
| **Concerns** | `GET /admin/concerns`, `/admin/products` | `POST`, `PUT /{id}`, `DELETE /{id}` |
| **Rituals** | `GET /admin/rituals`, `/admin/products`, `/admin/categories` | `POST`, `PUT /{id}`, `DELETE /{id}`, `PUT /admin/rituals/reorder` |
| **Reviews** | `GET /admin/reviews`, `GET /products` *(public route)* | `PATCH /{id}` (approve / reject / feature / edit), `POST`, `DELETE /{id}` |
| **Orders** | `GET /admin/orders` | `PATCH /{id}`; `GET /admin/payments?orderId=` before a refund; `POST /{id}/refund/initiate` · `/complete` · `/fail`; `POST /{id}/cancel`; `GET /settings` when printing an invoice |
| **Returns** | `GET /admin/returns` | open a return → `GET /admin/orders/{orderId}`; `PATCH /admin/returns/{id}`; "New return" → `GET /admin/orders` (finds the order by number in the browser) then `POST /admin/returns` |
| **Payments** | `GET /admin/payments`, `/admin/refunds` | `POST /admin/payments/{id}/refund` |
| **Coupons** | `GET /admin/coupons` | `POST`, `PUT /{id}`, `DELETE /{id}` |
| **Special offers** | `GET /admin/deals/config`, `/admin/products`, `/admin/coupons` | `PUT /admin/deals/config` |
| **Home & Hero** | `GET /admin/hero/config`, `/admin/products` | Save → `PUT /admin/hero/config`, then `PUT /admin/hero/order`, then `PUT /admin/products/{id}` for each product whose headline changed |
| **Announcements** | `GET /admin/announcements` | `POST`, `PUT /{id}`, `DELETE /{id}`, `PUT /admin/announcements/reorder` |
| **Content** | `GET /admin/content` | `PATCH /admin/content/{key}` |
| **FAQs** | `GET /admin/faqs`, `/admin/products`, `/admin/content` | `POST`, `PUT /{id}`, `DELETE /{id}`, `PUT /admin/faqs/reorder` |
| **Shipping** | `GET /admin/shipping-methods`, `/admin/settings` | `POST`, `PUT /{id}`, `DELETE /{id}`; Shiprocket card → `PATCH /admin/settings/shipping` |
| **Users** | `GET /admin/users` | open a user → `GET /admin/orders?userId=`; activate / deactivate → `PATCH /admin/users/{id}` |
| **Leads** | `GET /admin/leads` | `PATCH /admin/leads/{id}`, `DELETE /admin/leads/{id}` |
| **Settings** | `GET /admin/settings`, `/admin/categories`, `/admin/hero/config`, `GET /products/hero` *(public)*, `/admin/announcements`, `/admin/faqs`, `/admin/content` | General → `PATCH /admin/settings/store` then `PATCH /admin/settings/payment`; Social → `PATCH /admin/settings/social` |

After almost every successful save the screen **re-fetches its list** (`GET` again) rather than
trusting the response, so a write is normally followed immediately by a full list read.

Two admin screens call **public** routes (marked above). Those requests carry the customer
token or none — never the admin token — so those routes must stay public.

## 5. What this means for the backend

| Observation | Consequence |
|---|---|
| Public catalogue and content routes are hit on every page view, several times each | cache them for 30–60 s; flush on the matching admin write |
| `GET /settings` fires on every tab focus | must be very cheap; never rate-limit it tightly |
| `GET /products` is the single most-used route and returns the whole catalogue, long descriptions included | one query, no N+1; enable gzip on the API |
| Cart sync is a burst of deletes and creates | keep cart writes trivial; do not throttle them |
| Admin polls `GET /admin/orders` + `GET /admin/leads` every 30 s | index for the default ordering; avoid loading relations you do not return |
| Screens re-fetch after writes | a write must be visible to the very next read (no stale cache on admin routes) |
| Lists are filtered in the browser | return complete, unpaginated arrays (doc 01, rule 2) |
| The frontend's request timeout is 30 s | anything slower is shown as an error |
