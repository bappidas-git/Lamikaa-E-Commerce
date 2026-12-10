# Endpoint Index

Every route the frontend calls in live mode, extracted from `src/services/api.js`.
Prefix all paths with `https://core.lamikanaturals.com/api/v1`.

**Auth:** `—` public · `C` customer token · `A` admin token
**Returns** = content of `data` in the envelope.

## Public — catalogue

| # | Method | Path | Auth | Returns | Doc |
|---|---|---|---|---|---|
| 1 | GET | `/products` (`?search=` `?concern=`) | — | `Product[]` (active) | 04 §2 |
| 2 | GET | `/products/{id}` | — | `Product` · 404 | 04 §2 |
| 3 | GET | `/products/slug/{slug}` | — | `Product` · 404 | 04 §2 |
| 4 | GET | `/products/featured` (`?limit=`) | — | `Product[]` | 04 §2 |
| 5 | GET | `/products/trending` (`?limit=`) | — | `Product[]` | 04 §2 |
| 6 | GET | `/products/hero` | — | `Product[]` by `heroOrder` | 04 §2 |
| 7 | GET | `/products/category/{categoryId}` | — | `Product[]` | 04 §2 |
| 8 | GET | `/products/category/slug/{slug}` | — | `{ category, products }` · 404 | 04 §2 |
| 9 | GET | `/products/{productId}/reviews` (`?includeSample=`) | — | `Review[]` (approved) | 04 §2 |
| 10 | GET | `/categories` | — | `Category[]` (active) | 04 §2 |
| 11 | GET | `/categories/{id}` | — | `Category` · 404 | 04 §2 |
| 12 | GET | `/categories/slug/{slug}` | — | `Category` · 404 | 04 §2 |
| 13 | GET | `/concerns` | — | `Concern[]` | 04 §2 |
| 14 | GET | `/rituals` | — | `Ritual[]` (active) | 04 §2 |
| 15 | GET | `/rituals/slug/{slug}` | — | `Ritual` · `null` when unknown | 04 §2 |

## Public — content, configuration, capture

| # | Method | Path | Auth | Returns | Doc |
|---|---|---|---|---|---|
| 16 | GET | `/content` | — | site-content document | 04 §3 |
| 17 | GET | `/content/{key}` | — | one section · `null` | 04 §3 |
| 18 | GET | `/announcements` | — | `Announcement[]` (live now) | 04 §3 |
| 19 | GET | `/hero/config` | — | hero-config document | 04 §3 |
| 20 | GET | `/faqs` | — | `Faq[]` (**all** rows) | 04 §3 |
| 21 | GET | `/settings` | — | `{ store, payment, seo, social }` | 04 §3 |
| 22 | GET | `/shipping/methods` | — | `ShippingMethod[]` (active) | 04 §3 |
| 23 | GET | `/deals/config` | — | deals-config document | 04 §3 |
| 24 | GET | `/coupons` | — | `Coupon[]` (active, unexpired) | 04 §3 |
| 25 | GET | `/reviews/testimonials` (`?limit=` `?includeSample=`) | — | `Review[]` | 04 §3 |
| 26 | POST | `/coupons/validate` | — (optional C) | `Coupon` · 404/422 | 04 §4 |
| 27 | POST | `/leads/contact` | — | `Lead` | 04 §4 |
| 28 | POST | `/leads/newsletter` | — | `Lead` | 04 §4 |

## Customer

