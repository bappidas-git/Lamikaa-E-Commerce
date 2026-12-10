# 06 — Business Rules (what the server must do by itself)

On localhost these rules run **in the browser** (the mock branch of `src/services/api.js`,
roughly lines 300–1050). In production the browser sends one request and the server must
perform the whole cascade. This document is that logic, translated into server steps. Where a
step says "event", it means: append an entry to `statusHistory` (doc 03 §3.12).

Conventions used below:

- **`money(x)`** in timeline notes = store currency symbol + whole number with Indian digit
  grouping, no decimals: `₹390`, `₹1,250`. Symbol from `settings.store.currencySymbol`.
- **actor** = `"Customer"` for storefront actions, the admin's `"First Last"` for admin actions.
- Every numbered procedure runs inside **one `DB::transaction()`**, with `lockForUpdate()` on
  the rows it changes (order, payment, products, coupon, user). Lock products in ascending id
  order to avoid deadlocks.
- All of them must be **idempotent against double-clicks**: re-running on a record that is
  already in the target state returns `409`/`422` (or the unchanged record), never a second
  money movement.

---

## 1. Configuration constants

Put these in `config/store.php` / `.env` so they can change without a deploy:

| Key | Value | Must match |
|---|---|---|
| `RETURN_WINDOW_DAYS` | `7` | `STOREFRONT_CONFIG.returnsWindowDays` in `src/theme/tokens.js` |
| `REVIEWS_INCLUDE_SAMPLE` | `false` | `brand.flags.showSampleReviews` in `src/config/brand.js` |
| `ONLINE_PAYMENTS_MODE` | `disabled` \| `mock` \| `razorpay` | doc 10 §1 |
| `MONEY_TOLERANCE` | `1.00` | — |

Tax rate, tax mode, COD rules and currency are **not** constants — read them from the
`settings` document at request time (the admin edits them).

---

## 2. Placing an order — `POST /orders`

Reference: `src/pages/Checkout/Checkout.js` (the arithmetic the customer saw) and
`createPaymentForOrder` / `redeemCouponByCode` / `debitWallet` in `api.js`.

### 2.1 Algorithm

