import axios from "axios";
import BASE_URL, { IS_MOCK_API } from "./baseURL";
import brand from "../config/brand";
import authStorage from "../utils/authStorage";
import { formatCurrency } from "../utils/helpers";
import { isPriceKnown, normalizeProduct, syncProductMedia } from "../utils/product";
import { isPlaceholder } from "../utils/placeholders";
import { categoryScopeIds } from "../utils/categories";
import { getErrorMessage } from "../utils/errorMessage";
import { ADMIN_SESSION_EXPIRED_EVENT } from "../utils/adminSession";

// Money inside a timeline entry or an error message, in whole units and in the
// store's own currency (Settings > General) rather than a baked-in rupee sign.
const money = (n) => formatCurrency(n, null, { decimals: 0 });

// =============================================================================
// API Service
// =============================================================================
//
// Supports both JSON Server (development) and Laravel API (production).
// To switch to production: update REACT_APP_API_URL in .env and set
// REACT_APP_USE_MOCK_API=false. No other changes needed.
//
// JSON Server response format:  data directly
// Laravel API response format:  { success: true, data: {...}, meta: {...} }
// =============================================================================

const api = axios.create({
  baseURL: BASE_URL,
  headers: { "Content-Type": "application/json", Accept: "application/json" },
  timeout: 30000,
});

// ----- Request Interceptor: attach auth token -----
api.interceptors.request.use(
  (config) => {
    const isAdminRequest = config.url && config.url.includes("/admin/");
    const token = isAdminRequest
      ? sessionStorage.getItem("adminToken")
      : authStorage.get("token");
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
  },
  (error) => Promise.reject(error)
);

// ----- Response Interceptor: handle common errors -----
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response) {
      const { status } = error.response;
      if (status === 401) {
        // Drop only the session the expired/invalid token belongs to, and not
        // on failed login attempts (a wrong password must not log anyone out).
        const url = error.config?.url || "";
        if (!url.includes("/auth/login")) {
          if (url.includes("/admin/")) {
            sessionStorage.removeItem("admin");
            sessionStorage.removeItem("adminToken");
            // Tell the admin shell, so it returns to the sign-in screen now
            // instead of showing a panel whose every request is refused. This
            // is what makes a role change, a password reset or a deactivation
            // by a Super Admin take effect on the other person's open tab.
            if (typeof window !== "undefined" && typeof window.CustomEvent === "function") {
              window.dispatchEvent(new window.CustomEvent(ADMIN_SESSION_EXPIRED_EVENT));
            }
          } else {
            authStorage.remove("user");
            authStorage.remove("token");
          }
        }
      }
      if (status >= 500) console.error("[API] Server error:", error.response.data);
    }
    return Promise.reject(error);
  }
);

// =============================================================================
// Helper Functions
// =============================================================================

/** Extract data from response - handles both JSON Server and Laravel formats */
export const extractData = (response) => {
  if (response.data && typeof response.data === "object" && "success" in response.data) {
    return response.data.data;
  }
  return response.data;
};

/** Extract pagination meta from Laravel API response */
export const extractMeta = (response) => {
  return response.data?.meta || null;
};

/**
 * Storefront visibility gate for a single product.
 *
 * Admin → Products → "Active (visible on store)" writes `isActive`. A product
 * saved as a draft must disappear from every shopper-facing surface; the admin
 * console keeps seeing it through admin.getProducts(). `!== false` (rather than
 * `=== true`) matches the convention already used for categories, coupons and
 * shipping methods, so catalogue rows that predate the flag stay visible.
 */
export const isVisibleProduct = (product) => !!product && product.isActive !== false;

/** Same gate over a list; non-array input passes through untouched. */
export const visibleProducts = (list) =>
  Array.isArray(list) ? list.filter(isVisibleProduct) : list;

// ----- Product normalisation (see utils/product.js) -----
// EVERY product this service hands out has been through normalizeProduct(), in
// BOTH api modes, so no component ever has to ask which shape the backend
// stored: `media[]`, `images[]`, `image`, `categoryIds[]`, `priceTBA`,
// `heroOrder`, `shortName` and the editorial lists are always present and
// always the type the component expects. The write side is the twin of this:
// admin.createProduct/updateProduct run syncProductMedia() before sending.

/** normalizeProduct over a list; a non-array passes through untouched. */
const normalizeProducts = (list) =>
  Array.isArray(list) ? list.map(normalizeProduct) : list;

/** The storefront read: hide drafts, then normalise what is left. */
const visibleNormalized = (list) => normalizeProducts(visibleProducts(list));

// =============================================================================
// Review aggregates — the stars on a product CARD
// =============================================================================
//
// A product page can afford to read every approved review and average them; a
// product CARD cannot. So `product.rating` / `product.totalReviews` is the
// recorded aggregate every card, rail, search hit and wishlist row prints, and
// it has to be kept in step with the `reviews` collection or the two surfaces
// disagree: a five-star review approved in Admin → Reviews would show on the
// PDP while every card of that product still showed no stars at all.
//
// This recomputes the pair from the reviews a SHOPPER can actually see — the
// same gate `products.getReviews` applies (approved, and sample rows only while
// `brand.flags.showSampleReviews` is on) — and writes it back onto the product.
// Called after every review create, edit, status change and delete, on both the
// admin path and the customer's own. Mock-mode only: the Laravel API owns this
// server-side on the same endpoints, which is why the live branch never calls it.
//
// BEST EFFORT, ALWAYS. The review write has already succeeded by the time this
// runs; a failure here must leave the aggregate stale rather than report the
// review itself as failed.
const syncProductRating = async (productId) => {
  if (!IS_MOCK_API || productId == null || productId === "") return;
  try {
    const response = await api.get("/reviews", {
      params: { productId, status: "approved" },
    });
    const rows = (Array.isArray(response.data) ? response.data : []).filter(
      (row) => brand.flags.showSampleReviews || row?.isSample !== true
    );
    const total = rows.length;
    const sum = rows.reduce((acc, row) => acc + (Number(row.rating) || 0), 0);
    // One decimal — the precision every star row on the storefront prints.
    const rating = total > 0 ? Math.round((sum / total) * 10) / 10 : 0;
    await api.patch(`/products/${productId}`, { rating, totalReviews: total });
  } catch (error) {
    console.error("Sync product rating error:", error);
  }
};

/**
 * Catalogue order for a product list: the merchant's `heroOrder` first (it is
 * the one hand-arranged sequence in the data), then alphabetically. Products
 * with no heroOrder sort after every product that has one rather than to the
 * top, so an unordered row can never displace the arranged ones.
 */
const byHeroOrderThenName = (a, b) => {
  const ao = a?.heroOrder == null ? Number.POSITIVE_INFINITY : a.heroOrder;
  const bo = b?.heroOrder == null ? Number.POSITIVE_INFINITY : b.heroOrder;
  if (ao !== bo) return ao - bo;
  return String(a?.name || "").localeCompare(String(b?.name || ""), undefined, {
    numeric: true,
  });
};

/**
 * Stable partition: everything with a real price, then everything waiting on
 * one. Five of the eight launch products ship `priceTBA`, and a rail that opens
 * on three "Price on launch" cards reads as a broken shop — this keeps a
 * buyable product first without re-ranking within either group.
 */
const knownPriceFirst = (list) =>
  Array.isArray(list)
    ? [
        ...list.filter((p) => p?.priceTBA !== true),
        ...list.filter((p) => p?.priceTBA === true),
      ]
    : list;

/**
 * Is this announcement showing right now? `isActive` is the switch; `startsAt`
 * and `endsAt` are the optional window around it. An unparseable date is
 * ignored rather than hiding the row — a typo in the admin must not silently
 * empty the bar.
 */
const isLiveAnnouncement = (row, now = Date.now()) => {
  if (!row || row.isActive === false) return false;
  const starts = row.startsAt ? Date.parse(row.startsAt) : NaN;
  const ends = row.endsAt ? Date.parse(row.endsAt) : NaN;
  if (Number.isFinite(starts) && now < starts) return false;
  if (Number.isFinite(ends) && now > ends) return false;
  return true;
};

const bySortOrder = (a, b) => (a?.sortOrder ?? 0) - (b?.sortOrder ?? 0);

/**
 * A ritual's steps with the products they name attached — pure, so the pages,
 * the admin preview and the tests can all resolve a ritual against a product
 * list they already hold instead of each re-fetching the catalogue.
 *
 * A step whose product is missing (deleted, or a draft the storefront filtered
 * out) keeps `product: null`; the caller decides whether to skip the step or
 * show it without a card, and neither has to guard against undefined.
 *
 * @param {object} ritual              a ritual row (`steps[]` may be absent)
 * @param {Array}  products            any product list — normalised or raw
 * @returns {Array} steps in `order`, each with `product`/`alternativeProduct`
 */
export const resolveRitualSteps = (ritual, products = []) => {
  const steps = Array.isArray(ritual?.steps) ? ritual.steps : [];
  const byId = new Map(
    (Array.isArray(products) ? products : [])
      .filter(Boolean)
      .map((p) => [String(p.id), p])
  );
  const find = (id) => (id == null || id === "" ? null : byId.get(String(id)) || null);

  return steps
    .map((step, index) => {
      const order = Number(step?.order);
      return {
        ...step,
        order: Number.isFinite(order) ? order : index + 1,
        product: find(step?.productId),
        alternativeProduct: find(step?.alternativeProductId),
      };
    })
    .sort((a, b) => a.order - b.order);
};

/**
 * Rejection thrown when a deactivated account tries to sign in — the mock-mode
 * stand-in for Laravel's 403. Tagged so callers can tell it apart from a
 * genuine transport failure and keep it out of the console.
 */
// =============================================================================
// Admin users — helpers for the json-server (mock) branch
// =============================================================================
//
// On the live API these rules live in Laravel (Admin_Users_API_Guideline.md).
// json-server has no rules at all, so the mock branch applies the same ones
// here: localhost then behaves the way production will, and the messages below
// are the ones the backend is asked to send.

const adminUserError = (message, code, field) => {
  const err = new Error(message);
  err.code = code;
  if (field) err.field = field;
  return err;
};

/** A row of json-server's `admins`, shaped as the live API returns it — no password. */
const toSafeAdminUser = (row) => {
  if (!row) return null;
  const { password, ...safe } = row;
  return {
    ...safe,
    role: safe.role || "super_admin",
    phone: safe.phone || "",
    isActive: safe.isActive !== false,
    lastLoginAt: safe.lastLoginAt || null,
  };
};

/** The id of the admin signed in on this tab, or null. */
const sessionAdminId = () => {
  try {
    const stored = JSON.parse(sessionStorage.getItem("admin") || "null");
    return stored?.id ?? null;
  } catch {
    return null;
  }
};

const sameId = (a, b) => String(a) === String(b);

const isActiveSuperAdminRow = (row) =>
  Boolean(row) && row.isActive !== false && (row.role || "super_admin") === "super_admin";

const mockAdminRows = async () => {
  const response = await api.get("/admins");
  return Array.isArray(response.data) ? response.data : [];
};

/**
 * Refuse a change that would lock the panel: nobody reduces their OWN access,
 * and the last active Super Admin is never deleted, deactivated or demoted.
 */
const assertAdminAccessChangeAllowed = (rows, target, { role, isActive, removing = false }) => {
  const actorId = sessionAdminId();
  const self = actorId !== null && sameId(actorId, target.id);
  const currentRole = target.role || "super_admin";
  if (self) {
    if (removing) {
      throw adminUserError("You cannot delete your own account.", "ADMIN_SELF_DELETE");
    }
    if (isActive === false) {
      throw adminUserError("You cannot deactivate your own account.", "ADMIN_SELF_DEACTIVATE");
    }
    if (role !== undefined && role !== currentRole) {
      throw adminUserError("You cannot change your own role.", "ADMIN_SELF_ROLE", "role");
    }
  }
  const losesSuperAdmin =
    removing || isActive === false || (role !== undefined && role !== "super_admin");
  if (isActiveSuperAdminRow(target) && losesSuperAdmin) {
    const another = rows.some((row) => !sameId(row.id, target.id) && isActiveSuperAdminRow(row));
    if (!another) {
      throw adminUserError("At least one active Super Admin is required.", "LAST_SUPER_ADMIN");
    }
  }
};

const accountDisabledError = () => {
  const err = new Error(
    "This account has been deactivated. Please contact support if you think this is a mistake."
  );
  err.code = "ACCOUNT_DISABLED";
  return err;
};

// =============================================================================
// Email identity — an address is ONE account, whatever its capitalisation
// =============================================================================
//
// JSON Server's `?email=` filter is an exact, case-SENSITIVE string match, so a
// shopper who registered as `Asha@example.com` and typed `asha@example.com` a
// week later was told her password was wrong, and a second registration with
// the other casing quietly created a duplicate account beside the first. (The
// seed database still carries one such pair, which is how this was found.)
// Laravel's `users.email` is matched case-insensitively, so this was also a
// difference in behaviour between the two backends.
//
// `normalizeEmail` is what gets WRITTEN (register stores the address folded, so
// every new row is canonical), and `findUserByEmail` is what READS: it fetches
// the small mock user table once and compares folded, so either casing finds
// the one account. Both are mock-branch helpers — the live API owns this rule
// server-side.
const normalizeEmail = (email) => String(email || "").trim().toLowerCase();

/**
 * The mock user table, matched on a folded email and (optionally) an exact
 * password. Returns the row or null.
 */
const findUserByEmail = async (email, password) => {
  const target = normalizeEmail(email);
  if (!target) return null;
  const response = await api.get("/users");
  const rows = Array.isArray(response.data) ? response.data : [];
  return (
    rows.find(
      (row) =>
        normalizeEmail(row?.email) === target &&
        (password === undefined || row?.password === password)
    ) || null
  );
};

// The human-readable message for a failed request. It lives in
// utils/errorMessage.js so any screen can use it without importing (or, in a
// test, mocking) this whole module; re-exported because existing callers —
// AuthContext, AdminContext, Profile, the live-API suite — import it from here.
export { getErrorMessage };

// ----- Audit-trail helpers (mock mode) -----
// Orders and returns carry a statusHistory array — the timeline the Admin
// detail dialogs render. In mock mode each admin action appends an entry
// client-side; the Laravel branch sends the action with the request and the
// server appends it (deriving the actor from the bearer token).
const currentAdminName = () => {
  try {
    const a = JSON.parse(sessionStorage.getItem("admin") || "null");
    if (!a) return "Admin";
    return [a.firstName, a.lastName].filter(Boolean).join(" ") || a.email || "Admin";
  } catch {
    return "Admin";
  }
};

// `by` defaults to the signed-in admin; pass it explicitly (e.g. "Customer")
// when a storefront action drives the same backend cascade an admin would,
// so the timeline records who really initiated it.
const historyEvent = (action, note = "", by = null) => ({
  at: new Date().toISOString(),
  by: by || currentAdminName(),
  action,
  ...(note ? { note } : {}),
});

// ----- One shape for a new return, whoever asks for it ----------------------
// A return can be raised from two places — the shopper's My Orders and the
// admin's "New Return" — and both MUST write the same row. The storefront's
// create used to be a bare POST of whatever the caller passed, so a
// customer-raised return landed with no RET- number, no `status`, no
// `refundStatus` and no timeline: Admin → Returns then showed a blank Return #,
// counted it under none of the status chips, and its detail dialog offered no
// action because `status` matched no branch. This builder is that missing
// contract, applied on both paths.
//
// `by` names the actor the first timeline entry records — "Customer" when the
// request comes from the storefront, the signed-in admin otherwise (see
// historyEvent above).
const buildReturnRow = (data, { by = null, action = "Return created" } = {}) => {
  const now = new Date();
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return {
    returnNumber: `RET-${ymd}-${rand}`,
    status: "requested",
    refundStatus: "pending",
    refundMethod: data.refundMethod || "original_payment",
    deductionAmount: 0,
    restocked: false,
    // Return-leg shipping (the parcel coming BACK to the warehouse) is
    // recorded manually by the admin — mirrors the outbound tracking fields
    // and stays consistent with the "no shipping automation" rule.
    returnTrackingNumber: null,
    returnTrackingUrl: null,
    returnCarrier: null,
    pickupScheduledAt: null,
    images: [],
    notes: "",
    ...data,
    statusHistory: [historyEvent(action, data.reason ? `Reason: ${data.reason}` : "", by)],
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
  };
};