| # | Method | Path | Auth | Returns | Doc |
|---|---|---|---|---|---|
| 29 | POST | `/auth/register` | — | `{ user }` · 422 | 04 §5 |
| 30 | POST | `/auth/login` | — | `{ user, token }` · 401/403 | 04 §5 |
| 31 | POST | `/auth/logout` | C | `true` | 04 §5 |
| 32 | GET | `/auth/user` | C | `User` | 04 §5 |
| 33 | PUT | `/auth/user` | C | `User` (**merge**) | 04 §5 |
| 34 | PUT | `/auth/password` | C | `true` · 422 | 04 §5 |
| 35 | GET | `/cart` | C | `CartLine[]` | 04 §6 |
| 36 | POST | `/cart` | C | `CartLine` | 04 §6 |
| 37 | PATCH | `/cart/{id}` | C | `CartLine` | 04 §6 |
| 38 | DELETE | `/cart/{id}` | C | `true` | 04 §6 |
| 39 | DELETE | `/cart` | C | `true` | 04 §6 |
| 40 | GET | `/wishlist` | C | `WishlistRow[]` | 04 §7 |
| 41 | POST | `/wishlist` | C | `WishlistRow` | 04 §7 |
| 42 | DELETE | `/wishlist/{id}` | C | `true` | 04 §7 |
| 43 | POST | `/orders` | C | `Order` · 422 | 04 §8, 06 §2 |
| 44 | GET | `/orders` | C | `Order[]` | 04 §8 |
| 45 | GET | `/orders/{id}` | C | `Order` · 404 | 04 §8 |
| 46 | GET | `/orders/number/{orderNumber}` | C | `Order` · `null` when unknown | 04 §8 |
| 47 | POST | `/orders/{id}/cancel` | C | `Order` · 409/422 | 04 §8, 06 §5 |
| 48 | GET | `/wallet/balance` | C | `{ balance }` | 04 §9 |
| 49 | GET | `/wallet/transactions` | C | `WalletTransaction[]` | 04 §9 |
| 50 | GET | `/reviews/mine` | C | `Review[]` | 04 §10 |
| 51 | POST | `/products/{productId}/reviews` | C | `Review` (pending) | 04 §10 |
| 52 | POST | `/returns` | C | `Return` | 04 §11, 06 §7 |
| 53 | GET | `/returns` | C | `Return[]` | 04 §11 |
| 54 | GET | `/returns/{id}` | C | `Return` · 404 | 04 §11 |

## Admin