```
INPUT   user (from the token), body (doc 04 §8)

 1. VALIDATE SHAPE
    items: non-empty array; each has productId (int) and quantity (int ≥ 1)
    shippingAddress: firstName, lastName, phone, addressLine1, city, state, postalCode non-blank
    billingAddress: object (the client sends a copy of shippingAddress)
    paymentMethod ∈ { card, upi, net_banking, wallet, cod, store_credit }

 2. BEGIN TRANSACTION — lock the products involved

 3. PRICE EVERY LINE FROM THE DATABASE
    for each item:
      product missing or isActive = false     → 422 "<name> is no longer available."
      variant  = product.variants[] entry whose id == item.variantId (when variantId is set)
                 variantId set but not found   → 422 "<name> is no longer available."
      unitPrice = variant ? variant.price : product.price
      product.priceTBA = true, or unitPrice null / ≤ 0
                                               → 422 "<name> is not on sale yet."
      available = variant ? variant.stock : product.stock
      item.quantity > available               → 422 "Only <available> left of <name>."
      line = { productId, variantId,
               name:  product.name + (variant ? " - " + variant.name : ""),
               image: product.images[0] ?? "",
               sku:   variant.sku || product.sku || "",
               price: unitPrice, quantity, subtotal: unitPrice × quantity }
    subtotal = Σ line.subtotal

 4. COUPON (only when body.couponCode is non-empty)
    run the five checks of POST /coupons/validate (doc 04 §4) against `subtotal`,
    with the coupon row locked; any failure → 422 with the same message
    raw      = type == "percentage" ? round(subtotal × value / 100) : value
    cap      = maxDiscount > 0 ? maxDiscount : ∞
    discount = max(0, min(raw, cap, subtotal))
    (no coupon → discount = 0)

 5. SHIPPING
    cost(m) = (m.rateType == "free" OR (m.freeAbove > 0 AND subtotal ≥ m.freeAbove)) ? 0 : m.flatRate
              — note: compared with the PRE-discount subtotal, exactly like the checkout
    if body.shippingMethodId is present (future frontend) → shipping = cost(that active method)
    else if body.shippingAmount equals cost(m) for some ACTIVE method m → shipping = body.shippingAmount
    else → shipping = min over active methods of cost(m)
    no active method at all → 422 "Delivery is not available right now."

 6. TAX   (settings.store.taxRate = r %, settings.store.taxIncluded)
    base = max(0, subtotal − discount)
    taxIncluded:  taxAmount = round(base − base / (1 + r/100))     ← shown on the receipt, NOT added
    otherwise:    taxAmount = round(base × r / 100)                ← added to the total
    totalBeforeCod = subtotal − discount + shipping + (taxIncluded ? 0 : taxAmount)

 7. STORE CREDIT   (lock the user row)
    requested = max(0, body.storeCreditUsed)
    balance   = wallet balance of the user (§8)
    requested > balance          → 422 "Your store-credit balance is <money(balance)>. Please review your order."
    credit    = min(requested, totalBeforeCod)
    payable   = max(0, totalBeforeCod − credit)
    fullyCovered = credit > 0 AND payable == 0

 8. PAYMENT METHOD
    fullyCovered → method = "store_credit", codFee = 0          (whatever the body said)
    payable == 0 AND credit == 0  (a FREE order — e.g. a coupon for the full amount)
        → nothing to collect: keep method = body.paymentMethod, codFee = 0,
          skip the COD bounds and the online-payment check below, and treat the
          order as paid (§2.2). The checkout sends such an order with
          paymentMethod "cod" and paymentStatus "paid".
    else method = body.paymentMethod (store_credit is not acceptable here → 422)
      method == "cod":
         allowed = payment.codEnabled
                   AND payable ≥ payment.codMinOrder
                   AND (payment.codMaxOrder == 0 OR payable ≤ payment.codMaxOrder)
         not allowed → 422 "Cash on Delivery is not available for this order."
         codFee = payment.codFee
      method ∈ { card, upi, net_banking, wallet }:
         handled according to ONLINE_PAYMENTS_MODE — see §2.3
         codFee = 0

 9. FINAL FIGURES
    total         = totalBeforeCod + codFee
    amountPayable = payable + codFee
    if total > body.total + MONEY_TOLERANCE
        → 422 "Prices or charges have changed since you opened checkout. Please review your cart and try again."
      (never charge more than the customer was shown; charging the same or less is fine)

10. WRITE
    a. stock:   product.stock −= quantity; and, for a variant line, that variant's stock −= quantity
    b. order:   orderNumber = unique "ORD-YYYYMMDD-XXXX" (X = A–Z0–9); userId = user.id;
                items = the lines from step 3; addresses as sent; notes = body.notes ?? "";
                subtotal, discountAmount = discount, couponCode (stored upper-case) or null,
                shippingAmount = shipping, taxAmount, codFee, total,
                storeCreditUsed = credit, amountPayable,
                paymentMethod = method,
                paymentStatus = (see §2.2), fulfillmentStatus = "unfulfilled", shippingStatus = "pending",
                statusHistory = [ { at: now, by: "Customer", action: "Order placed" } ]
    c. payment: one row — §2.2
    d. coupon:  usedCount += 1                                  (when a coupon was applied)
    e. wallet:  when credit > 0 → DEBIT `credit`, reason "Applied to order <orderNumber>",
                orderId, orderNumber                              (§8)
    f. cart:    delete the user's cart_items (the browser clears its own copy too)

11. COMMIT, then return the Order (201)

12. AFTER COMMIT (queued, must never fail the request)
    order-confirmation email to the customer, new-order email to the admin,
    low-stock alert — each only when the matching flag in settings.notifications is on (doc 10 §4)
```

`round()` = round half up to a whole rupee, the same as JavaScript's `Math.round` for positive
numbers. PHP's `round()` behaves identically for positive values.

### 2.2 The payment row and the order's payment status