// Append a refund onto a payment record and return the patched row. Payments
// keep BOTH shapes in sync: refunds[] (per-transaction history) and
// refundAmount (running total, what the list/summary cards read). Status
// becomes partially_refunded until the running total covers the captured
// amount. Mock-only — the Laravel refund endpoint owns this server-side.
const appendPaymentRefund = async (payment, amount, reason) => {
  const prior = Number(payment.refundAmount) || 0;
  const total = prior + Number(amount);
  const status = total >= Number(payment.amount) ? "refunded" : "partially_refunded";
  const entry = {
    id: `ref_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    amount: Number(amount),
    reason: reason || "",
    at: new Date().toISOString(),
    by: currentAdminName(),
  };
  const response = await api.patch(`/payments/${payment.id}`, {
    status,
    refundAmount: total,
    refundReason: reason || payment.refundReason || "",
    refunds: [...(payment.refunds || []), entry],
    // Booking the money clears any "refund pending" stub left by initiation.
    pendingRefund: null,
    updatedAt: entry.at,
  });
  return response.data;
};

// Reflect a payment-status change onto the linked order (chips in Admin
// Orders, the customer's Order History badge) with a timeline entry.
// Best-effort — a missing order must never fail the payment update.
const reflectPaymentOnOrder = async (orderId, paymentStatus, action, note = "") => {
  if (orderId == null) return;
  try {
    const current = await api.get(`/orders/${orderId}`);
    await api.patch(`/orders/${orderId}`, {
      paymentStatus,
      statusHistory: [...(current.data.statusHistory || []), historyEvent(action, note)],
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Reflect payment on order error:", e);
  }
};

// The same reflection in the OTHER direction: an order's payment status changed
// in Admin → Orders, so the transaction in Admin → Payments has to follow.
//
// This is the daily COD workflow. "Mark as Paid" on a delivered cash order
// wrote `paymentStatus: "paid"` onto the order and nothing at all onto the
// payment, so Admin → Orders showed the order PAID while Admin → Payments kept
// showing the same transaction PENDING — and the Payments summary, which sums
// only `captured`/`partially_refunded` rows, went on excluding the money.
//
// Only the two states an order-side edit can legitimately assert are mapped.
// Refunds are deliberately NOT in the table: they are booked by the refund
// endpoints, which write `refundAmount`, the `refunds[]` history and the
// refunded/partially_refunded status together, and a blunt overwrite from here
// would flatten that detail. A payment already carrying a refund is therefore
// left alone.
const ORDER_TO_PAYMENT_STATUS = { paid: "captured", failed: "failed" };

const reflectOrderPaymentStatus = async (orderId, orderPaymentStatus) => {
  const target = ORDER_TO_PAYMENT_STATUS[orderPaymentStatus];
  if (!IS_MOCK_API || orderId == null || !target) return;
  try {
    const { data: rows } = await api.get("/payments", { params: { orderId } });
    const payment = (Array.isArray(rows) ? rows : [])[0];
    if (!payment || payment.status === target) return;
    // Never walk back over a settled refund (see the note above).
    if (["refunded", "partially_refunded", "refund_pending"].includes(payment.status)) return;
    await api.patch(`/payments/${payment.id}`, {
      status: target,
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Reflect order payment status error:", e);
  }
};

// When a return refund is processed in mock mode, cascade the outcome onto the
// linked order and payment so every surface stays consistent: Admin Orders
// (chips), Admin Payments (refund history + totals), and the customer's Order
// History (which derives a "cancelled" badge from paymentStatus ===
// "refunded"). The refunded figure is the PAYABLE amount: the requested
// refundAmount minus any admin deduction (restocking fee). Best-effort — a
// missing order or payment must never fail the return update. In production
// the Laravel branch performs this cascade server-side on the same
// updateReturn call, so the client behaviour is identical across both branches.
const reflectReturnRefund = async (ret) => {
  if (!ret) return;
  const stamp = new Date().toISOString();
  const payable = Math.max(0, (Number(ret.refundAmount) || 0) - (Number(ret.deductionAmount) || 0));
  try {
    const order = ret.orderId != null
      ? (await api.get(`/orders/${ret.orderId}`).catch(() => null))?.data || null
      : null;

    // Book the payable onto the linked payment first, so the order's
    // paymentStatus can mirror the REAL outcome: a partial return leaves the
    // payment (and order) "partially_refunded", only a full settlement reads
    // "refunded". (Previously the order was hard-stamped "refunded" even for a
    // partial return — corrected here.)
    const params = ret.orderId != null ? { orderId: ret.orderId } : { orderNumber: ret.orderNumber };
    const payRes = await api.get("/payments", { params }).catch(() => ({ data: [] }));
    const payment = Array.isArray(payRes.data) ? payRes.data[0] : payRes.data;
    let newPaymentStatus = "refunded";
    let paymentId = null;
    if (payment && payment.id != null) {
      paymentId = payment.id;
      const updated = await appendPaymentRefund(payment, payable, ret.returnNumber ? `Return ${ret.returnNumber}` : "Return refund");
      newPaymentStatus = updated.status === "refunded" ? "refunded" : "partially_refunded";
    }

    // A full return restores the coupon redemption (a partial one keeps it —
    // the refund already reflects the net, post-coupon value of the items).
    let couponRestored = false;
    const events = [historyEvent(`Return refund processed (${ret.returnNumber || "return"})`, `${money(payable)} refunded`)];
    if (order && order.couponCode && !order.couponRestored && isFullReturnOfOrder(order, ret)) {
      couponRestored = await restoreCouponByCode(order.couponCode);
      if (couponRestored) events.push(historyEvent("Coupon usage restored", `${order.couponCode} freed for reuse`));
    }

    if (ret.orderId != null) {
      await api.patch(`/orders/${ret.orderId}`, {
        paymentStatus: newPaymentStatus,
        fulfillmentStatus: "returned",
        ...(couponRestored ? { couponRestored: true } : {}),
        statusHistory: [...((order && order.statusHistory) || []), ...events],
        updatedAt: stamp,
      });
    }

    // First-class, settled refund ledger record linked to the return + order.
    const refundRec = await createRefundRecord({
      type: "return_refund",
      orderId: ret.orderId ?? null, orderNumber: ret.orderNumber ?? null,
      returnId: ret.id ?? null, returnNumber: ret.returnNumber ?? null,
      paymentId, amount: payable, method: ret.refundMethod || "original_payment",
      reason: ret.returnNumber ? `Return ${ret.returnNumber}` : "Return refund",
      status: "completed", couponRestored,
    });

    // When the return is refunded TO store credit, deposit it into the
    // customer's wallet (a credit ledger entry) so the money is actually usable.
    // Idempotent via storeCreditCredited so a retried/duplicate refund call
    // can't double-credit the wallet (the cancel path guards the same way).
    if ((ret.refundMethod || "") === "store_credit" && payable > 0 && order && order.userId != null && !ret.storeCreditCredited) {
      await creditWallet(order.userId, {
        amount: payable,
        reason: ret.returnNumber ? `Refund for return ${ret.returnNumber}` : `Refund for order ${ret.orderNumber || ret.orderId}`,
        orderId: ret.orderId ?? null, orderNumber: ret.orderNumber ?? null,
        refundId: refundRec?.id ?? null, refundNumber: refundRec?.refundNumber ?? null,
      });
      await api.patch(`/returns/${ret.id}`, { storeCreditCredited: true, updatedAt: new Date().toISOString() }).catch(() => {});
    }
  } catch (e) {
    console.error("Reflect return refund error:", e);
  }
};

// Put items back into sellable inventory: bumps the product's stock (and the
// matching variant's stock) by the item quantity. Shared by the return-refund
// cascade and order cancellation. Best-effort per item — a deleted product must
// never fail the caller. Mock-only; Laravel restocks server-side when the
// request carries restock: true.
const restockItems = async (items = []) => {
  for (const item of items) {
    if (item?.productId == null) continue;
    try {
      const res = await api.get(`/products/${item.productId}`);
      const product = res.data;
      const qty = Number(item.quantity) || 0;
      const patch = { stock: (Number(product.stock) || 0) + qty, updatedAt: new Date().toISOString() };
      if (item.variantId && Array.isArray(product.variants)) {
        patch.variants = product.variants.map((v) =>
          v.id === item.variantId ? { ...v, stock: (Number(v.stock) || 0) + qty } : v
        );
      }
      await api.patch(`/products/${item.productId}`, patch);
    } catch (e) {
      console.error("Restock item error:", e);
    }
  }
};

// When an order is placed in mock mode, record the payment transaction the
// gateway would have produced, so Admin → Payments (and the return-refund
// cascade, which looks payments up by orderId) sees every storefront order —
// not just the seeded ones. Shape mirrors the seeded records: order
// paymentStatus "paid" → captured razorpay transaction; COD → pending cash
// entry awaiting collection. Best-effort — a failed insert must never fail
// order creation. In production the Laravel branch creates the payment row
// server-side inside the same order-create call, so callers see identical
// behaviour and the client must not double-create there.
const createPaymentForOrder = async (order) => {
  if (!order || order.id == null) return;
  try {
    const stamp = new Date().toISOString();
    const ref = Date.now().toString(36).toUpperCase();
    const storeCreditApplied = Number(order.storeCreditUsed) || 0;
    // What the external gateway actually charged: the order total minus any
    // store credit applied. A fully store-credit order has nothing payable, so
    // the transaction is recorded against the wallet, not a card/COD gateway.
    const payable = order.amountPayable != null ? Number(order.amountPayable) : (Number(order.total) || 0);
    const fullyCredit = storeCreditApplied > 0 && payable <= 0;
    const isCod = order.paymentMethod === "cod";
    await api.post("/payments", {
      orderId: order.id,
      orderNumber: order.orderNumber || null,
      userId: order.userId ?? null,
      amount: fullyCredit ? (Number(order.total) || 0) : payable,
      currency: "INR",
      paymentMethod: fullyCredit ? "store_credit" : (order.paymentMethod || "card"),
      gateway: fullyCredit ? "store_credit" : (isCod ? "cod" : "razorpay"),
      transactionId: fullyCredit ? `wallet_${ref}` : (isCod ? null : `pay_MOCK${ref}`),
      gatewayOrderId: fullyCredit || isCod ? null : `order_MOCK${ref}`,
      status: fullyCredit ? "captured" : (order.paymentStatus === "paid" ? "captured" : "pending"),
      // How much of the order was settled with store credit (0 when none).
      storeCreditApplied,
      gatewayResponse: {},
      createdAt: stamp,
      updatedAt: stamp,
    });
  } catch (e) {
    console.error("Create payment record error:", e);
  }
};

// When an order is placed with a coupon in mock mode, bump that coupon's
// usedCount so Admin → Coupons reflects real redemptions and usageLimit checks
// advance (mirroring coupons.validate()). Matched case-insensitively on the
// stored code, which the Admin and checkout both keep uppercased/trimmed.
// Best-effort — an unknown/removed code must never fail order creation. In
// production the Laravel branch increments coupon usage server-side on the same
// order-create call, so the behaviour is identical across both branches and the
// client must not double-count there.
const redeemCouponByCode = async (code) => {
  const normalized = (code || "").trim();
  if (!normalized) return;
  try {
    const res = await api.get("/coupons", { params: { code: normalized } });
    const coupon = Array.isArray(res.data) ? res.data[0] : res.data;
    if (coupon && coupon.id != null) {
      await api.patch(`/coupons/${coupon.id}`, {
        usedCount: (Number(coupon.usedCount) || 0) + 1,
        updatedAt: new Date().toISOString(),
      });
    }
  } catch (e) {
    console.error("Redeem coupon error:", e);
  }
};

// How many times the signed-in shopper has already redeemed this code — the
// figure Admin → Coupons → "Per User Limit" is checked against. Counted from
// their own orders, matched the same case-insensitive way as redeemCouponByCode,
// and skipping orders whose redemption was already handed back (a full
// cancellation or return sets `couponRestored`, which frees the slot globally —
// it has to free the shopper's slot too, or a returned order would lock them
// out of a coupon nobody consumed). Mock-only; the Laravel branch counts this
// server-side inside coupons/validate.
const countUserRedemptions = async (code, userId) => {
  const normalized = (code || "").trim().toLowerCase();
  if (!normalized || userId == null) return 0;
  try {
    const res = await api.get("/orders", { params: { userId } });
    const orders = Array.isArray(res.data) ? res.data : [];
    return orders.filter(
      (o) =>
        !o.couponRestored &&
        String(o.couponCode || "").trim().toLowerCase() === normalized
    ).length;
  } catch (e) {
    // Never block a redemption because the order history could not be read —
    // the global usageLimit still applies, and Laravel is authoritative anyway.
    console.error("Count coupon redemptions error:", e);
    return 0;
  }
};

// The inverse of redeemCouponByCode. When a coupon order is FULLY cancelled or
// FULLY returned the redemption is given back: usedCount drops by one (floored
// at 0), which frees a usage slot and can clear a "limit reached" state in
// Admin → Coupons. Partial returns deliberately keep the redemption — the
// coupon was validly used on the order — and instead refund the NET amount.
// Returns true when a slot was actually restored. Best-effort — an unknown or
// removed code must never fail the cancellation/return. Mock-only; the Laravel
// branch decrements server-side inside the same transaction.
const restoreCouponByCode = async (code) => {
  const normalized = (code || "").trim();
  if (!normalized) return false;
  try {
    const res = await api.get("/coupons", { params: { code: normalized } });
    const coupon = Array.isArray(res.data) ? res.data[0] : res.data;
    if (coupon && coupon.id != null && (Number(coupon.usedCount) || 0) > 0) {
      await api.patch(`/coupons/${coupon.id}`, {
        usedCount: Math.max(0, (Number(coupon.usedCount) || 0) - 1),
        updatedAt: new Date().toISOString(),
      });
      return true;
    }
  } catch (e) {
    console.error("Restore coupon error:", e);
  }
  return false;
};

// Does this return cover the whole order (every unit ordered)? Drives coupon
// restoration and is intentionally simple: a single return whose summed
// quantities meet or exceed the order's. Multiple partial returns that together
// add up to "full" keep their redemption — documented behaviour.
const isFullReturnOfOrder = (order, ret) => {
  if (!order || !ret) return false;
  const orderedQty = (order.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  const returnedQty = (ret.items || []).reduce((s, it) => s + (Number(it.quantity) || 0), 0);
  return orderedQty > 0 && returnedQty >= orderedQty;
};

// =============================================================================
// Store-credit wallet (mock mode)
// =============================================================================
// The wallet is a ledger: every credit (a refund issued to store credit) and
// every debit (store credit spent at checkout) is one walletTransactions row,
// linked to the order/refund with a running balanceAfter and a timestamp. The
// ledger is the SOURCE OF TRUTH; users[].storeCredit is a denormalised cache
// kept equal to the ledger balance on every write, so the My Account wallet and
// checkout can read a balance cheaply. Mock-only — the Laravel branch owns the
// wallet server-side and exposes the same endpoints, so callers are identical.

// Sum a user's ledger → the authoritative available balance.
const computeWalletBalance = async (userId) => {
  if (userId == null) return 0;
  try {
    const res = await api.get("/walletTransactions", { params: { userId } });
    const rows = Array.isArray(res.data) ? res.data : [];
    const bal = rows.reduce(
      (sum, t) => sum + (t.type === "credit" ? Number(t.amount) || 0 : -(Number(t.amount) || 0)),
      0
    );
    return Math.max(0, Math.round(bal));
  } catch (e) {
    console.error("Compute wallet balance error:", e);
    return 0;
  }
};

// Keep the user's denormalised storeCredit cache equal to the ledger balance.
const syncUserStoreCredit = async (userId, balance) => {
  if (userId == null) return;
  try {
    await api.patch(`/users/${userId}`, {
      storeCredit: Math.max(0, Math.round(balance)),
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Sync user store credit error:", e);
  }
};

// Append one ledger entry (credit or debit) and refresh the cache. Debits are
// guarded against overspend — the amount is capped at the live balance so the
// wallet can never go negative — and a debit with no balance is a no-op.
// Returns the created row (or null when nothing was written).
const writeWalletTransaction = async (
  userId,
  { type, amount, reason = "", orderId = null, orderNumber = null, refundId = null, refundNumber = null } = {}
) => {
  if (userId == null) return null;
  const requested = Math.max(0, Math.round(Number(amount) || 0));
  if (requested <= 0) return null;
  try {
    const balanceBefore = await computeWalletBalance(userId);
    let applied = requested;
    if (type === "debit") {
      if (balanceBefore <= 0) return null;
      applied = Math.min(requested, balanceBefore); // never overspend
    }
    const balanceAfter = type === "credit" ? balanceBefore + applied : balanceBefore - applied;
    const stamp = new Date().toISOString();
    const res = await api.post("/walletTransactions", {
      userId, type, amount: applied,
      reason, orderId, orderNumber, refundId, refundNumber,
      balanceBefore, balanceAfter,
      createdAt: stamp,
    });
    await syncUserStoreCredit(userId, balanceAfter);
    return res.data;
  } catch (e) {
    console.error("Write wallet transaction error:", e);
    return null;
  }
};

const creditWallet = (userId, opts) => writeWalletTransaction(userId, { ...opts, type: "credit" });
const debitWallet = (userId, opts) => writeWalletTransaction(userId, { ...opts, type: "debit" });

// First-class refund ledger (the `refunds` collection). Every refund — from an
// order cancellation, an order-level refund, a recall, or a processed return —
// writes one record here, linked to the order (and the return / payment where
// applicable) with amount, method, reason, status and timestamps. This is the
// queryable surface Admin → Payments lists under "Refunds" and the audit trail
// finance reconciles against; the order/payment remain the source of truth for
// state, so a failed ledger write must never block the refund. Mock-only;
// Laravel persists the record server-side on the same call.
const createRefundRecord = async ({
  type, orderId = null, orderNumber = null, returnId = null, returnNumber = null,
  paymentId = null, amount, method = "original_payment", reason = "",
  reference = null, status = "pending", couponRestored = false, by = null,
} = {}) => {
  try {
    const now = new Date();
    const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
    const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
    const res = await api.post("/refunds", {
      refundNumber: `REF-${ymd}-${rand}`,
      type, orderId, orderNumber, returnId, returnNumber, paymentId,
      amount: Number(amount) || 0, method, reason, reference, status, couponRestored,
      initiatedAt: now.toISOString(),
      settledAt: status === "completed" ? now.toISOString() : null,
      by: by || currentAdminName(),
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    return res.data;
  } catch (e) {
    console.error("Create refund record error:", e);
    return null;
  }
};

// Move an order's in-flight ledger record to a terminal state when the refund
// settles (completed) or bounces (failed). Targets the newest pending record
// for the order. Best-effort.
const finalizeRefundRecord = async (orderId, status, { settledAmount = null } = {}) => {
  if (orderId == null) return;
  try {
    const res = await api.get("/refunds", { params: { orderId, status: "pending" } });
    const rows = Array.isArray(res.data) ? res.data : [];
    if (rows.length === 0) return;
    const rec = rows.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))[0];
    const stamp = new Date().toISOString();
    await api.patch(`/refunds/${rec.id}`, {
      status,
      ...(settledAmount != null ? { amount: Number(settledAmount) } : {}),
      settledAt: status === "completed" ? stamp : null,
      updatedAt: stamp,
    });
  } catch (e) {
    console.error("Finalize refund record error:", e);
  }
};

// Surface an in-flight refund on the linked payment so Admin → Payments shows
// "Refund Pending" while the money is on its way back (gateways and bank/UPI
// transfers settle days later). Does NOT book the money yet — refundAmount
// stays put until completeOrderRefund settles it via appendPaymentRefund — so
// the captured total is still counted as held. Only a payment actually holding
// money can enter this state. Best-effort.
const markPaymentRefundPending = async (orderId, { amount, method, reason } = {}) => {
  if (orderId == null) return;
  try {
    const res = await api.get("/payments", { params: { orderId } });
    const payment = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!payment || payment.id == null) return;
    if (!["captured", "partially_refunded"].includes(payment.status)) return;
    await api.patch(`/payments/${payment.id}`, {
      status: "refund_pending",
      pendingRefund: {
        amount: Number(amount) || 0,
        method: method || "original_payment",
        reason: reason || "Refund",
        initiatedAt: new Date().toISOString(),
        by: currentAdminName(),
      },
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Mark payment refund pending error:", e);
  }
};

// Roll a payment back out of "refund pending" when the settlement fails, so the
// admin can re-initiate. Returns to partially_refunded if earlier refunds were
// booked, otherwise to captured. Best-effort.
const revertPaymentRefundPending = async (orderId) => {
  if (orderId == null) return;
  try {
    const res = await api.get("/payments", { params: { orderId } });
    const payment = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!payment || payment.id == null || payment.status !== "refund_pending") return;
    await api.patch(`/payments/${payment.id}`, {
      status: (Number(payment.refundAmount) || 0) > 0 ? "partially_refunded" : "captured",
      pendingRefund: null,
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Revert payment refund pending error:", e);
  }
};

// A COD order cancelled before the cash was collected — or an online order
// whose authorization was never captured — has no money to refund. Void the
// linked payment so Admin → Payments stops showing it as awaiting collection.
// Only ever voids a still-PENDING (uncollected/uncaptured) payment; captured
// money is returned through the refund path, never voided. Best-effort.
const voidPaymentForOrder = async (orderId, reason = "") => {
  if (orderId == null) return;
  try {
    const res = await api.get("/payments", { params: { orderId } });
    const payment = Array.isArray(res.data) ? res.data[0] : res.data;
    if (!payment || payment.id == null || payment.status !== "pending") return;
    await api.patch(`/payments/${payment.id}`, {
      status: "voided",
      refundReason: reason || payment.refundReason || "Order cancelled",
      updatedAt: new Date().toISOString(),
    });
  } catch (e) {
    console.error("Void payment error:", e);
  }
};

// Shared cancellation cascade used by BOTH the admin (admin.cancelOrder) and the
// storefront (orders.cancel), so a customer- and an admin-initiated
// cancellation resolve to *identical* state across every module. Payment-method
// and fulfillment aware:
//   • refund { amount?, method } — money was captured (online paid, or COD
//     collected): the order's refundStatus → "processing" with a pendingRefund
//     stub, the linked payment flips to "refund_pending", a ledger record opens
//     (pending), and it settles later via completeOrderRefund.
//   • voidPayment: true — nothing to return (online never captured / COD not
//     collected): the linked payment is voided.
//   • recall { trackingNumber?, trackingUrl?, carrier? } — the parcel had
//     already shipped, so it's recalled to the warehouse and the return-leg
//     tracking is recorded on the order.
//   • restock: true — items go back to inventory.
//   • A coupon on the cancelled order has its redemption restored.
// `actor` names who initiated it ("Customer" for the storefront path).
const performCancel = async (id, opts = {}, actor = null) => {
  const { reason = "", restock = false, refund = null, voidPayment = false, recall = null } = opts;
  const current = (await api.get(`/orders/${id}`)).data;
  const stamp = new Date().toISOString();
  const events = [historyEvent("Order cancelled", reason, actor)];
  const patch = {
    fulfillmentStatus: "cancelled",
    cancelReason: reason || null,
    cancelledAt: stamp,
    updatedAt: stamp,
  };

  if (recall) {
    patch.recall = {
      trackingNumber: recall.trackingNumber || null,
      trackingUrl: recall.trackingUrl || null,
      carrier: recall.carrier || null,
      scheduledAt: stamp,
      by: actor || currentAdminName(),
    };
    patch.shippingStatus = "recalled";
    events.push(historyEvent(
      "Shipment recall initiated",
      recall.trackingNumber ? `Return tracking ${recall.trackingNumber}` : "Parcel recalled to warehouse",
      actor
    ));
  }

  let refundOpened = null;
  if (refund) {
    // Refund only the EXTERNALLY captured amount (total minus any store credit
    // that was applied) — the store-credit portion is returned to the wallet
    // separately below, never double-refunded to the card/UPI.
    const externalCaptured = current.amountPayable != null
      ? Number(current.amountPayable)
      : (Number(current.total) || 0);
    const amount = Number(refund.amount) ||
      Math.max(0, externalCaptured - (Number(current.refundedAmount) || 0));
    const method = refund.method || "original_payment";
    patch.refundStatus = "processing";
    patch.refundMethod = method;
    patch.pendingRefund = {
      amount, method,
      reason: reason || "Order cancelled",
      reference: refund.reference || null,
      initiatedAt: stamp,
      by: actor || currentAdminName(),
    };
    events.push(historyEvent(
      "Refund initiated",
      `${money(amount)} via ${method.replace(/_/g, " ")} — settlement pending`,
      actor
    ));
    await markPaymentRefundPending(id, { amount, method, reason: reason || "Order cancelled" });
    refundOpened = { amount, method };
  } else if (voidPayment) {
    patch.paymentStatus = "voided";
    events.push(historyEvent("Payment voided", "No captured payment to refund", actor));
    await voidPaymentForOrder(id, reason || "Order cancelled");
  } else if ((current.paymentStatus || "") === "pending") {
    // No money to return and the caller didn't flag a void, but the payment is
    // still uncollected (e.g. a COD order cancelled/recalled before delivery) —
    // void it so Admin → Payments doesn't leave it awaiting collection.
    patch.paymentStatus = "voided";
    events.push(historyEvent("Payment voided", "Cash on delivery not collected", actor));
    await voidPaymentForOrder(id, reason || "Order cancelled");
  }

  // If the order was paid (partly or fully) with store credit, return exactly
  // what was DEBITED for it — summed from the ledger, so a capped/partial debit
  // can never be over-refunded — to the wallet (instant, unlike the external
  // refund). Idempotent via storeCreditReturned so a re-cancel can't double-credit.
  if ((Number(current.storeCreditUsed) || 0) > 0 && !current.storeCreditReturned && current.userId != null) {
    const dRes = await api
      .get("/walletTransactions", { params: { userId: current.userId, orderId: current.id, type: "debit" } })
      .catch(() => ({ data: [] }));
    const spent = (Array.isArray(dRes.data) ? dRes.data : []).reduce((s, t) => s + (Number(t.amount) || 0), 0);
    if (spent > 0) {
      const returned = await creditWallet(current.userId, {
        amount: spent,
        reason: `Store credit returned — ${current.orderNumber || current.id} cancelled`,
        orderId: current.id, orderNumber: current.orderNumber,
      });
      if (returned) {
        patch.storeCreditReturned = true;
        events.push(historyEvent("Store credit returned", `${money(spent)} added back to your wallet`, actor));
        // A fully-store-credit order's captured store_credit payment must be
        // reversed too, so Admin → Payments doesn't show captured money against
        // a cancelled order. (Partial orders reverse the EXTERNAL payment via the
        // refund path above; the credit portion isn't booked as a separate payment.)
        try {
          const pRes = await api.get("/payments", { params: { orderId: current.id } });
          const pay = Array.isArray(pRes.data) ? pRes.data[0] : pRes.data;
          if (pay && pay.id != null && pay.paymentMethod === "store_credit" && ["captured", "partially_refunded"].includes(pay.status)) {
            await appendPaymentRefund(pay, spent, `Store credit returned — ${current.orderNumber || current.id} cancelled`);
          }
        } catch (e) {
          console.error("Reverse store-credit payment error:", e);
        }
      }
    }
  }

  let couponRestored = false;
  if (current.couponCode && !current.couponRestored) {
    couponRestored = await restoreCouponByCode(current.couponCode);
    if (couponRestored) {
      patch.couponRestored = true;
      events.push(historyEvent("Coupon usage restored", `${current.couponCode} freed for reuse`, actor));
    }
  }

  patch.statusHistory = [...(current.statusHistory || []), ...events];
  const response = await api.patch(`/orders/${id}`, patch);
  if (restock) await restockItems(current.items);
  if (refundOpened) {
    await createRefundRecord({
      type: recall ? "recall_refund" : "order_cancellation",
      orderId: current.id, orderNumber: current.orderNumber,
      amount: refundOpened.amount, method: refundOpened.method,
      reason: reason || "Order cancelled", status: "pending",
      couponRestored, by: actor || currentAdminName(),
    });
  }
  return response.data;
};

// Resilient DELETE for mock mode.
//
// json-server's STOCK delete handler removes the row from its in-memory store
// FIRST and only then runs a "dependent cascade" scan (getRemovable) across every
// foreign-key field in the database. Seed/generated rows legitimately carry NULL
// foreign keys, and that scan calls `null.toString()`, which throws — so the
// request returns HTTP 500 even though the row is already gone. That is the
// "delete → 500, but the item is actually deleted (and vanishes on reload)"
// desync the admin sees. The bundled backend (server.js) overrides DELETE to be
// safe and return 200, but a developer running a stale server process — or the
// bare `json-server --watch` binary — can still hit the stock handler.
//
// So: if the DELETE errors, verify whether the row is actually gone. A confirmed
// 404 means the delete succeeded despite the error status, so resolve normally.
// Only a row that is STILL PRESENT (or that we cannot verify) is surfaced as a
// genuine failure. This never hides a real error — it only reconciles a delete
// that the backend completed but mis-reported.
const deleteWithVerify = async (path) => {
  try {
    const response = await api.delete(path);
    return response.data;
  } catch (error) {
    try {
      await api.get(path);
    } catch (verifyError) {
      // The resource is gone → the delete did take effect.
      if (verifyError.response?.status === 404) return {};
    }
    // Still there, or the verification itself failed → report the real error.
    throw error;
  }
};

// =============================================================================
// API Service Object
// =============================================================================
const apiService = {

  // ===========================================================================
  // Auth
  // ===========================================================================
  auth: {
    login: async (credentials) => {
      try {
        const { remember = false, ...creds } = credentials;
        if (IS_MOCK_API) {
          // Folded email, exact password (see findUserByEmail).
          const user = await findUserByEmail(creds.email, creds.password);
          if (!user) return null;
          // Admin → Users → "Deactivate" writes isActive:false. Honour it here,
          // or the deactivation is cosmetic and the account keeps signing in.
          // Distinct from the null (bad credentials) branch: the shopper's
          // password is fine and telling them so saves a pointless reset.
          if (user.isActive === false) throw accountDisabledError();
          // Store a token like the Laravel branch does — AuthContext only
          // restores a session on reload when BOTH user and token exist, so
          // without this a mock-mode login is lost on every refresh.
          authStorage.set("token", `mock-token-${user.id}-${Date.now()}`, remember);
          // Never let the db.json password reach component state / storage.
          const { password, confirmPassword, ...safeUser } = user;
          return safeUser;
        }
        const response = await api.post("/auth/login", { ...creds, remember });
        const data = extractData(response);
        if (data?.token) authStorage.set("token", data.token, remember);
        return data?.user || null;
      } catch (error) {
        // A disabled account is an expected outcome, not a fault — keep the
        // console clean and let AuthContext show the message (same rule the
        // coupon validator follows for a rejected code).
        if (error.code !== "ACCOUNT_DISABLED") console.error("Login error:", error);
        throw error;
      }
    },

    register: async (userData) => {
      try {
        const { confirmPassword, ...rest } = userData;
        if (IS_MOCK_API) {
          // JSON Server has no unique-email rule; mirror Laravel's 422 here.
          // Matched folded, so `Asha@…` cannot open a second account beside
          // `asha@…` — and stored folded, so every new row is canonical.
          const existing = await findUserByEmail(rest.email);
          if (existing) {
            const err = new Error("An account with this email already exists. Please log in instead.");
            err.code = "EMAIL_TAKEN";
            throw err;
          }
          const now = new Date().toISOString();
          const response = await api.post("/users", {
            ...rest,
            email: normalizeEmail(rest.email),
            avatar: null,
            addresses: [],
            isActive: true,
            createdAt: now,
            updatedAt: now,
          });
          const { password, ...safeUser } = response.data;
          return safeUser;
        }
        const response = await api.post("/auth/register", { ...rest, password_confirmation: confirmPassword });
        return extractData(response);
      } catch (error) {
        // Expected validation outcome, not a fault — keep the console clean.
        if (error.code !== "EMAIL_TAKEN") console.error("Register error:", error);
        throw error;
      }
    },

    logout: async () => {
      try {
        if (!IS_MOCK_API) await api.post("/auth/logout");
      } finally {
        authStorage.remove("user");
        authStorage.remove("token");
      }
    },

    getUser: async () => {
      try {
        if (IS_MOCK_API) {
          const stored = authStorage.get("user");
          return stored ? JSON.parse(stored) : null;
        }
        const response = await api.get("/auth/user");
        return extractData(response);
      } catch (error) { console.error("Get user error:", error); throw error; }
    },

    updateUser: async (updates) => {
      try {
        if (IS_MOCK_API) {
          const stored = authStorage.get("user");
          if (!stored) return null;
          const user = JSON.parse(stored);
          const response = await api.patch(`/users/${user.id}`, updates);
          return response.data;
        }
        const response = await api.put("/auth/user", updates);
        return extractData(response);
      } catch (error) { console.error("Update user error:", error); throw error; }
    },

    changePassword: async (passwordData) => {
      try {
        // Caller passes a single object: { currentPassword, newPassword, confirmPassword }.
        const { currentPassword, newPassword, confirmPassword } = passwordData || {};
        // JSON Server has no auth/password endpoint, so the mock branch does the
        // work the Laravel one would: CHECK the current password, then WRITE the
        // new one. It used to `return { success: true }` unconditionally, which
        // made Profile → Settings lie twice over — a wrong current password was
        // accepted, and the password never actually changed, so the next sign-in
        // wanted the old one. Same reads/writes the rest of this branch uses
        // (login's /users lookup, updateUser's PATCH /users/:id).
        if (IS_MOCK_API) {
          const stored = authStorage.get("user");
          if (!stored) throw new Error("Not signed in.");
          const { id, email } = JSON.parse(stored);
          // Folded, so a session opened under either casing can still confirm
          // its own password (see findUserByEmail).
          const match = await findUserByEmail(email, currentPassword);
          if (!match) {
            const err = new Error("Your current password is not correct.");
            err.code = "WRONG_PASSWORD";
            throw err;
          }
          if (newPassword !== confirmPassword) {
            const err = new Error("The new passwords do not match.");
            err.code = "PASSWORD_MISMATCH";
            throw err;
          }
          await api.patch(`/users/${id}`, {
            password: newPassword,
            updatedAt: new Date().toISOString(),
          });
          return { success: true };
        }
        // Laravel expects snake_case, same convention as register's
        // password_confirmation. Map here so callers keep the camelCase shape.
        const response = await api.put("/auth/password", {
          current_password: currentPassword,
          password: newPassword,
          password_confirmation: confirmPassword,
        });
        return extractData(response);
      } catch (error) {
        // A wrong password is an expected outcome, not a fault — same rule the
        // login and register branches above follow. Keep the console clean and
        // let the caller print the message.
        if (error.code !== "WRONG_PASSWORD" && error.code !== "PASSWORD_MISMATCH") {
          console.error("Change password error:", error);
        }
        throw error;
      }
    },
  },

  // ===========================================================================
  // Products
  // ===========================================================================
  products: {
    // Every storefront read below goes through visibleProducts()/isVisibleProduct()
    // so Admin → Products → "Active (visible on store)" is the single switch that
    // decides whether shoppers can reach a product — catalogue, search, home
    // rails, category pages, related rails and the PDP alike. Admin screens use
    // admin.getProducts(), which deliberately returns drafts too. Same
    // `!== false` convention the categories/coupons/shipping readers use, so a
    // legacy row with no isActive field stays visible.
    getAll: async (params = {}) => {
      try {
        const response = await api.get("/products", { params });
        return visibleNormalized(extractData(response));
      } catch (error) { console.error("Get products error:", error); throw error; }
    },

    getById: async (id) => {
      try {
        const response = await api.get(`/products/${id}`);
        const product = extractData(response);
        // A draft reached by its direct URL must 404 like any hidden page, not
        // render a buyable PDP. ProductDetails treats null as "not found".
        return isVisibleProduct(product) ? normalizeProduct(product) : null;
      } catch (error) { console.error("Get product error:", error); throw error; }
    },

    getBySlug: async (slug) => {
      try {
        let product;
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params: { slug } });
          product = Array.isArray(response.data) ? response.data[0] : response.data;
        } else {
          const response = await api.get(`/products/slug/${slug}`);
          product = extractData(response);
        }
        return isVisibleProduct(product) ? normalizeProduct(product) : null;
      } catch (error) { console.error("Get product by slug error:", error); throw error; }
    },

    getFeatured: async (limit = 10) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params: { featured: true } });
          return visibleNormalized(response.data).slice(0, limit);
        }
        const response = await api.get("/products/featured", { params: { limit } });
        return visibleNormalized(extractData(response));
      } catch (error) { console.error("Get featured products error:", error); throw error; }
    },

    getTrending: async (limit = 10) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params: { trending: true } });
          return visibleNormalized(response.data).slice(0, limit);
        }
        const response = await api.get("/products/trending", { params: { limit } });
        return visibleNormalized(extractData(response));
      } catch (error) { console.error("Get trending products error:", error); throw error; }
    },

    getByCategory: async (categoryId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params: { categoryId } });
          return visibleNormalized(response.data);
        }
        const response = await api.get(`/products/category/${categoryId}`);
        return visibleNormalized(extractData(response));
      } catch (error) { console.error("Get products by category error:", error); throw error; }
    },

    /**
     * The eight hero products, in the order the merchant arranged them.
     *
     * The LAMIKAA hero is PRODUCT-DRIVEN: a product opts into the carousel by
     * carrying a `heroOrder` (and the `heroHeadline`/`heroSubtext` the slide
     * prints), which is what replaced the old admin-managed slide collection.
     * Admin → Hero writes the order through admin.setHeroOrder().
     *
     * Mock mode reads the catalogue and filters; the Laravel endpoint does the
     * same server-side. Both are sorted here, so the carousel's order can never
     * depend on which backend answered.
     */
    getHeroProducts: async () => {
      try {
        const rows = IS_MOCK_API
          ? visibleNormalized((await api.get("/products")).data)
          : visibleNormalized(extractData(await api.get("/products/hero")));
        return (Array.isArray(rows) ? rows : [])
          .filter((p) => p.heroOrder != null)
          .sort((a, b) => a.heroOrder - b.heroOrder);
      } catch (error) { console.error("Get hero products error:", error); throw error; }
    },

    /**
     * A category page in one round trip: the category record and the products
     * that belong to it.
     *
     * A LAMIKAA product lives in SEVERAL categories (`categoryIds[]` — the face
     * wash is both "Face care" and "Cleansers"), while `categoryId` stays the
     * primary home every older consumer reads. Membership is therefore "listed
     * in categoryIds, OR primary category" — a record that predates the array
     * still resolves through its single id.
     *
     * @returns {Promise<{category: object|null, products: Array}>}
     *          An unknown slug resolves to `{ category: null, products: [] }`
     *          so the page can render its own 404 rather than catch.
     */
    getByCategorySlug: async (slug) => {
      try {
        if (IS_MOCK_API) {
          const category = await apiService.categories.getBySlug(slug);
          if (!category) return { category: null, products: [] };
          // A parent lists its sub-categories' products too, so "Face Care"
          // shows what is filed under its children as well as under itself.
          const allCategories = await apiService.categories.getAll().catch(() => []);
          const scope = new Set(
            categoryScopeIds(category, Array.isArray(allCategories) ? allCategories : []).map(String)
          );
          const response = await api.get("/products");
          const products = visibleNormalized(response.data)
            .filter(
              (p) =>
                p.categoryIds.some((c) => scope.has(String(c))) ||
                scope.has(String(p.categoryId))
            )
            .sort(byHeroOrderThenName);
          return { category, products };
        }
        const response = await api.get(`/products/category/slug/${slug}`);
        const data = extractData(response) || {};
        return {
          category: data.category ?? null,
          products: visibleNormalized(data.products ?? []).sort(byHeroOrderThenName),
        };
      } catch (error) { console.error("Get products by category slug error:", error); throw error; }
    },

    /**
     * "Shop by concern": every product that names this concern slug.
     *
     * `concerns[]` on a product holds slugs, not ids, so the filter needs no
     * join — the concern RECORD is resolved separately only to give the page a
     * display name. That lookup is deliberately tolerant: a missing /concerns
     * collection must not cost the shopper the product list.
     *
     * @returns {Promise<{concern: object|null, products: Array}>}
     */
    getByConcern: async (slug) => {
      try {
        const all = await apiService.concerns.getAll().catch(() => []);
        const concern =
          (Array.isArray(all) ? all : []).find((c) => String(c?.slug) === String(slug)) ||
          null;
        const rows = IS_MOCK_API
          ? visibleNormalized((await api.get("/products")).data).filter((p) =>
              p.concerns.some((c) => String(c) === String(slug))
            )
          : visibleNormalized(
              extractData(await api.get("/products", { params: { concern: slug } }))
            );
        return {
          concern,
          products: (Array.isArray(rows) ? rows : []).sort(byHeroOrderThenName),
        };
      } catch (error) { console.error("Get products by concern error:", error); throw error; }
    },

    /**
     * Full-text product search.
     *
     * Mock mode uses json-server's `?q=`, which searches every field of every
     * record — broad, and good enough for eight products. Ranking is the
     * caller's job (src/utils/search.js), not the transport's.
     *
     * LIVE CONTRACT: `GET /products?search=` must search, at minimum,
     * `name`, `shortName`, `tags[]`, `concerns[]`, `keyIngredients[].name`,
     * `benefits[]` and `description` — those are the fields a shopper types at
     * ("black rice", "serum", "hydration", "brightening", "kaji nemu").
     */
    search: async (query) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params: { q: query } });
          return visibleNormalized(response.data);
        }
        const response = await api.get("/products", { params: { search: query } });
        return visibleNormalized(extractData(response));
      } catch (error) { console.error("Search products error:", error); throw error; }
    },

    /**
     * Approved reviews for one product.
     *
     * SAMPLE REVIEWS ARE GATED HERE, once, for every surface. The seed carries
     * two rows flagged `isSample: true` so the admin Reviews screen has
     * something to show; nothing fabricated may reach a shopper, so they are
     * dropped unless the caller asks for them or the owner flips
     * `brand.flags.showSampleReviews` (BRAND.md §3.9 rule 6).
     *
     * @param {string|number} productId
     * @param {{includeSample?: boolean}} [options]  admin surfaces pass true
     */
    getReviews: async (
      productId,
      { includeSample = brand.flags.showSampleReviews } = {}
    ) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/reviews", { params: { productId, status: "approved" } });
          const rows = Array.isArray(response.data) ? response.data : [];
          return includeSample ? rows : rows.filter((row) => row?.isSample !== true);
        }
        const response = await api.get(`/products/${productId}/reviews`, {
          params: { includeSample: includeSample ? 1 : 0 },
        });
        return extractData(response);
      } catch (error) { console.error("Get reviews error:", error); throw error; }
    },

    // Related / "you may also like" — resolved from REAL catalogue data only, in
    // priority order: (1) the merchant's curated `relatedProductIds`, then
    // (2) any SHARED category (`categoryIds[]`, falling back to the primary
    // `categoryId` for a record that predates the array), then (3) shared
    // tags/brand to top up. Never returns the product itself; deduped; capped
    // at `limit`. Drives the AOV carousel.
    //
    // The finished list is partitioned known-price-first, so a rail can never
    // open on three "Price on launch" cards while priced products sit below the
    // fold. The partition is stable: curation order survives inside each group.
    getRelated: async (product, limit = 10) => {
      if (!product) return [];
      try {
        const self = normalizeProduct(product);
        const all = await apiService.products.getAll();
        const list = Array.isArray(all) ? all : [];
        const selfId = String(self.id);
        const active = (p) => p && p.isActive !== false && String(p.id) !== selfId;
        const out = [];
        const seen = new Set([selfId]);
        const push = (p) => {
          if (p && active(p) && !seen.has(String(p.id))) {
            seen.add(String(p.id));
            out.push(p);
          }
        };
        // 1. curated, in the merchant's order
        (self.relatedProductIds || []).forEach((id) =>
          push(list.find((x) => String(x.id) === String(id)))
        );
        // 2. any shared category
        if (out.length < limit) {
          const homes = new Set(
            (self.categoryIds.length ? self.categoryIds : [self.categoryId])
              .filter((id) => id != null && id !== "")
              .map(String)
          );
          list
            .filter((p) =>
              (p.categoryIds?.length ? p.categoryIds : [p.categoryId]).some((id) =>
                homes.has(String(id))
              )
            )
            .forEach(push);
        }
        // 3. shared tags / same brand
        if (out.length < limit) {
          const tags = new Set((self.tags || []).map((t) => String(t).toLowerCase()));
          list
            .filter(
              (p) =>
                p.brand === self.brand ||
                (p.tags || []).some((t) => tags.has(String(t).toLowerCase()))
            )
            .forEach(push);
        }
        return knownPriceFirst(out).slice(0, limit);
      } catch (error) {
        console.error("Get related products error:", error);
        return [];
      }
    },

    // CURATED "frequently bought together" bundle. Driven ONLY by the merchant's
    // explicit `frequentlyBoughtTogetherIds` (a deliberate merchandising choice
    // stored in data) — so it can never imply a fabricated co-purchase statistic.
    // Returns [] when unset, and the AOV bundle module then renders nothing.
    getFrequentlyBoughtTogether: async (product, limit = 3) => {
      const ids = product?.frequentlyBoughtTogetherIds;
      if (!Array.isArray(ids) || ids.length === 0) return [];
      try {
        const all = await apiService.products.getAll();
        const list = Array.isArray(all) ? all : [];
        const out = [];
        ids.forEach((id) => {
          const p = list.find((x) => String(x.id) === String(id));
          if (p && p.isActive !== false && String(p.id) !== String(product.id)) out.push(p);
        });
        return out.slice(0, limit);
      } catch (error) {
        console.error("Get frequently-bought-together error:", error);
        return [];
      }
    },
  },

  // ===========================================================================
  // Categories
  // ===========================================================================
  categories: {
    // Storefront category list (Header, Shop-by-Category, Products filter,
    // search…). Hides inactive categories and honours the admin-defined
    // sortOrder so what the Categories manager sets is what shoppers see.
    // Admin screens use admin.getCategories(), which returns everything.
    getAll: async () => {
      try {
        const response = await api.get("/categories");
        const data = extractData(response);
        if (!Array.isArray(data)) return data;
        return data
          .filter((c) => c.isActive !== false)
          .sort((a, b) => (a.sortOrder ?? 0) - (b.sortOrder ?? 0));
      } catch (error) { console.error("Get categories error:", error); throw error; }
    },

    getById: async (id) => {
      try {
        const response = await api.get(`/categories/${id}`);
        return extractData(response);
      } catch (error) { console.error("Get category error:", error); throw error; }
    },

    getBySlug: async (slug) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/categories", { params: { slug } });
          return Array.isArray(response.data) ? response.data[0] : response.data;
        }
        const response = await api.get(`/categories/slug/${slug}`);
        return extractData(response);
      } catch (error) { console.error("Get category by slug error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Concerns (Storefront)
  // ===========================================================================
  // "Shop by concern" — hydration, brightening, exfoliation … A product names
  // its concerns by SLUG (`product.concerns[]`), so this collection exists to
  // give those slugs a display name and an order; it is never a join key.
  concerns: {
    getAll: async () => {
      try {
        const response = await api.get("/concerns");
        const data = IS_MOCK_API ? response.data : extractData(response);
        if (!Array.isArray(data)) return [];
        // Sorted in both modes: the row order of a "shop by concern" rail is
        // editorial, and must not depend on which backend answered.
        return [...data].sort((a, b) => (a?.order ?? 0) - (b?.order ?? 0));
      } catch (error) { console.error("Get concerns error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Rituals (Storefront)
  // ===========================================================================
  // A ritual is an ordered routine over real catalogue products — morning glow,
  // evening renewal, the black-rice body ritual. Each step names a `productId`
  // (and sometimes an `alternativeProductId`, where the bar and the wash do the
  // same job), which resolveSteps() attaches to the step for rendering.
  //
  // Only live rituals come back, in the admin's order, in BOTH modes.
  rituals: {
    getAll: async () => {
      try {
        const response = await api.get("/rituals");
        const data = IS_MOCK_API ? response.data : extractData(response);
        if (!Array.isArray(data)) return [];
        return data.filter((r) => r?.isActive !== false).sort(bySortOrder);
      } catch (error) { console.error("Get rituals error:", error); throw error; }
    },

    getBySlug: async (slug) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/rituals", { params: { slug } });
          const row = Array.isArray(response.data) ? response.data[0] : response.data;
          return row || null;
        }
        const response = await api.get(`/rituals/slug/${slug}`);
        return extractData(response) || null;
      } catch (error) { console.error("Get ritual by slug error:", error); throw error; }
    },

    // Pure — no fetching, no mode branch. Also exported as resolveRitualSteps.
    resolveSteps: resolveRitualSteps,
  },

  // ===========================================================================
  // Site content (Storefront)
  // ===========================================================================
  // The editorial copy behind /about, /why-lamikaa, /contact, the policies and
  // the home page's narrative blocks: one singleton keyed by section, written
  // in the markdown-lite grammar src/utils/contentBlocks.js parses.
  //
  // Never throws. A page whose copy cannot be fetched renders its own empty
  // state; it must not take the route down with it.
  siteContent: {
    /**
     * @param {string} [key]  a section key ("about", "policies", …). Omitted,
     *                        the whole record comes back.
     * @returns {Promise<object|null>} `{}` for the whole record, `null` for a
     *                        section that does not exist — never a rejection.
     */
    get: async (key) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/siteContent");
          const data =
            response.data && typeof response.data === "object" ? response.data : {};
          return key ? data[key] ?? null : data;
        }
        const response = await api.get(key ? `/content/${key}` : "/content");
        const data = extractData(response);
        return data ?? (key ? null : {});
      } catch (error) {
        console.error("Get site content error:", error);
        return key ? null : {};
      }
    },
  },

  // ===========================================================================
  // Announcements (Storefront)
  // ===========================================================================
  // The rotating line in the announcement bar. This collection replaced the
  // slide store the hero used to read: the hero is product-driven now, so the
  // only thing left for a merchant to schedule above the masthead is a sentence.
  //
  // Only rows that are switched on AND inside their optional start/end window
  // come back, in the admin's order — filtered in BOTH modes so a live backend
  // and json-server cannot disagree about what is showing. Never throws: the
  // bar hides rather than breaking the header.
  announcements: {
    getAll: async () => {
      try {
        const response = await api.get("/announcements");
        const data = IS_MOCK_API ? response.data : extractData(response);
        if (!Array.isArray(data)) return [];
        const now = Date.now();
        return data.filter((row) => isLiveAnnouncement(row, now)).sort(bySortOrder);
      } catch (error) {
        console.error("Get announcements error:", error);
        return [];
      }
    },
  },

  // ===========================================================================
  // Hero Section (Storefront)
  // ===========================================================================
  // Public read of the admin-managed config that drives the home hero: the
  // master toggle, autoplay + default timer, transition and the visible chrome.
  // The SLIDES are the products themselves — products.getHeroProducts(), one
  // slide per product carrying `heroHeadline`/`heroSubtext`, ordered by
  // `heroOrder` — so this record holds behaviour only (`source: "products"`).
  //
  // Never throws: a missing/unreachable record returns {} and the caller
  // normalizes it to the designed defaults, so the hero degrades to exactly
  // what it looked like before this record existed.
  hero: {
    getConfig: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/heroConfig");
          return response.data || {};
        }
        const response = await api.get("/hero/config");
        return extractData(response);
      } catch (error) {
        console.error("Get hero config error:", error);
        return {};
      }
    },
  },

  // ===========================================================================
  // Cart
  // ===========================================================================
  cart: {
    getCart: async (userId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/cart", { params: { userId } });
          return response.data;
        }
        const response = await api.get("/cart");
        return extractData(response);
      } catch (error) { console.error("Get cart error:", error); throw error; }
    },

    addToCart: async (item) => {
      try {
        const response = await api.post("/cart", item);
        return extractData(response);
      } catch (error) { console.error("Add to cart error:", error); throw error; }
    },

    updateCartItem: async (id, updates) => {
      try {
        const response = await api.patch(`/cart/${id}`, updates);
        return extractData(response);
      } catch (error) { console.error("Update cart error:", error); throw error; }
    },

    removeFromCart: async (id) => {
      try {
        const response = await api.delete(`/cart/${id}`);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Remove from cart error:", error); throw error; }
    },

    clearCart: async () => {
      try {
        if (IS_MOCK_API) {
          const stored = authStorage.get("user");
          if (stored) {
            const user = JSON.parse(stored);
            const cartResponse = await api.get("/cart", { params: { userId: user.id } });
            await Promise.all(cartResponse.data.map((item) => api.delete(`/cart/${item.id}`)));
          }
          return true;
        }
        const response = await api.delete("/cart");
        return extractData(response);
      } catch (error) { console.error("Clear cart error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Orders
  // ===========================================================================
  orders: {
    create: async (orderData) => {
      try {
        // Seed the audit timeline with the placement event (Laravel does the
        // same server-side), so Admin's order timeline starts at the source.
        const payload = IS_MOCK_API
          ? {
              ...orderData,
              statusHistory: [
                { at: new Date().toISOString(), by: "Customer", action: "Order placed" },
              ],
            }
          : orderData;
        const response = await api.post("/orders", payload);
        // Mock-only side effects the Laravel backend performs server-side on
        // the same call (see createPaymentForOrder / redeemCouponByCode):
        // record the payment transaction, and advance the coupon's usedCount
        // so Admin → Payments / Coupons reflect the order immediately.
        // Best-effort — never block a saved order.
        if (IS_MOCK_API) {
          const saved = extractData(response);
          await createPaymentForOrder(saved);
          if (orderData?.couponCode) await redeemCouponByCode(orderData.couponCode);
          // Debit the wallet for any store credit applied at checkout (guarded
          // against overspend in writeWalletTransaction) and write the ledger entry.
          if (Number(saved.storeCreditUsed) > 0) {
            await debitWallet(saved.userId, {
              amount: Number(saved.storeCreditUsed),
              reason: `Applied to order ${saved.orderNumber || saved.id}`,
              orderId: saved.id, orderNumber: saved.orderNumber,
            });
          }
          return saved;
        }
        return extractData(response);
      } catch (error) { console.error("Create order error:", error); throw error; }
    },

    getByUserId: async (userId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/orders", { params: { userId } });
          return response.data;
        }
        const response = await api.get("/orders");
        return extractData(response);
      } catch (error) { console.error("Get orders error:", error); throw error; }
    },

    getById: async (id) => {
      try {
        const response = await api.get(`/orders/${id}`);
        return extractData(response);
      } catch (error) { console.error("Get order error:", error); throw error; }
    },

    getByOrderNumber: async (orderNumber) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/orders", { params: { orderNumber } });
          return Array.isArray(response.data) ? response.data[0] : response.data;
        }
        const response = await api.get(`/orders/number/${orderNumber}`);
        return extractData(response);
      } catch (error) { console.error("Get order by number error:", error); throw error; }
    },

    // Customer-initiated cancellation. Allowed only before the parcel ships
    // (the storefront only shows the button while the order is "processing");
    // a shipped order must be recalled by the admin, a delivered one returned.
    // Runs the SAME performCancel cascade the admin uses, with options derived
    // from the order so every module stays in sync without admin intervention:
    //   • prepaid & paid  → a full refund is initiated to the original method
    //     (payment → refund_pending, ledger record opens) for the admin to
    //     settle once the money lands;
    //   • COD & not collected → the pending payment is voided (no money moved);
    //   • a coupon is restored and the (unshipped) stock is returned to inventory.
    // The optional `reason` defaults to a customer-cancellation note.
    cancel: async (id, reason = "Cancelled by customer") => {
      try {
        if (IS_MOCK_API) {
          const current = (await api.get(`/orders/${id}`)).data;
          // Only the externally captured amount needs a gateway/bank refund; the
          // store-credit portion (if any) is returned to the wallet inside
          // performCancel. A fully store-credit order has nothing external to do.
          const externalPayable = current.amountPayable != null
            ? Number(current.amountPayable)
            : (Number(current.total) || 0);
          const isOnline = current.paymentMethod && !["cod", "store_credit"].includes(current.paymentMethod);
          const captured = ["paid", "partially_refunded"].includes(current.paymentStatus);
          const opts = { reason, restock: true };
          if (externalPayable > 0) {
            if (captured) {
              opts.refund = { method: isOnline ? "original_payment" : "bank_transfer" };
            } else {
              opts.voidPayment = true; // online never captured / COD not collected
            }
          }
          return await performCancel(id, opts, "Customer");
        }
        const response = await api.post(`/orders/${id}/cancel`, { reason });
        return extractData(response);
      } catch (error) { console.error("Cancel order error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Store-credit Wallet (Storefront)
  // ===========================================================================
  wallet: {
    // Available balance — summed from the ledger (the source of truth), so it
    // can never drift from the recorded credits/debits.
    getBalance: async (userId) => {
      try {
        if (IS_MOCK_API) return await computeWalletBalance(userId);
        const response = await api.get("/wallet/balance");
        const data = extractData(response);
        return Number(data?.balance ?? data) || 0;
      } catch (error) { console.error("Get wallet balance error:", error); return 0; }
    },

    // Full transaction history (newest first) for the My Account wallet view.
    getTransactions: async (userId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/walletTransactions", {
            params: { userId, _sort: "createdAt", _order: "desc" },
          });
          return Array.isArray(response.data) ? response.data : [];
        }
        const response = await api.get("/wallet/transactions");
        return extractData(response);
      } catch (error) { console.error("Get wallet transactions error:", error); return []; }
    },
  },

  // ===========================================================================
  // Reviews (Storefront — purchase-gated)
  // ===========================================================================
  reviews: {
    /**
     * Approved reviews across the WHOLE catalogue — the one read behind the
     * "What our customers say" band (components/storefront/Testimonials).
     *
     * THIS IS WHY A TESTIMONIAL IS NEVER WRITTEN TWICE. The band is not a
     * second collection of quotes to keep in step with the product pages: it
     * is the same `reviews` rows the PDP renders, read without a productId.
     * A review written once — by a customer from My Orders, or by the owner in
     * Admin → Reviews — is therefore already both a product review and a
     * candidate testimonial, and `utils/testimonials` decides which of them the
     * band shows (curated `featured` rows first).
     *
     * Sample rows are gated here exactly as they are in products.getReviews:
     * nothing fabricated reaches a shopper (BRAND.md §3.9 rule 6).
     *
     * THE POOL IS BOUNDED, not paged. `limit` is the number of rows fetched,
     * newest first — many more than any band shows, so the curation below has
     * something to choose from without this becoming a read of every review
     * the store has ever taken.
     *
     * @param {{limit?: number, includeSample?: boolean}} [options]
     */
    getPublished: async ({
      limit = 60,
      includeSample = brand.flags.showSampleReviews,
    } = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/reviews", {
            params: {
              status: "approved",
              _sort: "createdAt",
              _order: "desc",
              _limit: limit,
            },
          });
          const rows = Array.isArray(response.data) ? response.data : [];
          return includeSample ? rows : rows.filter((row) => row?.isSample !== true);
        }
        const response = await api.get("/reviews/testimonials", {
          params: { limit, includeSample: includeSample ? 1 : 0 },
        });
        const rows = extractData(response);
        return Array.isArray(rows) ? rows : [];
      } catch (error) {
        // The band is furniture on every page: a failed read takes it off the
        // page rather than putting an error panel under twenty-odd routes.
        console.error("Get published reviews error:", error);
        return [];
      }
    },

    // Every review authored by a customer (any status) — drives the
    // order-history "your review" state (Pending / Approved / Rejected) and the
    // edit flow. Storefront product pages read only APPROVED ones via
    // products.getReviews.
    getMine: async (userId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/reviews", { params: { userId } });
          return Array.isArray(response.data) ? response.data : [];
        }
        const response = await api.get("/reviews/mine");
        return extractData(response);
      } catch (error) { console.error("Get my reviews error:", error); return []; }
    },

    // Create or update a purchase-gated review. One review per (user, product):
    // a repeat submission for the same product updates the existing row. Every
    // create/edit (re)enters the `pending` state for admin moderation, so an
    // edited approved review drops off the storefront until re-approved.
    //
    // PICTURES TRAVEL WITH THE WORDS. `photos[]` is what the customer shot of
    // the product (the UGC strip under their review) and `avatar` is the
    // customer's own photograph — the face the "What our customers say" band
    // puts beside their name. Both are sent on EVERY submission, including an
    // edit, because the form always posts the state the customer is looking at:
    // removing a photo in the dialog has to remove it from the row.
    submit: async ({ productId, userId, userName, rating, title = "", body = "", orderId = null, orderNumber = null, isVerifiedPurchase = true, photos = [], avatar = null }) => {
      try {
        const images = Array.isArray(photos) ? photos.filter(Boolean) : [];
        if (IS_MOCK_API) {
          const now = new Date().toISOString();
          const existingRes = await api.get("/reviews", { params: { userId, productId } });
          const existing = Array.isArray(existingRes.data) ? existingRes.data[0] : null;
          const base = {
            productId: Number(productId), userId, userName,
            rating: Number(rating), title, body,
            status: "pending", isVerifiedPurchase,
            photos: images, avatar: avatar || null,
            orderId, orderNumber, updatedAt: now,
          };
          if (existing) {
            const response = await api.patch(`/reviews/${existing.id}`, base);
            // An edit drops the row back to `pending`, so the product loses the
            // rating it was carrying until a moderator approves it again.
            await syncProductRating(response.data?.productId);
            return response.data;
          }
          const response = await api.post("/reviews", { ...base, helpfulCount: 0, createdAt: now });
          await syncProductRating(response.data?.productId);
          return response.data;
        }
        const response = await api.post(`/products/${productId}/reviews`, {
          rating, title, body, orderId, photos: images, avatar: avatar || null,
        });
        return extractData(response);
      } catch (error) { console.error("Submit review error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Returns
  // ===========================================================================
  returns: {
    // The shopper raises the return themselves, from My Orders. In mock mode
    // the row is built by buildReturnRow so it is byte-for-byte the record the
    // admin's own "New Return" writes — same RET- number, same `requested`
    // status, same timeline — which is what makes it appear in Admin → Returns,
    // count under the status chips, and carry an Approve/Reject action.
    // The timeline's first entry is attributed to the customer, not the admin.
    create: async (returnData) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.post(
            "/returns",
            buildReturnRow(returnData, { by: "Customer", action: "Return requested" })
          );
          return response.data;
        }
        const response = await api.post("/returns", returnData);
        return extractData(response);
      } catch (error) { console.error("Create return error:", error); throw error; }
    },

    // This customer's returns, newest first. A missing id returns nothing
    // rather than everything: json-server would answer an absent `userId`
    // filter with the WHOLE table, i.e. other people's returns.
    getByUserId: async (userId) => {
      try {
        if (IS_MOCK_API) {
          if (userId == null || userId === "") return [];
          const response = await api.get("/returns", { params: { userId } });
          const rows = Array.isArray(response.data) ? response.data : [];
          return rows.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
        }
        const response = await api.get("/returns");
        return extractData(response);
      } catch (error) { console.error("Get returns error:", error); throw error; }
    },

    getById: async (id) => {
      try {
        const response = await api.get(`/returns/${id}`);
        return extractData(response);
      } catch (error) { console.error("Get return error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Coupons
  // ===========================================================================
  coupons: {
    // Public list of active coupons for storefront display (e.g. the Special
    // Offers page). Sourced from the same `coupons` store the Admin manages and
    // the checkout validates against, so every advertised code redeems. Callers
    // should still drop expired / exhausted ones (mirroring validate()).
    getActive: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/coupons", { params: { isActive: true, ...params } });
          return Array.isArray(response.data) ? response.data : [];
        }
        const response = await api.get("/coupons", { params });
        return extractData(response);
      } catch (error) {
        console.error("Get active coupons error:", error);
        return [];
      }
    },

    validate: async (code, orderAmount) => {
      const reject = (message) => {
        const err = new Error(message);
        err.code = "COUPON_INVALID";
        return err;
      };
      // The shopper is read here rather than passed in, so every call site — the
      // cart drawer and checkout alike — is covered by the per-user rule without
      // having to remember to thread the id through.
      const currentUserId = (() => {
        try {
          return JSON.parse(authStorage.get("user") || "null")?.id ?? null;
        } catch {
          return null;
        }
      })();
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/coupons", { params: { code, isActive: true } });
          const coupon = Array.isArray(response.data) ? response.data[0] : response.data;
          if (!coupon) throw reject("Invalid coupon code");
          if (coupon.expiresAt && new Date(coupon.expiresAt) < new Date()) throw reject("Coupon has expired");
          if (coupon.usageLimit && coupon.usedCount >= coupon.usageLimit) throw reject("Coupon usage limit reached");
          // Admin → Coupons → "Per User Limit" was stored and then never read, so
          // a one-per-customer code could be redeemed on every order. A guest has
          // no order history to count against, so the rule applies once signed in
          // — which is also when the redemption gets attributed to them.
          if (coupon.perUserLimit && currentUserId != null) {
            const used = await countUserRedemptions(coupon.code, currentUserId);
            if (used >= coupon.perUserLimit) {
              throw reject(
                coupon.perUserLimit === 1
                  ? "You have already used this coupon"
                  : `You have already used this coupon ${coupon.perUserLimit} times`
              );
            }
          }
          if (orderAmount < coupon.minOrderAmount) throw reject(`Minimum order amount is ${money(coupon.minOrderAmount)}`);
          return coupon;
        }
        const response = await api.post("/coupons/validate", { code, orderAmount, userId: currentUserId });
        return extractData(response);
      } catch (error) {
        // Rejected coupons (unknown/expired/below minimum — or a 4xx from the
        // Laravel validator) are expected outcomes, not faults: keep the
        // console clean and let the caller show the message.
        const isRejection =
          error.code === "COUPON_INVALID" ||
          [400, 404, 422].includes(error.response?.status);
        if (!isRejection) console.error("Validate coupon error:", error);
        throw error;
      }
    },
  },

  // ===========================================================================
  // Wishlist
  // ===========================================================================
  wishlist: {
    get: async (userId) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/wishlist", { params: { userId } });
          return response.data;
        }
        const response = await api.get("/wishlist");
        return extractData(response);
      } catch (error) { console.error("Get wishlist error:", error); throw error; }
    },

    add: async (item) => {
      try {
        const response = await api.post("/wishlist", item);
        return extractData(response);
      } catch (error) { console.error("Add to wishlist error:", error); throw error; }
    },

    remove: async (id) => {
      try {
        const response = await api.delete(`/wishlist/${id}`);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Remove from wishlist error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Shipping Methods (Storefront)
  // ===========================================================================
  shipping: {
    getMethods: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/shipping_methods", { params: { isActive: true } });
          return response.data;
        }
        const response = await api.get("/shipping/methods");
        return extractData(response);
      } catch (error) { console.error("Get shipping methods error:", error); throw error; }
    },
  },

  // ===========================================================================
  // Settings (Storefront)
  // ===========================================================================
  settings: {
    // Public store settings (tax rate, COD limits, store info) used by the
    // storefront — distinct from admin.getSettings, which needs an admin token.
    get: async () => {
      try {
        const response = await api.get("/settings");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Get settings error:", error); throw error; }
    },
  },

  // ===========================================================================
  // FAQs (Storefront)
  // ===========================================================================
  // Public read of the admin-managed answer set. One collection feeds the PDP's
  // FAQs tab, the Help Centre and the shared FAQ block; each row says which of
  // them it belongs on, and which products (if any) it is written for.
  //
  // Never throws: an unreachable API returns [] and the caller falls back to the
  // built-in FAQ_ITEMS, so a shopper still reads yesterday's answers.
  faqs: {
    getAll: async () => {
      try {
        const response = await api.get("/faqs");
        return IS_MOCK_API ? response.data || [] : extractData(response);
      } catch (error) {
        console.error("Get FAQs error:", error);
        return [];
      }
    },
  },

  // ===========================================================================
  // Deals / Special Offers (Storefront)
  // ===========================================================================
  // Public read of the admin-managed config that drives the Special Offers page
  // (master toggle, hero copy, countdown window, featured coupon/product ids).
  // The storefront nav also reads `enabled` from here to show/hide the "Today's
  // Deals" entry. Falls back to a sensible default if the record is missing so
  // the page/nav degrade gracefully rather than breaking.
  deals: {
    getConfig: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/dealsConfig");
          return response.data || {};
        }
        const response = await api.get("/deals/config");
        return extractData(response);
      } catch (error) {
        console.error("Get deals config error:", error);
        // Default to "enabled" so a missing config never hides deals silently.
        return { enabled: true };
      }
    },
  },

  // ===========================================================================
  // Leads / Support
  // ===========================================================================
  leads: {
    createContact: async (leadData) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.post("/leads", {
            type: "contact",
            ...leadData,
            status: "new",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            notes: "",
          });
          return response.data;
        }
        const response = await api.post("/leads/contact", leadData);
        return extractData(response);
      } catch (error) { console.error("Create contact lead error:", error); throw error; }
    },

    // Keep backward-compatible alias
    createContactLead: async (leadData) => apiService.leads.createContact(leadData),

    createNewsletter: async (email) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.post("/leads", {
            type: "newsletter",
            // Keep the record shape aligned with contact leads / seed data so
            // the Admin table and detail view render consistently.
            name: null,
            email,
            phone: null,
            orderNumber: null,
            category: null,
            subject: null,
            message: null,
            status: "subscribed",
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            notes: "",
          });
          return response.data;
        }
        const response = await api.post("/leads/newsletter", { email });
        return extractData(response);
      } catch (error) { console.error("Newsletter subscribe error:", error); throw error; }
    },

    // Keep backward-compatible alias
    createNewsletterLead: async (email) => apiService.leads.createNewsletter(email),
  },

  // ===========================================================================
  // Admin
  // ===========================================================================
  admin: {

    // --- Auth ---
    login: async (credentials) => {
      try {
        if (IS_MOCK_API) {
          // Folded email, exact password — the same rule auth.login follows, so
          // "Admin@store.com" signs in to the "admin@store.com" account instead
          // of being told the password is wrong.
          const target = normalizeEmail(credentials.email);
          const response = await api.get("/admins");
          const rows = Array.isArray(response.data) ? response.data : [];
          const admin =
            rows.find(
              (row) =>
                normalizeEmail(row?.email) === target &&
                row?.password === credentials.password
            ) || null;
          if (!admin) return null;
          // A revoked admin account must not sign in either (mirrors auth.login).
          if (admin.isActive === false) throw accountDisabledError();
          // Never let the db.json password reach component state / sessionStorage
          // (mirrors auth.login). AdminContext persists exactly what we return.
          // The live API stamps the sign-in time; do the same so Settings >
          // Admin Users can show "Last sign-in" on localhost. Best effort — a
          // failed stamp must never fail a correct sign-in.
          const lastLoginAt = new Date().toISOString();
          try {
            await api.patch(`/admins/${admin.id}`, { lastLoginAt });
          } catch {
            /* the sign-in itself succeeded */
          }
          return toSafeAdminUser({ ...admin, lastLoginAt });
        }
        const response = await api.post("/admin/auth/login", credentials);
        const data = extractData(response);
        if (data?.token) sessionStorage.setItem("adminToken", data.token);
        return data?.admin || null;
      } catch (error) {
        // A revoked account is an expected rejection, not a fault (see auth.login).
        if (error.code !== "ACCOUNT_DISABLED") console.error("Admin login error:", error);
        throw error;
      }
    },

    logout: async () => {
      try {
        if (!IS_MOCK_API) await api.post("/admin/auth/logout");
      } finally {
        sessionStorage.removeItem("admin");
        sessionStorage.removeItem("adminToken");
      }
    },

    // --- Dashboard ---
    /**
     * The dashboard's counts.
     *
     * EXTENDED BY PROMPT 34 with four content counts, so the dashboard reaches
     * parity with the collections the admin can now edit: how many products are
     * in the home hero, how many rituals are published, how many announcements
     * are on the bar RIGHT NOW (active AND inside their schedule window — the
     * same gate `announcements.getAll()` applies), and how many products still
     * ship without a price.
     *
     * Mock mode derives all four from the collections; the live branch reads
     * them off the documented `/admin/dashboard/stats` response
     * (`REPO_MAP.md` §3.4 #21). A live backend that has not added them yet
     * leaves the four tiles at 0 rather than breaking the screen, because the
     * dashboard reads each key with `?? 0`.
     */
    getDashboardStats: async () => {
      try {
        if (IS_MOCK_API) {
          const [products, orders, users, returns, coupons, rituals, announcements] =
            await Promise.all([
              api.get("/products"),
              api.get("/orders"),
              api.get("/users"),
              api.get("/returns").catch(() => ({ data: [] })),
              api.get("/coupons").catch(() => ({ data: [] })),
              api.get("/rituals").catch(() => ({ data: [] })),
              api.get("/announcements").catch(() => ({ data: [] })),
            ]);
          const totalRevenue = orders.data.reduce((sum, o) => sum + (o.total || 0), 0);
          const pendingOrders = orders.data.filter((o) => o.fulfillmentStatus === "unfulfilled" || o.paymentStatus === "pending").length;
          // "Pending" = open returns still awaiting admin action: not yet closed
          // (rejected/refunded) and the refund has not already been processed.
          const pendingReturns = returns.data.filter(
            (r) => !["rejected", "refunded"].includes(r.status) && !["processed", "completed"].includes(r.refundStatus || "")
          ).length;
          const lowStockProducts = products.data.filter((p) => p.stock <= (p.lowStockThreshold || 10)).length;
          const rows = Array.isArray(products.data) ? products.data : [];
          const ritualRows = Array.isArray(rituals.data) ? rituals.data : [];
          const announcementRows = Array.isArray(announcements.data) ? announcements.data : [];
          return {
            totalProducts: products.data.length,
            totalOrders: orders.data.length,
            totalRevenue,
            totalUsers: users.data.length,
            pendingOrders,
            pendingReturns,
            lowStockProducts,
            activeCoupons: coupons.data.filter((c) => c.isActive).length,
            // --- Prompt 34: the content counts ---
            heroProducts: rows.filter((p) => p.heroOrder != null).length,
            activeRituals: ritualRows.filter((r) => r.isActive !== false).length,
            // Exactly the bar's own gate, so the figure agrees with what a
            // shopper is reading at this moment rather than with what is merely
            // switched on: active, inside its window AND printable — a row whose
            // text is still an unresolved `{{TOKEN}}` is dropped by
            // AnnouncementBar, so counting it here would overstate the bar.
            liveAnnouncements: announcementRows.filter(
              (row) =>
                isLiveAnnouncement(row) &&
                typeof row.text === "string" &&
                row.text.trim() !== "" &&
                !isPlaceholder(row.text)
            ).length,
            // `priceTBA` is normalised from a missing price on read, but this
            // branch reads the RAW rows (no normalizeProducts) — so the same
            // rule is applied here rather than trusting a stored flag.
            priceOnLaunchProducts: rows.filter((p) => !isPriceKnown(p)).length,
          };
        }
        const response = await api.get("/admin/dashboard/stats");
        return extractData(response);
      } catch (error) { console.error("Dashboard stats error:", error); throw error; }
    },

    // --- Products ---
    // Admin reads return DRAFTS TOO (no visibility gate) but are normalised the
    // same way the storefront's are, so the product form, the media manager and
    // the table all open on `media[]`/`images[]`/`categoryIds[]` whatever shape
    // the record was saved in.
    getProducts: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products", { params });
          return normalizeProducts(response.data);
        }
        const response = await api.get("/admin/products", { params });
        return normalizeProducts(extractData(response));
      } catch (error) { console.error("Admin get products error:", error); throw error; }
    },

    getProduct: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/products/${id}`);
          return normalizeProduct(response.data);
        }
        const response = await api.get(`/admin/products/${id}`);
        return normalizeProduct(extractData(response));
      } catch (error) { console.error("Admin get product error:", error); throw error; }
    },

    // WRITE SIDE. syncProductMedia() rebuilds `images[]`/`image` from the
    // `media[]` the form hands back BEFORE the request, in both modes — so a
    // gallery edit reaches json-server already consistent, and the Laravel
    // branch (which derives the same mirrors server-side) is simply told twice.
    // Cart lines, wishlist snapshots and order items keep reading `images[0]`.
    createProduct: async (productData) => {
      try {
        const payload = syncProductMedia(productData);
        if (IS_MOCK_API) {
          const response = await api.post("/products", {
            ...payload,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
          return response.data;
        }
        const response = await api.post("/admin/products", payload);
        return extractData(response);
      } catch (error) { console.error("Admin create product error:", error); throw error; }
    },

    updateProduct: async (id, productData) => {
      try {
        const payload = syncProductMedia(productData);
        if (IS_MOCK_API) {
          const response = await api.put(`/products/${id}`, {
            ...payload,
            updatedAt: new Date().toISOString(),
          });
          return response.data;
        }
        const response = await api.put(`/admin/products/${id}`, payload);
        return extractData(response);
      } catch (error) { console.error("Admin update product error:", error); throw error; }
    },

    deleteProduct: async (id) => {
      try {
        if (IS_MOCK_API) {
          // Tolerate json-server's delete-then-crash desync (see deleteWithVerify).
          return await deleteWithVerify(`/products/${id}`);
        }
        const response = await api.delete(`/admin/products/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin delete product error:", error); throw error; }
    },

    // --- Categories ---
    getCategories: async () => {
      try {
        // Admin needs every category (inactive included) — /admin/categories
        // on Laravel; the public /categories may serve only active ones.
        const response = await api.get(IS_MOCK_API ? "/categories" : "/admin/categories");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin get categories error:", error); throw error; }
    },

    // `data` is passed through untouched, which is what lets the new LAMIKAA
    // fields (`displayName`, `heroImage`, `kind`) reach both backends without
    // this layer knowing about them.
    createCategory: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/categories" : "/admin/categories", {
          ...data,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create category error:", error); throw error; }
    },

    updateCategory: async (id, data) => {
      try {
        const response = await api.put(IS_MOCK_API ? `/categories/${id}` : `/admin/categories/${id}`, {
          ...data,
          updatedAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin update category error:", error); throw error; }
    },

    deleteCategory: async (id) => {
      try {
        if (IS_MOCK_API) {
          // Enforce referential integrity the way the Laravel endpoint would:
          // refuse the delete while subcategories or products still reference
          // this category, so nothing is left orphaned. (The mock server
          // intentionally does NOT cascade-delete dependents — that would
          // silently destroy real catalogue data.)
          //
          // UPDATED BY PROMPT 34 — MEMBERSHIP IS `categoryIds[]` TOO. A product
          // belongs to a category through its primary `categoryId` OR through
          // membership of `categoryIds[]` (Prompt 06's multi-category field, and
          // the same rule `products.getByCategorySlug` reads). Filtering on
          // `categoryId` alone let a category be deleted out from under every
          // product that merely listed it, so the whole catalogue is fetched and
          // both fields are tested here.
          const [catsRes, prodsRes] = await Promise.all([
            api.get("/categories"),
            api.get("/products"),
          ]);
          const children = (Array.isArray(catsRes.data) ? catsRes.data : []).filter(
            (c) => String(c.parentId) === String(id)
          );
          const products = (Array.isArray(prodsRes.data) ? prodsRes.data : []).filter(
            (p) =>
              String(p?.categoryId) === String(id) ||
              (Array.isArray(p?.categoryIds) &&
                p.categoryIds.some((cid) => String(cid) === String(id)))
          );
          if (children.length || products.length) {
            const parts = [];
            if (children.length) parts.push(`${children.length} subcategor${children.length === 1 ? "y" : "ies"}`);
            if (products.length) parts.push(`${products.length} product${products.length === 1 ? "" : "s"}`);
            const err = new Error(
              `Cannot delete this category — ${parts.join(" and ")} still ${children.length + products.length === 1 ? "references" : "reference"} it. Reassign or remove ${children.length && products.length ? "them" : "it"} first.`
            );
            err.code = "CATEGORY_IN_USE";
            throw err;
          }
          // Tolerate json-server's delete-then-crash desync (see deleteWithVerify).
          return await deleteWithVerify(`/categories/${id}`);
        }
        const response = await api.delete(`/admin/categories/${id}`);
        return extractData(response);
      } catch (error) {
        // A blocked delete is an expected validation outcome, not a fault —
        // keep the console clean and let the UI surface the message.
        if (error.code !== "CATEGORY_IN_USE") console.error("Admin delete category error:", error);
        throw error;
      }
    },

    // --- Orders ---
    getOrders: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          // Orders persist only the shipping/billing address — not the account
          // email. Join the users store so Admin can search by customer email
          // and show who placed each order. The Laravel branch returns this via
          // an eager-loaded `user` relation, so callers read the same fields
          // (customerEmail / customerName) regardless of branch.
          const [ordersRes, usersRes] = await Promise.all([
            api.get("/orders", { params }),
            api.get("/users").catch(() => ({ data: [] })),
          ]);
          const usersById = {};
          (usersRes.data || []).forEach((u) => { usersById[u.id] = u; });
          return (ordersRes.data || []).map((o) => {
            const u = usersById[o.userId];
            const name = u ? `${u.firstName || ""} ${u.lastName || ""}`.trim() : "";
            return {
              ...o,
              customerEmail: o.customerEmail || u?.email || null,
              customerName: o.customerName || name || null,
            };
          });
        }
        const response = await api.get("/admin/orders", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get orders error:", error); throw error; }
    },

    getOrder: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/orders/${id}`);
          return response.data;
        }
        const response = await api.get(`/admin/orders/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin get order error:", error); throw error; }
    },

    // Optional `event` ({ action, note }) appends an audit-trail entry to the
    // order's statusHistory. Mock mode reads-and-appends client-side; the
    // Laravel branch sends the event with the PATCH and the server appends it
    // (actor derived from the bearer token). Existing two-argument callers are
    // unaffected.
    updateOrder: async (id, updates, event = null) => {
      try {
        if (IS_MOCK_API) {
          const payload = { ...updates, updatedAt: new Date().toISOString() };
          if (event) {
            const current = await api.get(`/orders/${id}`);
            payload.statusHistory = [
              ...(current.data.statusHistory || []),
              historyEvent(event.action, event.note),
            ];
          }
          const response = await api.patch(`/orders/${id}`, payload);
          // Keep the transaction in Admin → Payments in step with the order it
          // belongs to (see reflectOrderPaymentStatus). Best-effort, and after
          // the order write, so it can never fail the edit the admin asked for.
          if (updates.paymentStatus) {
            await reflectOrderPaymentStatus(id, updates.paymentStatus);
          }
          return response.data;
        }
        const response = await api.patch(`/admin/orders/${id}`, event ? { ...updates, event } : updates);
        return extractData(response);
      } catch (error) { console.error("Admin update order error:", error); throw error; }
    },

    // Keep backward-compatible alias
    updateOrderStatus: async (id, status, notes = "") => {
      return apiService.admin.updateOrder(id, { fulfillmentStatus: status, notes });
    },

    // Admin-side cancellation (customer cancellations use orders.cancel, which
    // runs the same performCancel cascade). The second argument may be a bare
    // reason string (back-compat) or an options object
    // { reason, restock, refund, voidPayment, recall }:
    //   • refund { amount?, method } — money was captured (online paid, or COD
    //     collected): a refund is INITIATED (order refundStatus → "processing",
    //     linked payment → "refund_pending", a pending ledger record opens) and
    //     settled later via completeOrderRefund, mirroring an async gateway.
    //   • voidPayment: true — nothing captured (COD not collected / online not
    //     captured): the linked payment is voided.
    //   • recall { trackingNumber?, trackingUrl?, carrier? } — the parcel had
    //     already shipped, so it's recalled to the warehouse with return-leg
    //     tracking recorded on the order.
    //   • restock: true — return the cancelled items to inventory.
    //   • A coupon on the order has its redemption restored.
    cancelOrder: async (id, options = {}) => {
      try {
        const opts = typeof options === "string" ? { reason: options } : (options || {});
        if (IS_MOCK_API) {
          return await performCancel(id, opts, null);
        }
        const response = await api.post(`/admin/orders/${id}/cancel`, opts);
        return extractData(response);
      } catch (error) { console.error("Admin cancel order error:", error); throw error; }
    },

    // --- Order refund lifecycle (real-world two-step settlement) ---
    // A refund is INITIATED, then SETTLED. Gateways (and bank/UPI transfers for
    // COD) don't return money instantly — it lands days later — so the order
    // first carries refundStatus "processing" with a pendingRefund stub, and the
    // money is only booked onto the payment record once the admin confirms it
    // actually reached the customer. Storefront still shows the order as normal
    // (paymentStatus untouched) until settlement, with a "refund in progress" note.

    // Step 1 — record the refund as in-flight. The money is NOT booked yet (the
    // payment's refundAmount is untouched, so it still counts as held), but the
    // linked payment flips to "refund_pending" and a pending ledger record opens
    // so Admin → Payments surfaces "Refund Pending" while it settles.
    initiateOrderRefund: async (id, { amount, method = "original_payment", reason = "", reference = null } = {}) => {
      try {
        if (IS_MOCK_API) {
          const current = (await api.get(`/orders/${id}`)).data;
          const amt = Number(amount) || 0;
          const stamp = new Date().toISOString();
          const response = await api.patch(`/orders/${id}`, {
            refundStatus: "processing",
            refundMethod: method,
            pendingRefund: { amount: amt, method, reason: reason || "Refund", reference, initiatedAt: stamp, by: currentAdminName() },
            statusHistory: [
              ...(current.statusHistory || []),
              historyEvent("Refund initiated", `${money(amt)} via ${method.replace(/_/g, " ")}${reference ? ` · ref ${reference}` : ""} — settlement pending`),
            ],
            updatedAt: stamp,
          });
          await markPaymentRefundPending(id, { amount: amt, method, reason: reason || "Refund" });
          await createRefundRecord({
            type: "order_refund",
            orderId: current.id, orderNumber: current.orderNumber,
            amount: amt, method, reason: reason || "Refund",
            reference, status: "pending",
          });
          return response.data;
        }
        const response = await api.post(`/admin/orders/${id}/refund/initiate`, { amount, method, reason, reference });
        return extractData(response);
      } catch (error) { console.error("Initiate order refund error:", error); throw error; }
    },

    // Step 2 — settle the in-flight refund: book it onto the linked payment
    // (refunds[] history + running total, flipping the payment to
    // partially_refunded/refunded) and stamp the order paymentStatus to match.
    // This is where the money is finally counted as returned.
    completeOrderRefund: async (id) => {
      try {
        if (IS_MOCK_API) {
          const current = (await api.get(`/orders/${id}`)).data;
          const pending = current.pendingRefund || {};
          const amt = Number(pending.amount) || 0;
          const stamp = new Date().toISOString();
          let newPaymentStatus = "refunded";
          let creditableAmt = amt; // amount to deposit if the method is store credit
          const payRes = await api.get("/payments", { params: { orderId: id } }).catch(() => ({ data: [] }));
          const payment = Array.isArray(payRes.data) ? payRes.data[0] : payRes.data;
          if (payment && payment.id != null) {
            const remaining = (Number(payment.amount) || 0) - (Number(payment.refundAmount) || 0);
            const settleAmt = Math.min(amt || remaining, remaining);
            creditableAmt = settleAmt; // never deposit more than the payment can settle
            if (settleAmt > 0) {
              const updated = await appendPaymentRefund(payment, settleAmt, pending.reason || "Refund completed");
              newPaymentStatus = updated.status === "refunded" ? "refunded" : "partially_refunded";
            }
          }
          const response = await api.patch(`/orders/${id}`, {
            refundStatus: "completed",
            paymentStatus: newPaymentStatus,
            refundedAmount: (Number(current.refundedAmount) || 0) + amt,
            refundCompletedAt: stamp,
            pendingRefund: null,
            statusHistory: [
              ...(current.statusHistory || []),
              historyEvent("Refund completed", `${money(amt)} via ${(pending.method || current.refundMethod || "original_payment").replace(/_/g, " ")} settled to customer`),
            ],
            updatedAt: stamp,
          });
          // Settle the in-flight ledger record for this order.
          await finalizeRefundRecord(id, "completed", { settledAmount: amt });
          // When the refund method is store credit, deposit the settled amount
          // (capped at what the payment could actually return) into the
          // customer's wallet so it's usable at checkout.
          if ((pending.method || current.refundMethod) === "store_credit" && creditableAmt > 0 && current.userId != null) {
            await creditWallet(current.userId, {
              amount: creditableAmt,
              reason: `Refund for order ${current.orderNumber || current.id}`,
              orderId: current.id, orderNumber: current.orderNumber,
            });
          }
          return response.data;
        }
        const response = await api.post(`/admin/orders/${id}/refund/complete`, {});
        return extractData(response);
      } catch (error) { console.error("Complete order refund error:", error); throw error; }
    },

    // A refund can bounce (closed card, wrong UPI). Flag it so the admin can
    // re-initiate; leaves the money un-booked and rolls the payment back out of
    // "refund pending" (to partially_refunded if earlier refunds settled, else
    // captured), and marks the ledger record failed.
    failOrderRefund: async (id, note = "") => {
      try {
        if (IS_MOCK_API) {
          const current = (await api.get(`/orders/${id}`)).data;
          const stamp = new Date().toISOString();
          const response = await api.patch(`/orders/${id}`, {
            refundStatus: "failed",
            statusHistory: [
              ...(current.statusHistory || []),
              historyEvent("Refund failed", note || "Settlement failed — re-initiate the refund"),
            ],
            updatedAt: stamp,
          });
          await revertPaymentRefundPending(id);
          await finalizeRefundRecord(id, "failed");
          return response.data;
        }
        const response = await api.post(`/admin/orders/${id}/refund/fail`, { note });
        return extractData(response);
      } catch (error) { console.error("Fail order refund error:", error); throw error; }
    },

    // --- Returns ---
    getReturns: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/returns", { params });
          return response.data;
        }
        const response = await api.get("/admin/returns", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get returns error:", error); throw error; }
    },

    getReturn: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/returns/${id}`);
          return response.data;
        }
        const response = await api.get(`/admin/returns/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin get return error:", error); throw error; }
    },

    // Admin-created return (the storefront's request arrives as a support
    // lead; this records the actionable return against the order). Generates
    // the RET- number and seeds the audit timeline.
    createReturn: async (data) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.post("/returns", buildReturnRow(data));
          return response.data;
        }
        const response = await api.post("/admin/returns", data);
        return extractData(response);
      } catch (error) { console.error("Admin create return error:", error); throw error; }
    },

    // Optional third argument: { event: { action, note }, restock: boolean }.
    // `event` appends to the return's audit timeline; `restock: true` puts the
    // returned items back into product (and variant) stock when the refund is
    // processed. Mock mode applies both client-side; the Laravel branch sends
    // them with the PATCH and the server applies them in the same transaction.
    updateReturn: async (id, updates, { event = null, restock = false } = {}) => {
      try {
        if (IS_MOCK_API) {
          const payload = { ...updates, updatedAt: new Date().toISOString() };
          if (event) {
            const current = await api.get(`/returns/${id}`);
            payload.statusHistory = [
              ...(current.data.statusHistory || []),
              historyEvent(event.action, event.note),
            ];
          }
          if (restock) payload.restocked = true;
          const response = await api.patch(`/returns/${id}`, payload);
          const ret = response.data;
          // A processed refund must show up on the linked order/payment too,
          // and restock the inventory when the admin opted in.
          if (ret && (ret.status === "refunded" || updates.refundStatus === "processed")) {
            await reflectReturnRefund(ret);
            if (restock) await restockItems(ret.items);
          }
          return ret;
        }
        const response = await api.patch(`/admin/returns/${id}`, { ...updates, event, restock });
        return extractData(response);
      } catch (error) { console.error("Admin update return error:", error); throw error; }
    },

    // Record the return-leg shipment the customer sends back (or a courier
    // pickup the admin schedules) — the manual tracking equivalent of the
    // outbound shipment. Moves an approved return to "pickup_scheduled". No
    // courier automation: the admin types the tracking number + URL.
    scheduleReturnPickup: async (id, { trackingNumber = "", trackingUrl = "", carrier = "", pickupScheduledAt = null } = {}) => {
      const note = [trackingNumber ? `Return tracking ${trackingNumber}` : "", pickupScheduledAt ? `pickup ${new Date(pickupScheduledAt).toLocaleDateString("en-IN")}` : ""].filter(Boolean).join(" · ");
      return apiService.admin.updateReturn(
        id,
        {
          status: "pickup_scheduled",
          returnTrackingNumber: trackingNumber || null,
          returnTrackingUrl: trackingUrl || null,
          returnCarrier: carrier || null,
          pickupScheduledAt: pickupScheduledAt || new Date().toISOString(),
        },
        { event: { action: "Return pickup scheduled", note } }
      );
    },

    // The returned parcel is on its way back to the warehouse.
    markReturnInTransit: async (id, trackingNumber = "") => {
      return apiService.admin.updateReturn(
        id,
        { status: "in_transit" },
        { event: { action: "Return in transit", note: trackingNumber ? `Tracking ${trackingNumber}` : "" } }
      );
    },

    // --- Payments ---
    getPayments: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/payments", { params });
          return response.data;
        }
        const response = await api.get("/admin/payments", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get payments error:", error); throw error; }
    },

    getPayment: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/payments/${id}`);
          return response.data;
        }
        const response = await api.get(`/admin/payments/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin get payment error:", error); throw error; }
    },

    // --- Refund ledger (first-class refund records, linked to order/return) ---
    // The queryable record of every refund — cancellations, order/recall
    // refunds, return refunds and direct payment refunds — surfaced under
    // Admin → Payments · Refunds and reconcilable against the payments.
    getRefunds: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/refunds", { params });
          return response.data;
        }
        const response = await api.get("/admin/refunds", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get refunds error:", error); return []; }
    },

    // Issue a (possibly partial) refund. Each call appends to the payment's
    // refunds[] history and advances the running refundAmount; the status
    // flips to partially_refunded until the captured amount is fully covered,
    // then refunded. The linked order's paymentStatus mirrors the outcome.
    // Rejects amounts beyond what remains capturable (REFUND_EXCEEDS).
    issueRefund: async (paymentId, amount, reason) => {
      try {
        if (IS_MOCK_API) {
          const payment = (await api.get(`/payments/${paymentId}`)).data;
          const remaining = (Number(payment.amount) || 0) - (Number(payment.refundAmount) || 0);
          if (Number(amount) > remaining) {
            const err = new Error(`Refund exceeds the remaining ${money(remaining)}`);
            err.code = "REFUND_EXCEEDS";
            throw err;
          }
          const updated = await appendPaymentRefund(payment, amount, reason);
          await reflectPaymentOnOrder(
            payment.orderId,
            updated.status === "refunded" ? "refunded" : "partially_refunded",
            `Refund issued (${money(amount)})`,
            reason
          );
          // Record it in the refund ledger (Admin → Payments · Refunds).
          await createRefundRecord({
            type: "payment_refund",
            orderId: payment.orderId ?? null, orderNumber: payment.orderNumber ?? null,
            paymentId: payment.id, amount: Number(amount), method: "original_payment",
            reason: reason || "Refund", status: "completed",
          });
          return updated;
        }
        const response = await api.post(`/admin/payments/${paymentId}/refund`, { amount, reason });
        return extractData(response);
      } catch (error) {
        // An over-amount attempt is an expected validation outcome.
        if (error.code !== "REFUND_EXCEEDS") console.error("Issue refund error:", error);
        throw error;
      }
    },

    // --- Shipping Methods ---
    getShippingMethods: async () => {
      try {
        // Admin needs every method (inactive included) — /admin/shipping-methods
        // on Laravel, consistent with create/update/delete below. The storefront
        // uses shipping.getMethods(), which serves only active ones.
        const response = await api.get(IS_MOCK_API ? "/shipping_methods" : "/admin/shipping-methods");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Get shipping methods error:", error); throw error; }
    },

    createShippingMethod: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/shipping_methods" : "/admin/shipping-methods", {
          ...data,
          createdAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Create shipping method error:", error); throw error; }
    },

    updateShippingMethod: async (id, data) => {
      try {
        const response = await api.put(IS_MOCK_API ? `/shipping_methods/${id}` : `/admin/shipping-methods/${id}`, data);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Update shipping method error:", error); throw error; }
    },

    deleteShippingMethod: async (id) => {
      try {
        const response = await api.delete(IS_MOCK_API ? `/shipping_methods/${id}` : `/admin/shipping-methods/${id}`);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Delete shipping method error:", error); throw error; }
    },

    // Shiprocket integration (proxied through Laravel backend)
    shiprocketCreateOrder: async (orderId) => {
      try {
        const response = await api.post(`/admin/shipping/shiprocket/order`, { orderId });
        return extractData(response);
      } catch (error) { console.error("Shiprocket create order error:", error); throw error; }
    },

    shiprocketTrack: async (trackingNumber) => {
      try {
        const response = await api.get(`/admin/shipping/shiprocket/track/${trackingNumber}`);
        return extractData(response);
      } catch (error) { console.error("Shiprocket track error:", error); throw error; }
    },

    // --- Coupons ---
    getCoupons: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/coupons", { params });
          return response.data;
        }
        const response = await api.get("/admin/coupons", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get coupons error:", error); throw error; }
    },

    createCoupon: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/coupons" : "/admin/coupons", {
          ...data,
          usedCount: 0,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create coupon error:", error); throw error; }
    },

    updateCoupon: async (id, data) => {
      try {
        const payload = { ...data, updatedAt: new Date().toISOString() };
        if (IS_MOCK_API) {
          // PATCH (merge) — a PUT would replace the record and drop fields the
          // edit form doesn't carry (usedCount, createdAt), resetting usage and
          // breaking the "Limit Reached" status. Explicit nulls still apply.
          const response = await api.patch(`/coupons/${id}`, payload);
          return response.data;
        }
        const response = await api.put(`/admin/coupons/${id}`, payload);
        return extractData(response);
      } catch (error) { console.error("Admin update coupon error:", error); throw error; }
    },

    deleteCoupon: async (id) => {
      try {
        const response = await api.delete(IS_MOCK_API ? `/coupons/${id}` : `/admin/coupons/${id}`);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete coupon error:", error); throw error; }
    },

    // --- Reviews ---
    getReviews: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/reviews", { params });
          return response.data;
        }
        const response = await api.get("/admin/reviews", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get reviews error:", error); throw error; }
    },

    // Admin-authored review for any product, under a real customer's name. These
    // behave like normal reviews: default to "approved" so they surface on the
    // storefront immediately, but the status is caller-controlled. userId is
    // null (not tied to a real account) and the row is flagged source: "admin".
    //
    // `avatar`, `photos[]` and `featured` are part of the same record as the
    // words, which is the whole reason a testimonial is written once: the row
    // the owner types here is the review the product page shows AND the
    // testimonial the "What our customers say" band can carry.
    createReview: async (data) => {
      try {
        if (IS_MOCK_API) {
          const now = new Date().toISOString();
          const response = await api.post("/reviews", {
            productId: Number(data.productId),
            userId: null,
            userName: data.userName,
            rating: Number(data.rating),
            title: data.title || "",
            body: data.body || "",
            status: data.status || "approved",
            isVerifiedPurchase: !!data.isVerifiedPurchase,
            featured: !!data.featured,
            avatar: data.avatar || null,
            photos: Array.isArray(data.photos) ? data.photos.filter(Boolean) : [],
            helpfulCount: 0,
            source: "admin",
            createdAt: now,
            updatedAt: now,
          });
          // The stars on every card of this product (see syncProductRating).
          await syncProductRating(response.data?.productId);
          return response.data;
        }
        const response = await api.post("/admin/reviews", data);
        return extractData(response);
      } catch (error) { console.error("Admin create review error:", error); throw error; }
    },

    updateReview: async (id, updates) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.patch(`/reviews/${id}`, {
            ...updates,
            updatedAt: new Date().toISOString(),
          });
          // Approving, rejecting or re-scoring a review all move the average.
          await syncProductRating(response.data?.productId);
          return response.data;
        }
        const response = await api.patch(`/admin/reviews/${id}`, updates);
        return extractData(response);
      } catch (error) { console.error("Admin update review error:", error); throw error; }
    },

    deleteReview: async (id) => {
      try {
        // Which product's average to recount has to be read BEFORE the row goes.
        const productId = IS_MOCK_API
          ? (await api.get(`/reviews/${id}`).catch(() => null))?.data?.productId ?? null
          : null;
        const response = await api.delete(IS_MOCK_API ? `/reviews/${id}` : `/admin/reviews/${id}`);
        await syncProductRating(productId);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete review error:", error); throw error; }
    },

    // --- Users ---
    getUsers: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/users", { params });
          return response.data;
        }
        const response = await api.get("/admin/users", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get users error:", error); return []; }
    },

    getUser: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/users/${id}`);
          return response.data;
        }
        const response = await api.get(`/admin/users/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin get user error:", error); throw error; }
    },

    updateUser: async (id, updates) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.patch(`/users/${id}`, {
            ...updates,
            updatedAt: new Date().toISOString(),
          });
          return response.data;
        }
        const response = await api.patch(`/admin/users/${id}`, updates);
        return extractData(response);
      } catch (error) { console.error("Admin update user error:", error); throw error; }
    },

    // --- Leads ---
    getLeads: async (params = {}) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/leads", { params });
          return response.data;
        }
        const response = await api.get("/admin/leads", { params });
        return extractData(response);
      } catch (error) { console.error("Admin get leads error:", error); throw error; }
    },

    getLead: async (id) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get(`/leads/${id}`);
          return response.data;
        }
        const response = await api.get(`/admin/leads/${id}`);
        return extractData(response);
      } catch (error) { console.error("Admin get lead error:", error); throw error; }
    },

    updateLead: async (id, updates) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.patch(`/leads/${id}`, {
            ...updates,
            updatedAt: new Date().toISOString(),
          });
          return response.data;
        }
        const response = await api.patch(`/admin/leads/${id}`, updates);
        return extractData(response);
      } catch (error) { console.error("Admin update lead error:", error); throw error; }
    },

    deleteLead: async (id) => {
      try {
        const response = await api.delete(IS_MOCK_API ? `/leads/${id}` : `/admin/leads/${id}`);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete lead error:", error); throw error; }
    },

    // --- Current admin (session refresh, own password) ---
    // The stored session is a copy made at sign-in. This asks the server who
    // the token belongs to NOW, so a role or name changed by a Super Admin
    // reaches an already-open panel on its next page load.
    getCurrentAdmin: async () => {
      try {
        if (IS_MOCK_API) {
          const id = sessionAdminId();
          if (id === null) return null;
          const row = (await mockAdminRows()).find((r) => sameId(r.id, id));
          if (!row) {
            throw adminUserError("This admin account no longer exists.", "ADMIN_NOT_FOUND");
          }
          if (row.isActive === false) throw accountDisabledError();
          return toSafeAdminUser(row);
        }
        const response = await api.get("/admin/auth/me");
        const data = extractData(response);
        return data?.admin || data || null;
      } catch (error) {
        const expected =
          error.code === "ACCOUNT_DISABLED" ||
          error.code === "ADMIN_NOT_FOUND" ||
          [401, 404].includes(error.response?.status);
        if (!expected) console.error("Admin get current admin error:", error);
        throw error;
      }
    },

    // Caller passes { currentPassword, newPassword, confirmPassword }.
    changeOwnPassword: async (passwordData) => {
      try {
        const { currentPassword, newPassword, confirmPassword } = passwordData || {};
        if (IS_MOCK_API) {
          const id = sessionAdminId();
          const row = id === null ? null : (await mockAdminRows()).find((r) => sameId(r.id, id));
          if (!row) throw new Error("Not signed in.");
          if (row.password !== currentPassword) {
            throw adminUserError("Your current password is not correct.", "WRONG_PASSWORD", "currentPassword");
          }
          if (newPassword !== confirmPassword) {
            throw adminUserError("The new passwords do not match.", "PASSWORD_MISMATCH", "confirmPassword");
          }
          await api.patch(`/admins/${row.id}`, {
            password: newPassword,
            updatedAt: new Date().toISOString(),
          });
          return { success: true };
        }
        // snake_case, the same convention as the customer's PUT /auth/password.
        const response = await api.put("/admin/auth/password", {
          current_password: currentPassword,
          password: newPassword,
          password_confirmation: confirmPassword,
        });
        return extractData(response);
      } catch (error) {
        if (!error.code || error.code.startsWith("ERR_")) {
          console.error("Admin change own password error:", error);
        }
        throw error;
      }
    },

    // --- Admin users (Settings > Admin Users — Super Admin only) ---
    getAdminUsers: async () => {
      try {
        if (IS_MOCK_API) return (await mockAdminRows()).map(toSafeAdminUser);
        const response = await api.get("/admin/admin-users");
        const data = extractData(response);
        return Array.isArray(data) ? data : [];
      } catch (error) { console.error("Admin get admin users error:", error); throw error; }
    },

    // data: { firstName, lastName, email, phone, role, isActive, password, confirmPassword }
    createAdminUser: async (data) => {
      try {
        const { password, confirmPassword, ...profile } = data || {};
        if (IS_MOCK_API) {
          const email = normalizeEmail(profile.email);
          const rows = await mockAdminRows();
          if (rows.some((row) => normalizeEmail(row.email) === email)) {
            throw adminUserError("An admin user with this email already exists.", "ADMIN_EMAIL_TAKEN", "email");
          }
          const now = new Date().toISOString();
          const response = await api.post("/admins", {
            email,
            password,
            firstName: profile.firstName || "",
            lastName: profile.lastName || "",
            phone: profile.phone || "",
            role: profile.role,
            isActive: profile.isActive !== false,
            lastLoginAt: null,
            createdAt: now,
            updatedAt: now,
          });
          return toSafeAdminUser(response.data);
        }
        const response = await api.post("/admin/admin-users", {
          ...profile,
          password,
          password_confirmation: confirmPassword ?? password,
        });
        return extractData(response);
      } catch (error) {
        if (!error.code || error.code.startsWith("ERR_")) console.error("Admin create admin user error:", error);
        throw error;
      }
    },

    // Partial update: any of { firstName, lastName, email, phone, role, isActive }.
    // The password is never changed here — see setAdminUserPassword.
    updateAdminUser: async (id, data) => {
      try {
        const patch = {};
        ["firstName", "lastName", "email", "phone", "role", "isActive"].forEach((key) => {
          if (data && data[key] !== undefined) patch[key] = data[key];
        });
        if (IS_MOCK_API) {
          const rows = await mockAdminRows();
          const target = rows.find((row) => sameId(row.id, id));
          if (!target) throw adminUserError("Admin user not found.", "ADMIN_NOT_FOUND");
          if (patch.email !== undefined) {
            patch.email = normalizeEmail(patch.email);
            if (rows.some((row) => !sameId(row.id, id) && normalizeEmail(row.email) === patch.email)) {
              throw adminUserError("An admin user with this email already exists.", "ADMIN_EMAIL_TAKEN", "email");
            }
          }
          assertAdminAccessChangeAllowed(rows, target, { role: patch.role, isActive: patch.isActive });
          const response = await api.patch(`/admins/${target.id}`, {
            ...patch,
            updatedAt: new Date().toISOString(),
          });
          return toSafeAdminUser(response.data);
        }
        const response = await api.patch(`/admin/admin-users/${id}`, patch);
        return extractData(response);
      } catch (error) {
        if (!error.code || error.code.startsWith("ERR_")) console.error("Admin update admin user error:", error);
        throw error;
      }
    },

    // passwordData: { password, confirmPassword }. Signs that user out everywhere.
    setAdminUserPassword: async (id, passwordData) => {
      try {
        const { password, confirmPassword } = passwordData || {};
        if (IS_MOCK_API) {
          const target = (await mockAdminRows()).find((row) => sameId(row.id, id));
          if (!target) throw adminUserError("Admin user not found.", "ADMIN_NOT_FOUND");
          await api.patch(`/admins/${target.id}`, {
            password,
            updatedAt: new Date().toISOString(),
          });
          return true;
        }
        const response = await api.put(`/admin/admin-users/${id}/password`, {
          password,
          password_confirmation: confirmPassword ?? password,
        });
        return extractData(response);
      } catch (error) {
        if (!error.code || error.code.startsWith("ERR_")) console.error("Admin set admin user password error:", error);
        throw error;
      }
    },

    deleteAdminUser: async (id) => {
      try {
        if (IS_MOCK_API) {
          const rows = await mockAdminRows();
          const target = rows.find((row) => sameId(row.id, id));
          if (!target) throw adminUserError("Admin user not found.", "ADMIN_NOT_FOUND");
          assertAdminAccessChangeAllowed(rows, target, { removing: true });
          await api.delete(`/admins/${target.id}`);
          return true;
        }
        const response = await api.delete(`/admin/admin-users/${id}`);
        return extractData(response);
      } catch (error) {
        if (!error.code || error.code.startsWith("ERR_")) console.error("Admin delete admin user error:", error);
        throw error;
      }
    },

    // --- Settings ---
    getSettings: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/settings");
          return response.data;
        }
        const response = await api.get("/admin/settings");
        return extractData(response);
      } catch (error) { console.error("Admin get settings error:", error); throw error; }
    },

    updateSettings: async (section, data) => {
      try {
        if (IS_MOCK_API) {
          // JSON Server: update nested settings using PATCH on the whole settings object
          const settingsRes = await api.get("/settings");
          const updated = { ...settingsRes.data, [section]: { ...settingsRes.data[section], ...data } };
          const response = await api.put("/settings", updated);
          return response.data;
        }
        const response = await api.patch(`/admin/settings/${section}`, data);
        return extractData(response);
      } catch (error) { console.error("Admin update settings error:", error); throw error; }
    },

    // --- Deals / Special Offers config ---
    // The dedicated "Special Offers" admin screen reads and writes the single
    // dealsConfig record (a json-server singleton in mock mode). The whole
    // object is replaced on save (mirrors how settings is persisted), so the
    // admin form always holds and sends the complete config.
    getDealsConfig: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/dealsConfig");
          return response.data || {};
        }
        const response = await api.get("/admin/deals/config");
        return extractData(response);
      } catch (error) { console.error("Admin get deals config error:", error); throw error; }
    },

    updateDealsConfig: async (data) => {
      try {
        const payload = { ...data, updatedAt: new Date().toISOString() };
        if (IS_MOCK_API) {
          const response = await api.put("/dealsConfig", payload);
          return response.data;
        }
        const response = await api.put("/admin/deals/config", payload);
        return extractData(response);
      } catch (error) { console.error("Admin update deals config error:", error); throw error; }
    },

    // --- Hero section: config + product order ---
    // The hero is the `heroConfig` singleton (section-wide behaviour) plus the
    // PRODUCTS themselves: a product is a slide when it carries a `heroOrder`,
    // and it prints its own `heroHeadline`/`heroSubtext`. Nothing about the
    // hero is hardcoded on the storefront — it reads exactly what is saved here.
    getHeroConfig: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/heroConfig");
          return response.data || {};
        }
        const response = await api.get("/admin/hero/config");
        return extractData(response);
      } catch (error) { console.error("Admin get hero config error:", error); throw error; }
    },

    updateHeroConfig: async (data) => {
      try {
        // The whole object is replaced on save (mirrors dealsConfig), so the
        // admin form always holds and sends the complete config.
        const payload = { ...data, updatedAt: new Date().toISOString() };
        if (IS_MOCK_API) {
          const response = await api.put("/heroConfig", payload);
          return response.data;
        }
        const response = await api.put("/admin/hero/config", payload);
        return extractData(response);
      } catch (error) { console.error("Admin update hero config error:", error); throw error; }
    },

    /**
     * Persist the hero carousel's order.
     *
     * `orderedProductIds` is the full slide list, first slide first: each
     * product's `heroOrder` becomes its 1-based position, and EVERY product not
     * in the list has its `heroOrder` cleared — dropping a product out of the
     * carousel is the same gesture as reordering it, so it cannot be forgotten.
     *
     * json-server has no bulk endpoint, so mock mode PATCHes only the rows
     * whose value actually changes (same contract as reorderFaqs); Laravel
     * takes the whole order in one request.
     *
     * @param {Array<string|number>} orderedProductIds
     */
    setHeroOrder: async (orderedProductIds = []) => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/products");
          const rows = Array.isArray(response.data) ? response.data : [];
          const position = new Map(
            orderedProductIds.map((id, index) => [String(id), index + 1])
          );
          const changed = rows
            .map((row) => ({ row, heroOrder: position.get(String(row.id)) ?? null }))
            .filter(({ row, heroOrder }) => (row.heroOrder ?? null) !== heroOrder);
          await Promise.all(
            changed.map(({ row, heroOrder }) =>
              api.patch(`/products/${row.id}`, {
                heroOrder,
                updatedAt: new Date().toISOString(),
              })
            )
          );
          return true;
        }
        const response = await api.put("/admin/hero/order", { order: orderedProductIds });
        return extractData(response);
      } catch (error) { console.error("Admin set hero order error:", error); throw error; }
    },

    // --- Announcements ---
    // The rotating line above the masthead. Every row, hidden ones included —
    // the admin table needs the full list; the storefront's
    // announcements.getAll() applies the active/scheduling gate itself.
    getAnnouncements: async () => {
      try {
        const response = await api.get(IS_MOCK_API ? "/announcements" : "/admin/announcements");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin get announcements error:", error); throw error; }
    },

    createAnnouncement: async (data) => {
      try {
        const response = await api.post(
          IS_MOCK_API ? "/announcements" : "/admin/announcements",
          { ...data, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create announcement error:", error); throw error; }
    },

    updateAnnouncement: async (id, data) => {
      try {
        const response = await api.put(
          IS_MOCK_API ? `/announcements/${id}` : `/admin/announcements/${id}`,
          { ...data, updatedAt: new Date().toISOString() }
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin update announcement error:", error); throw error; }
    },

    deleteAnnouncement: async (id) => {
      try {
        const response = await api.delete(
          IS_MOCK_API ? `/announcements/${id}` : `/admin/announcements/${id}`
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete announcement error:", error); throw error; }
    },

    // Same contract as reorderFaqs: `orderedIds` is the full id list, top
    // first, and each row's sortOrder becomes its index. Mock mode PATCHes only
    // the rows whose position actually moved.
    reorderAnnouncements: async (orderedIds, current = []) => {
      try {
        if (IS_MOCK_API) {
          const byId = new Map(current.map((row) => [String(row.id), row]));
          const changed = orderedIds
            .map((id, index) => ({ row: byId.get(String(id)), index }))
            .filter(({ row, index }) => row && (row.sortOrder ?? -1) !== index);
          await Promise.all(
            changed.map(({ row, index }) =>
              api.patch(`/announcements/${row.id}`, {
                sortOrder: index,
                updatedAt: new Date().toISOString(),
              })
            )
          );
          return true;
        }
        const response = await api.put("/admin/announcements/reorder", { order: orderedIds });
        return extractData(response);
      } catch (error) { console.error("Admin reorder announcements error:", error); throw error; }
    },

    // --- Concerns ---
    // The "shop by concern" vocabulary. Small, flat and ordered; products point
    // at it by slug, so renaming a concern must never change its slug.
    getConcerns: async () => {
      try {
        const response = await api.get(IS_MOCK_API ? "/concerns" : "/admin/concerns");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin get concerns error:", error); throw error; }
    },

    createConcern: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/concerns" : "/admin/concerns", data);
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create concern error:", error); throw error; }
    },

    updateConcern: async (id, data) => {
      try {
        const response = await api.put(
          IS_MOCK_API ? `/concerns/${id}` : `/admin/concerns/${id}`,
          data
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin update concern error:", error); throw error; }
    },

    deleteConcern: async (id) => {
      try {
        const response = await api.delete(
          IS_MOCK_API ? `/concerns/${id}` : `/admin/concerns/${id}`
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete concern error:", error); throw error; }
    },

    // --- Rituals ---
    // Every ritual, inactive ones included — the storefront's rituals.getAll()
    // applies the active gate itself.
    getRituals: async () => {
      try {
        const response = await api.get(IS_MOCK_API ? "/rituals" : "/admin/rituals");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin get rituals error:", error); throw error; }
    },

    createRitual: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/rituals" : "/admin/rituals", {
          ...data,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create ritual error:", error); throw error; }
    },

    updateRitual: async (id, data) => {
      try {
        const response = await api.put(
          IS_MOCK_API ? `/rituals/${id}` : `/admin/rituals/${id}`,
          { ...data, updatedAt: new Date().toISOString() }
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin update ritual error:", error); throw error; }
    },

    deleteRitual: async (id) => {
      try {
        const response = await api.delete(
          IS_MOCK_API ? `/rituals/${id}` : `/admin/rituals/${id}`
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete ritual error:", error); throw error; }
    },

    // Same contract as reorderFaqs / reorderAnnouncements.
    reorderRituals: async (orderedIds, current = []) => {
      try {
        if (IS_MOCK_API) {
          const byId = new Map(current.map((row) => [String(row.id), row]));
          const changed = orderedIds
            .map((id, index) => ({ row: byId.get(String(id)), index }))
            .filter(({ row, index }) => row && (row.sortOrder ?? -1) !== index);
          await Promise.all(
            changed.map(({ row, index }) =>
              api.patch(`/rituals/${row.id}`, {
                sortOrder: index,
                updatedAt: new Date().toISOString(),
              })
            )
          );
          return true;
        }
        const response = await api.put("/admin/rituals/reorder", { order: orderedIds });
        return extractData(response);
      } catch (error) { console.error("Admin reorder rituals error:", error); throw error; }
    },

    // --- Site content ---
    // The editorial copy behind the content pages, one singleton keyed by
    // section. Mock mode mirrors updateSettings: read the whole record, merge
    // the one section, PUT it back (json-server has no PATCH-a-key on an object
    // route). Laravel patches the section directly.
    getSiteContent: async () => {
      try {
        if (IS_MOCK_API) {
          const response = await api.get("/siteContent");
          return response.data && typeof response.data === "object" ? response.data : {};
        }
        const response = await api.get("/admin/content");
        return extractData(response);
      } catch (error) { console.error("Admin get site content error:", error); throw error; }
    },

    /**
     * @param {string} key   the section being edited ("about", "policies", …)
     * @param {object} data  the section's new value — MERGED into the stored
     *                       one, so an editor that holds half a section cannot
     *                       delete the other half by saving.
     */
    updateSiteContent: async (key, data) => {
      try {
        if (IS_MOCK_API) {
          const current = await api.get("/siteContent");
          const base =
            current.data && typeof current.data === "object" ? current.data : {};
          const previous =
            base[key] && typeof base[key] === "object" && !Array.isArray(base[key])
              ? base[key]
              : {};
          const merged = { ...base, [key]: { ...previous, ...data } };
          const response = await api.put("/siteContent", merged);
          return response.data;
        }
        const response = await api.patch(`/admin/content/${key}`, data);
        return extractData(response);
      } catch (error) { console.error("Admin update site content error:", error); throw error; }
    },

    // --- FAQs ---
    // One collection behind the PDP's FAQs tab, the Help Centre and the shared
    // FAQ block. The admin screen needs every row, hidden ones included; the
    // storefront reads faqs.getAll() and filters to the live ones itself.
    getFaqs: async () => {
      try {
        const response = await api.get(IS_MOCK_API ? "/faqs" : "/admin/faqs");
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin get FAQs error:", error); throw error; }
    },

    createFaq: async (data) => {
      try {
        const response = await api.post(IS_MOCK_API ? "/faqs" : "/admin/faqs", {
          ...data,
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin create FAQ error:", error); throw error; }
    },

    updateFaq: async (id, data) => {
      try {
        const response = await api.put(
          IS_MOCK_API ? `/faqs/${id}` : `/admin/faqs/${id}`,
          { ...data, updatedAt: new Date().toISOString() }
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin update FAQ error:", error); throw error; }
    },

    deleteFaq: async (id) => {
      try {
        const response = await api.delete(
          IS_MOCK_API ? `/faqs/${id}` : `/admin/faqs/${id}`
        );
        return IS_MOCK_API ? response.data : extractData(response);
      } catch (error) { console.error("Admin delete FAQ error:", error); throw error; }
    },

    // Persist a new answer order — same contract as reorderAnnouncements:
    // `orderedIds` is the full id list, top first, and each row's sortOrder
    // becomes its index. json-server has no bulk endpoint, so mock mode PATCHes
    // only the rows whose position actually moved.
    reorderFaqs: async (orderedIds, current = []) => {
      try {
        if (IS_MOCK_API) {
          const byId = new Map(current.map((f) => [String(f.id), f]));
          const changed = orderedIds
            .map((id, index) => ({ row: byId.get(String(id)), index }))
            .filter(({ row, index }) => row && (row.sortOrder ?? -1) !== index);
          await Promise.all(
            changed.map(({ row, index }) =>
              api.patch(`/faqs/${row.id}`, {
                sortOrder: index,
                updatedAt: new Date().toISOString(),
              })
            )
          );
          return true;
        }
        const response = await api.put("/admin/faqs/reorder", { order: orderedIds });
        return extractData(response);
      } catch (error) { console.error("Admin reorder FAQs error:", error); throw error; }
    },
  },
};

export { api };
export default apiService;