| # | Method | Path | Auth | Returns | Doc |
|---|---|---|---|---|---|
| 55 | POST | `/admin/auth/login` | — | `{ admin, token }` · 401/403 | 05 §1 |
| 56 | POST | `/admin/auth/logout` | A | `true` | 05 §1 |
| 57 | GET | `/admin/dashboard/stats` | A | 12 numbers | 05 §1 |
| 58 | GET | `/admin/products` | A | `Product[]` (all, with `costPrice`) | 05 §2 |
| 59 | GET | `/admin/products/{id}` | A | `Product` · 404 | 05 §2 |
| 60 | POST | `/admin/products` | A | `Product` | 05 §2 |
| 61 | PUT | `/admin/products/{id}` | A | `Product` | 05 §2 |
| 62 | DELETE | `/admin/products/{id}` | A | `true` | 05 §2 |
| 63 | GET | `/admin/categories` | A | `Category[]` (all) | 05 §3 |
| 64 | POST | `/admin/categories` | A | `Category` | 05 §3 |
| 65 | PUT | `/admin/categories/{id}` | A | `Category` | 05 §3 |
| 66 | DELETE | `/admin/categories/{id}` | A | `true` · **409** in use | 05 §3 |
| 67 | GET | `/admin/concerns` | A | `Concern[]` | 05 §3 |
| 68 | POST | `/admin/concerns` | A | `Concern` | 05 §3 |
| 69 | PUT | `/admin/concerns/{id}` | A | `Concern` | 05 §3 |
| 70 | DELETE | `/admin/concerns/{id}` | A | `true` | 05 §3 |
| 71 | GET | `/admin/rituals` | A | `Ritual[]` (all) | 05 §3 |
| 72 | POST | `/admin/rituals` | A | `Ritual` | 05 §3 |
| 73 | PUT | `/admin/rituals/{id}` | A | `Ritual` | 05 §3 |
| 74 | DELETE | `/admin/rituals/{id}` | A | `true` | 05 §3 |
| 75 | PUT | `/admin/rituals/reorder` | A | `true` | 05 §3 |
| 76 | GET | `/admin/announcements` | A | `Announcement[]` (all) | 05 §3 |
| 77 | POST | `/admin/announcements` | A | `Announcement` | 05 §3 |
| 78 | PUT | `/admin/announcements/{id}` | A | `Announcement` | 05 §3 |
| 79 | DELETE | `/admin/announcements/{id}` | A | `true` | 05 §3 |
| 80 | PUT | `/admin/announcements/reorder` | A | `true` | 05 §3 |
| 81 | GET | `/admin/faqs` | A | `Faq[]` (all) | 05 §3 |
| 82 | POST | `/admin/faqs` | A | `Faq` | 05 §3 |
| 83 | PUT | `/admin/faqs/{id}` | A | `Faq` | 05 §3 |
| 84 | DELETE | `/admin/faqs/{id}` | A | `true` | 05 §3 |
| 85 | PUT | `/admin/faqs/reorder` | A | `true` | 05 §3 |
| 86 | GET | `/admin/coupons` | A | `Coupon[]` (all) | 05 §3 |
| 87 | POST | `/admin/coupons` | A | `Coupon` · 422 duplicate | 05 §3 |
| 88 | PUT | `/admin/coupons/{id}` | A | `Coupon` (keep `usedCount`) | 05 §3 |
| 89 | DELETE | `/admin/coupons/{id}` | A | `true` | 05 §3 |
| 90 | GET | `/admin/shipping-methods` | A | `ShippingMethod[]` (all) | 05 §3 |
| 91 | POST | `/admin/shipping-methods` | A | `ShippingMethod` | 05 §3 |
| 92 | PUT | `/admin/shipping-methods/{id}` | A | `ShippingMethod` | 05 §3 |
| 93 | DELETE | `/admin/shipping-methods/{id}` | A | `true` | 05 §3 |
| 94 | GET | `/admin/hero/config` | A | hero-config document | 05 §4 |
| 95 | PUT | `/admin/hero/config` | A | hero-config document (**replace**) | 05 §4 |
| 96 | PUT | `/admin/hero/order` | A | `true` | 05 §4 |
| 97 | GET | `/admin/deals/config` | A | deals-config document | 05 §4 |
| 98 | PUT | `/admin/deals/config` | A | deals-config document (**replace**) | 05 §4 |
| 99 | GET | `/admin/content` | A | site-content document | 05 §4 |
| 100 | PATCH | `/admin/content/{key}` | A | section (**merge**) · 404 | 05 §4 |
| 101 | GET | `/admin/settings` | A | settings document (6 sections) | 05 §4 |
| 102 | PATCH | `/admin/settings/{section}` | A | section (**merge**) · 404 | 05 §4 |
| 103 | GET | `/admin/orders` (`?userId=`) | A | `Order[]` + `customerEmail`, `customerName` | 05 §5 |
| 104 | GET | `/admin/orders/{id}` | A | `Order` | 05 §5 |
| 105 | PATCH | `/admin/orders/{id}` | A | `Order` | 05 §5 |
| 106 | POST | `/admin/orders/{id}/cancel` | A | `Order` | 05 §5, 06 §5 |
| 107 | POST | `/admin/orders/{id}/refund/initiate` | A | `Order` | 05 §5, 06 §6.1 |
| 108 | POST | `/admin/orders/{id}/refund/complete` | A | `Order` | 05 §5, 06 §6.2 |
| 109 | POST | `/admin/orders/{id}/refund/fail` | A | `Order` | 05 §5, 06 §6.3 |
| 110 | GET | `/admin/returns` | A | `Return[]` | 05 §6 |
| 111 | GET | `/admin/returns/{id}` | A | `Return` | 05 §6 |
| 112 | POST | `/admin/returns` | A | `Return` | 05 §6 |
| 113 | PATCH | `/admin/returns/{id}` | A | `Return` | 05 §6, 06 §7 |
| 114 | GET | `/admin/payments` (`?orderId=`) | A | `Payment[]` | 05 §7 |
| 115 | GET | `/admin/payments/{id}` | A | `Payment` | 05 §7 |
| 116 | POST | `/admin/payments/{paymentId}/refund` | A | `Payment` · 422 | 05 §7, 06 §6.4 |
| 117 | GET | `/admin/refunds` (`?orderId=` `?status=`) | A | `Refund[]` | 05 §7 |
| 118 | GET | `/admin/reviews` | A | `Review[]` (all) | 05 §8 |
| 119 | POST | `/admin/reviews` | A | `Review` | 05 §8 |
| 120 | PATCH | `/admin/reviews/{id}` | A | `Review` | 05 §8 |
| 121 | DELETE | `/admin/reviews/{id}` | A | `true` | 05 §8 |
| 122 | GET | `/admin/users` | A | `User[]` | 05 §9 |
| 123 | GET | `/admin/users/{id}` | A | `User` | 05 §9 |
| 124 | PATCH | `/admin/users/{id}` | A | `User` | 05 §9 |
| 125 | GET | `/admin/leads` | A | `Lead[]` | 05 §10 |
| 126 | GET | `/admin/leads/{id}` | A | `Lead` · 404 | 05 §10 |
| 127 | PATCH | `/admin/leads/{id}` | A | `Lead` | 05 §10 |
| 128 | DELETE | `/admin/leads/{id}` | A | `true` | 05 §10 |
| 129 | POST | `/admin/shipping/shiprocket/order` | A | 501 for now | 05 §11 |
| 130 | GET | `/admin/shipping/shiprocket/track/{trackingNumber}` | A | 501 for now | 05 §11 |
| 131 | GET | `/admin/auth/me` | A | `Admin` | Admin Users §6.1 |
| 132 | PUT | `/admin/auth/password` | A | `true` · 422 | Admin Users §6.2 |
| 133 | GET | `/admin/admin-users` | A (Super Admin) | `Admin[]` by id · 403 | Admin Users §6.3 |
| 134 | POST | `/admin/admin-users` | A (Super Admin) | `Admin` (`201`) · 422 | Admin Users §6.4 |
| 135 | PATCH | `/admin/admin-users/{id}` | A (Super Admin) | `Admin` · 404/422 | Admin Users §6.5 |
| 136 | PUT | `/admin/admin-users/{id}/password` | A (Super Admin) | `true` · 404 | Admin Users §6.6 |
| 137 | DELETE | `/admin/admin-users/{id}` | A (Super Admin) | `true` · 404/422 | Admin Users §6.7 |