| Case | `order.paymentStatus` | `payment.amount` | `paymentMethod` | `gateway` | `transactionId` | `gatewayOrderId` | `payment.status` |
|---|---|---|---|---|---|---|---|
| Fully paid with store credit | `paid` | `total` | `store_credit` | `store_credit` | `wallet_<random>` | `null` | `captured` |
| Free order (total 0, no store credit) | `paid` | `0` | as sent (`cod`) | `cod` | `null` | `null` | `captured` |
| Cash on delivery | `pending` | `amountPayable` | `cod` | `cod` | `null` | `null` | `pending` |
| Online (see §2.3) | per mode | `amountPayable` | `card`/`upi`/… | `razorpay` | per mode | per mode | per mode |

Always: `orderId`, `orderNumber`, `userId`, `currency: "INR"`, `storeCreditApplied = credit`,
`gatewayResponse = {}`, `refundAmount = 0`, `refunds = []`.

### 2.3 Online payment methods — the frontend has no gateway yet

**Read doc 10 §1 before implementing this.** The checkout shows Card / UPI / Net Banking /
Wallet, but it does not open any payment gateway: it simply posts the order with
`"paymentStatus": "paid"`. The server must never believe that flag. Behaviour is selected by
`ONLINE_PAYMENTS_MODE`:

| Mode | Behaviour for `card` / `upi` / `net_banking` / `wallet` | Use on |
|---|---|---|
| `disabled` | `422` `Online payment is not available yet. Please choose Cash on Delivery.` | **production, until a real gateway is integrated** |
| `mock` | accept; `paymentStatus = "paid"`; payment `captured`, `transactionId = "pay_MOCK<random>"`, `gatewayOrderId = "order_MOCK<random>"` — identical to localhost | **staging / demos only** |
| `razorpay` | real gateway flow (doc 10 §1.3) — requires a frontend change | later |

### 2.4 Worked example

