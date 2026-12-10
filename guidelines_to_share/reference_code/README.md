# Reference code (read-only)

A selection of files from the frontend repository, at the same relative paths. When a guideline
document mentions `src/services/api.js`, open `reference_code/src/services/api.js`.

This is **not** a runnable application — most of the React app is not here. It is included so
you can read exactly what the browser sends and what it expects back. Do not edit these files:
`acceptance_suite/` runs the test in `src/services/` directly from this folder.

## The contract

| File | What to read it for |
|---|---|
| `src/services/api.js` | **Every request the frontend makes.** Each function has two branches: `if (IS_MOCK_API) { … }` is the mock (JSON Server) and shows the business logic the browser performs on localhost; the code after it is the call to **your** API. Implement the server side of the second branch, and move the logic of the first branch onto the server (doc 06). |
| `src/services/api.live.test.js` | The acceptance test — 50 scenarios with the exact expectations |
| `src/services/baseURL.js` | How the base URL and mock/live mode are chosen |
| `src/utils/errorMessage.js` | How an error response becomes the sentence on screen |
| `src/utils/authStorage.js` | Where the customer token is kept (`sessionStorage`, or `localStorage` with "Remember me") |

## Data rules

| File | What to read it for |
|---|---|
| `src/utils/product.js` | `normalizeProduct` (what a product must look like), `syncProductMedia` (how `images` / `image` derive from `media`), `isPriceKnown` |
| `src/utils/returns.js` | return reasons, refund methods, `netRefundForItems`, `payableRefund`, `isFullReturn` |
| `src/utils/orderStatus.js` | how three order statuses become the one word a customer sees |
| `src/utils/storeSettings.js` | which settings the storefront reads and their defaults |
| `src/utils/placeholders.js` | the `{{TOKEN}}` convention |
| `src/utils/categories.js` | category tree, ritual collections, `categoryScopeIds` |
| `src/utils/faqs.js`, `heroConfig.js`, `dealsConfig.js` | the shape and defaults of those records |
| `src/utils/imageFile.js` | size and format of review photos (they arrive as base64) |
| `src/utils/constants.js` | routes, payment-method ids, `ONLINE_PAYMENTS_ENABLED` |
| `src/config/brand.js` | `flags.showSampleReviews` and other fixed brand configuration |
| `src/theme/tokens.js` | `STOREFRONT_CONFIG.returnsWindowDays` (the 7-day return window) |

## How screens use the API

| File | What to read it for |
|---|---|
| `src/context/AuthContext.js`, `AdminContext.js` | login / logout / session restore |
| `src/context/CartContext.js` | the cart-to-server sync (GET, delete all, re-create) |
| `src/context/WishlistContext.js` | wishlist sync; why `productId` must be a number |
| `src/context/OrderContext.js` | how an order is submitted |
| `src/context/StoreSettingsContext.js` | when `GET /settings` is called |
| `src/pages/Checkout/Checkout.js` | **the order arithmetic** (search for "Order math") and the exact order payload (`placeOrder`) |
| `src/pages/OrderHistory/OrderHistory.js` | when a customer may cancel, review or return |
| `src/components/ReturnModal/ReturnModal.js`, `ReviewModal/ReviewModal.js` | the return and review payloads |
| `src/pages/Admin/AdminOrders.js` | fulfilment, payment status, cancel / recall, the refund dialog |
| `src/pages/Admin/AdminReturns.js` | the return workflow and the refund figure |
| `src/pages/Admin/AdminPayments.js` | the payments and refunds tables |
| `src/pages/Admin/AdminProducts.js` | the product form and the payload it builds |
| `src/pages/Admin/AdminCategories.js`, `AdminCoupons.js`, `AdminShipping.js`, `AdminSettings.js` | their payloads; which settings sections are saved |

## Other

| File | What it is |
|---|---|
| `server.js` | the mock server used on localhost (JSON Server with a safe delete) |
| `env.production.txt`, `env.example.txt` | the frontend's build-time settings — note `REACT_APP_API_URL` |

The UI code in these files (JSX, styles, animation) is irrelevant to you; skip to the functions
named above.