**137 routes.** "Admin Users" = [`Admin_Users_API_Guideline.md`](../Admin_Users_API_Guideline.md), which
also limits each admin route to the roles of its §8.

## Method semantics at a glance

| | |
|---|---|
| `POST` | create; return the created record (`201`) |
| `PUT /…/{id}` | full record sent; update what you manage, ignore the rest |
| `PUT /auth/user` | **merge** (only changed fields are sent) |
| `PUT …/reorder`, `PUT /admin/hero/order` | body `{ "order": [ids…] }` → `true` |
| `PUT /admin/hero/config`, `PUT /admin/deals/config` | **replace** the document |
| `PATCH` | merge the keys that were sent |
| `DELETE` | return `true` |

## Routes that are easy to get wrong

| Route | The trap |
|---|---|
| `PUT /admin/{rituals,announcements,faqs}/reorder` | swallowed by `PUT …/{id}` unless `{id}` is constrained to digits |
| `GET /products/{featured,trending,hero}` | swallowed by `GET /products/{id}` for the same reason |
| `/admin/shipping-methods` vs `/shipping/methods` | hyphen for admin, slash for public |
| `GET /faqs` | must include inactive rows |
| `GET /rituals/slug/{slug}`, `GET /orders/number/{n}` | unknown → `200` + `data: null`, not `404` |
| `PUT /auth/password` | wrong current password → `422`, never `401` |
| `POST /coupons/validate` | returns the coupon object, not `{ valid: true }` |
| `PUT /admin/coupons/{id}` | must not reset `usedCount` |
| `GET /settings` | must not leak `shipping` credentials |