**A — tax-inclusive store (today's settings).** Cart: Face Wash ₹390 × 1 + Face Mask ₹200 × 2.
Coupon `SAMPLE10` (10 %, max ₹100). Standard Delivery flat ₹0. `taxRate 0`, `taxIncluded true`.
COD fee ₹0. No store credit. Paying by COD.

```
subtotal        = 390 + 400             = 790
discount        = round(790 × 10/100)   = 79      (cap 100, not reached)
shipping        = 0
taxAmount       = round(711 − 711/1.00) = 0
totalBeforeCod  = 790 − 79 + 0 + 0      = 711
codFee          = 0
total           = 711     amountPayable = 711
order.paymentStatus = "pending"   payment: cod / cod / pending / amount 711
coupon SAMPLE10 usedCount + 1     stock: Face Wash −1, Face Mask −2
```

**B — the same cart with every knob turned.** `taxRate 5`, `taxIncluded false`, shipping flat
₹60 with `freeAbove 1000`, COD fee ₹40, customer applies ₹200 store credit, pays the rest by COD.

```
subtotal        = 790
discount        = 79
shipping        = 60                      (790 < 1000, so not free)
taxAmount       = round(711 × 5/100)    = 36      (35.55 → 36), added on top
totalBeforeCod  = 790 − 79 + 60 + 36    = 807
credit          = min(200, 807)         = 200
payable         = 807 − 200             = 607
codFee          = 40
total           = 807 + 40              = 847
amountPayable   = 607 + 40              = 647
order: total 847, storeCreditUsed 200, amountPayable 647, paymentMethod "cod", paymentStatus "pending"
payment: amount 647, cod / cod / pending, storeCreditApplied 200
wallet:  debit 200 "Applied to order ORD-…"
```

---

## 3. Stock

| Event | Effect |
|---|---|
| Order placed | `product.stock −= qty`; variant stock too when the line has a `variantId` |
| Order cancelled with `restock: true` (always true for a customer cancellation) | add the quantities back (product, and variant when applicable) |
| Return refunded with `restock: true` | add the **returned** quantities back |
| Product edited in admin | `stock` is simply overwritten by the form value |

- Restocking skips items whose product has been deleted; it never fails the parent operation.
- Stock is **not** reserved when something is added to a cart, and the cart endpoints do not
  check stock.
- A variant's stock lives inside the `variants` JSON: read the array, change the one entry,
  write the array back — inside the same row lock.

---

## 4. Coupons

| Event | Effect on `usedCount` |
|---|---|
| `POST /coupons/validate` | none (read-only) |
| Order placed with the coupon | `+1` |
| Order **fully** cancelled | `−1` (not below 0); `order.couponRestored = true`; event "Coupon usage restored" / "<CODE> freed for reuse" |
| Return that covers **every unit** of the order is refunded | same as above |
| Partial return | no change — the refund amount already nets off the coupon share |
| Admin edits the coupon | **no change** |

- Restore at most once per order (`couponRestored` guards it).
- "Covers every unit" = the sum of quantities on that **one** return ≥ the sum of quantities on
  the order. Several partial returns adding up to the full order do **not** restore (documented
  behaviour of the frontend's `isFullReturn`).
- Per-customer usage is counted from the customer's orders with that `couponCode` and
  `couponRestored = false` — there is no separate redemptions table.
- Codes are matched trimmed and case-insensitively; stored upper-case.

---

## 5. Cancelling an order

One service — `OrderCancellationService::cancel($order, $options, $actor)` — is used by **both**
`POST /orders/{id}/cancel` (customer) and `POST /admin/orders/{id}/cancel` (admin) so that the
two paths can never drift apart.

### 5.1 Who may cancel what

| Order state | Customer | Admin |
|---|---|---|
| `fulfillmentStatus` = `cancelled` or `returned` | `409` already closed | `409` already closed |
| `unfulfilled` (nothing shipped) | ✔ direct cancel | ✔ direct cancel |
| fulfilled & `shippingStatus` = `shipped` (not delivered) | `422` "has already shipped" | ✔ cancel **with recall** |
| `shippingStatus` = `delivered` | `422` | `422` "A delivered order is handled through Returns." |

### 5.2 Deciding what happens to the money

Derive this from the **order's own state** — use the request body only for the refund method,
amount and reference. (The admin panel sends `refund` or `voidPayment` computed from the same
state; the customer endpoint sends only a reason.)

```
external = order.amountPayable                    // what card / UPI / cash actually paid; store credit excluded
captured = order.paymentStatus ∈ { paid, partially_refunded }
online   = order.paymentMethod ∉ { cod, store_credit }

external > 0 AND captured      → REFUND path
     method = body.refund.method  ??  (online ? "original_payment" : "bank_transfer")
     amount = body.refund.amount > 0 ? body.refund.amount
                                     : max(0, external − order.refundedAmount)
external > 0 AND NOT captured  → VOID path          (COD not collected / online never captured)
external == 0                  → nothing external to do (store-credit order — handled in step 4)
```

### 5.3 Steps

```
1. order.fulfillmentStatus = "cancelled"; cancelReason = reason or null; cancelledAt = now
   event: "Order cancelled", note = reason

2. RECALL (admin only, when the parcel had shipped; body.recall may carry tracking details)
   order.recall = { trackingNumber, trackingUrl, carrier, scheduledAt: now, by: actor }   (missing → null)
   order.shippingStatus = "recalled"
   event: "Shipment recall initiated",
          note = trackingNumber ? "Return tracking <n>" : "Parcel recalled to warehouse"

3a. REFUND path
   order.refundStatus = "processing"; order.refundMethod = method
   order.pendingRefund = { amount, method, reason: reason or "Order cancelled",
                           reference: body.refund.reference ?? null, initiatedAt: now, by: actor }
   event: "Refund initiated", note = "<money(amount)> via <method with _ → space> — settlement pending"
   payment (if status ∈ { captured, partially_refunded }):
       status = "refund_pending"
       pendingRefund = { amount, method, reason, initiatedAt: now, by: actor }
   → the money is NOT booked yet; it settles later through §6.2

3b. VOID path
   order.paymentStatus = "voided"
   event: "Payment voided",
          note = COD ? "Cash on delivery not collected" : "No captured payment to refund"
   payment (if status = "pending"): status = "voided"; refundReason = reason or "Order cancelled"

4. STORE CREDIT   (when order.storeCreditUsed > 0 AND NOT order.storeCreditReturned)
   spent = Σ wallet DEBITS recorded for this order
   spent > 0:
       CREDIT the wallet `spent`, reason "Store credit returned — <orderNumber> cancelled", orderId, orderNumber
       order.storeCreditReturned = true
       event: "Store credit returned", note = "<money(spent)> added back to your wallet"
       if the order's payment has paymentMethod = "store_credit" AND status ∈ { captured, partially_refunded }:
           book a payment refund of `spent` with the same reason (§6.5) so the Payments screen
           does not show captured money against a cancelled order

5. COUPON   (when order.couponCode AND NOT order.couponRestored) → §4

6. append all events to order.statusHistory; save

7. RESTOCK when options.restock is true (always true on the customer path) → §3

8. LEDGER   (REFUND path only) insert a `refunds` row:
   type = recall ? "recall_refund" : "order_cancellation"
   orderId, orderNumber, amount, method, reason: reason or "Order cancelled",
   status = "pending", couponRestored, by: actor, initiatedAt: now, settledAt: null
```

Result the acceptance test checks:

- COD order cancelled by the customer → `fulfillmentStatus: "cancelled"`,
  `paymentStatus: "voided"`, payment `voided`, stock back, second cancel rejected.
- Paid order cancelled by the admin with `refund` → `refundStatus: "processing"`, payment
  `refund_pending`, coupon count restored; after `refund/complete` → `refundStatus: "completed"`,
  `paymentStatus: "refunded"`.

---

## 6. Refunds on an order (admin)

Refunds are **initiated**, then **settled**. Between the two, the customer sees "refund in
progress" and the Payments screen shows "Refund Pending".

### 6.1 Initiate — `POST /admin/orders/{id}/refund/initiate`

Guards (`422`): `amount ≤ 0`; no payment, or payment not `captured`/`partially_refunded`
("Nothing has been captured for this order"); `amount > payment.amount − payment.refundAmount`
("Refund exceeds the remaining <money>"); a refund is already `processing` on this order.

```
order.refundStatus = "processing"; order.refundMethod = method
order.pendingRefund = { amount, method, reason: reason or "Refund", reference, initiatedAt: now, by: admin }
event: "Refund initiated",
       note = "<money(amount)> via <method> [· ref <reference>] — settlement pending"
payment.status = "refund_pending"; payment.pendingRefund = { amount, method, reason, initiatedAt, by }
refunds row: type "order_refund", status "pending", amount, method, reason, reference
```

### 6.2 Complete — `POST /admin/orders/{id}/refund/complete`

Guard: `order.pendingRefund` must exist (`422` otherwise).

```
amt       = order.pendingRefund.amount
remaining = payment.amount − payment.refundAmount
settle    = min(amt, remaining)
settle > 0 → book a payment refund of `settle`, reason = pendingRefund.reason or "Refund completed"   (§6.5)

order.refundStatus      = "completed"
order.paymentStatus     = payment fully refunded ? "refunded" : "partially_refunded"
order.refundedAmount   += amt
order.refundCompletedAt = now
order.pendingRefund     = null
event: "Refund completed", note = "<money(amt)> via <method> settled to customer"

refunds: the newest "pending" row of this order → status "completed", amount = amt, settledAt = now

method == "store_credit" AND settle > 0:
    CREDIT the customer's wallet `settle`, reason "Refund for order <orderNumber>", orderId, orderNumber
```

### 6.3 Fail — `POST /admin/orders/{id}/refund/fail`

```
order.refundStatus = "failed"            (pendingRefund is kept so the admin can see what failed)
event: "Refund failed", note = body.note or "Settlement failed — re-initiate the refund"
payment (if status = "refund_pending"):
    status = payment.refundAmount > 0 ? "partially_refunded" : "captured"; pendingRefund = null
refunds: the newest "pending" row of this order → status "failed"
```

After a failure the admin may initiate again (§6.1 allows it because `refundStatus` is no longer
`processing`).

### 6.4 Direct refund from the Payments screen — `POST /admin/payments/{id}/refund`

Immediately settled (no pending step).

Guards (`422`): `amount ≤ 0`; payment not `captured`/`partially_refunded`;
`amount > payment.amount − payment.refundAmount` → "Refund exceeds the remaining <money>".

```
book a payment refund of `amount`, reason = body.reason                                   (§6.5)
order.paymentStatus = payment fully refunded ? "refunded" : "partially_refunded"
event on the order: "Refund issued (<money(amount)>)", note = reason
refunds row: type "payment_refund", paymentId, orderId, orderNumber, amount,
             method "original_payment", reason or "Refund", status "completed", settledAt = now
```

Returns the updated payment.

### 6.5 "Book a payment refund" (shared helper)

```
payment.refundAmount += amount
payment.status        = payment.refundAmount ≥ payment.amount ? "refunded" : "partially_refunded"
payment.refundReason  = reason (keep the old one when reason is blank)
payment.refunds[]    += { id: "ref_" + random, amount, reason, at: now, by: actor }
payment.pendingRefund = null
```

`refundAmount` is the running total the list reads; `refunds[]` is the per-transaction history
the detail dialog reads. Keep both in step.

---

## 7. Returns

### 7.1 Eligibility (creating a return)

| Check | Customer `POST /returns` | Admin `POST /admin/returns` |
|---|---|---|
| Order belongs to the caller | required (`404` otherwise) | — |
| Order is not cancelled | required | required |
| Order is delivered (`shippingStatus = "delivered"`) | required | recommended; the panel only blocks cancelled orders |
| Within `RETURN_WINDOW_DAYS` of `deliveredAt` (fall back to `updatedAt`) | required | not enforced (support may make exceptions) |
| Each item matches an order line (`productId` + `variantId`) | required | required |
| Quantity ≤ ordered − already on other returns of this order whose status ≠ `rejected` | required | required |
| `refundMethod` | `original_payment` or `store_credit` | any of the four |

Violations → `422` with a sentence the customer can understand
(e.g. "The return window for this order has closed.").

### 7.2 The refund amount

Recompute on the server from the **order's** line prices — do not trust `refundAmount` in the
body:

```
gross         = Σ (orderLine.price × returnedQuantity)
discountShare = (order.subtotal > 0 AND order.discountAmount > 0)
                  ? min(gross, round(gross / order.subtotal × order.discountAmount))
                  : 0
refundAmount  = max(0, gross − discountShare)
```

Shipping, tax-on-top and COD fees are not refunded. (`src/utils/returns.js → netRefundForItems`.)

### 7.3 Lifecycle

```
requested ──► approved ──► pickup_scheduled ──► in_transit ──► received ──► refunded
     └────────────┴──────────────┴───────────────────┴────────────┴──► rejected
```

The panel drives the order of steps; the server should accept any forward move by an admin,
and refuse changes to a return that is already `refunded` or `rejected` (`422`).

### 7.4 The refund cascade

Triggered by `PATCH /admin/returns/{id}` when the saved return has `status = "refunded"` or the
body has `refundStatus = "processed"`. Run **once** per return (skip if it was already
processed).

```
validate 0 ≤ deductionAmount ≤ refundAmount                         (422 otherwise)
payable = max(0, refundAmount − deductionAmount)

1. PAYMENT (the order's payment, if any)
   book a payment refund of `payable`, reason "Return <returnNumber>"                     (§6.5)
   newPaymentStatus = payment fully refunded ? "refunded" : "partially_refunded"
   (no payment row → newPaymentStatus = "refunded")

2. COUPON — only when this return covers every unit of the order → §4

3. ORDER
   paymentStatus     = newPaymentStatus
   fulfillmentStatus = "returned"
   event: "Return refund processed (<returnNumber>)", note = "<money(payable)> refunded"

4. LEDGER — refunds row:
   type "return_refund", orderId, orderNumber, returnId, returnNumber, paymentId,
   amount = payable, method = return.refundMethod, reason "Return <returnNumber>",
   status "completed", couponRestored, initiatedAt = settledAt = now

5. STORE CREDIT — when return.refundMethod = "store_credit" AND payable > 0
                   AND NOT return.storeCreditCredited
   CREDIT the customer's wallet `payable`, reason "Refund for return <returnNumber>",
   orderId, orderNumber, refundId, refundNumber
   return.storeCreditCredited = true

6. RESTOCK — when body.restock = true: put return.items back in stock (§3); return.restocked = true
```

What the acceptance test checks after this call: wallet balance rose by `payable`; the newest
wallet transaction is a `credit` of `payable`; a `return_refund` ledger row exists with
`status: "completed"` and `method: "store_credit"`; the payment's `refundAmount` equals
`payable`; the order shows `fulfillmentStatus: "returned"`; stock is back to its original value.

---

## 8. Store-credit wallet

- **Ledger first.** Every movement is one `wallet_transactions` row with `balanceBefore` and
  `balanceAfter`. `users.store_credit` is updated in the same transaction to equal
  `balanceAfter`.
- Balance = `Σ credits − Σ debits`, never below 0.
- A **debit** can never exceed the balance. (`POST /orders` rejects an over-ask up front —
  §2.1 step 7 — so a capped debit should not occur.)
- Amounts are positive; `type` tells the direction.

| When | Type | Reason text |
|---|---|---|
| Order placed with store credit | debit | `Applied to order <orderNumber>` |
| Order cancelled, credit had been used | credit | `Store credit returned — <orderNumber> cancelled` |
| Order refund completed with method `store_credit` | credit | `Refund for order <orderNumber>` |
| Return refunded with method `store_credit` | credit | `Refund for return <returnNumber>` |

There is no admin screen for manual credit adjustments.

---

## 9. Reviews and the product rating

`products.rating` and `products.totalReviews` are what every product card prints. They are a
**server-maintained aggregate**:

```
rows         = reviews of the product WHERE status = "approved"
               AND (REVIEWS_INCLUDE_SAMPLE OR isSample = false)
totalReviews = count(rows)
rating       = totalReviews > 0 ? round(avg(rows.rating), 1) : 0
```

Recompute after **every** review write: customer submit (new or edit), admin create, admin
update (status, rating, product change, anything), admin delete.

Customer submissions always (re)enter `pending`, so editing an approved review temporarily
removes it from the average until an admin approves it again — that is intended.

---

## 10. Timelines (`statusHistory`)

Orders and returns each carry an append-only timeline that the admin detail dialogs render.

| Source | Entry |
|---|---|
| `POST /orders` | `{ by: "Customer", action: "Order placed" }` |
| `PATCH /admin/orders/{id}` with `event` | `{ by: admin, action: event.action, note: event.note }` |
| Cancellation, refunds, returns | the events listed in §5–§7 |
| `POST /returns` | `{ by: "Customer", action: "Return requested", note: "Reason: <reason>" }` |
| `POST /admin/returns` | `{ by: admin, action: "Return created", note: "Reason: <reason>" }` |
| `PATCH /admin/returns/{id}` with `event` | `{ by: admin, action, note }` |

Always set `at` on the server. Omit `note` when it is empty. The exact wording of `action` for
admin events comes from the panel (in `event.action`) — store it as sent.

---

## 11. Announcements, visibility and other read-side rules

| Rule | Detail |
|---|---|
| Announcement is live | `isActive` AND (`startsAt` null or ≤ now) AND (`endsAt` null or ≥ now) |
| Product visible | `isActive = true` |
| Product purchasable | visible AND `priceTBA = false` AND a price > 0 (own or variant) AND stock ≥ quantity |
| Category page scope | the category and all of its descendants |
| Coupon advertised (`GET /coupons`) | `isActive` AND not expired |
| Review public | `status = approved` AND (not sample, unless `includeSample=1`) |
| Email identity | compared and stored lower-case, everywhere (login, register, newsletter de-dup) |

---

## 12. Numbers the frontend computes that you must agree with

| Figure | Formula | Where in the frontend |
|---|---|---|
| Coupon discount | §2.1 step 4 | `couponDiscountFor` in `Checkout.js` |
| Shipping cost | §2.1 step 5 | `shippingCost` in `Checkout.js` |
| Tax | §2.1 step 6 | `taxAmount` in `Checkout.js` |
| COD availability | §2.1 step 8 | `codAvailable` in `Checkout.js` |
| Return refund | §7.2 | `netRefundForItems` in `utils/returns.js` |
| Payable refund | `max(0, refundAmount − deductionAmount)` | `payableRefund` in `utils/returns.js` |
| Refundable remainder | `payment.amount − payment.refundAmount` | `remainingOf` in `AdminPayments.js` |
| Product rating | §9 | `syncProductRating` in `api.js` |

If your figure and the browser's differ, the customer sees one number at checkout and another
on the confirmation page. When in doubt, read the function named in the right-hand column.
