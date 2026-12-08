import React, { useState, useEffect, useRef } from "react";
import { Link } from "react-router-dom";
import { fireAlert } from "../../utils/alerts";
import { useCart } from "../../context/CartContext";
import { useAuth } from "../../hooks/useAuth";
import apiService from "../../services/api";
import { getRejectionMessage } from "../../utils/errorMessage";
import {
  copyToClipboard,
  formatCurrency,
  formatDate,
  normalizeOrderAddress,
  productPath,
} from "../../utils/helpers";
import ReviewModal from "../../components/ReviewModal/ReviewModal";
import ReturnModal from "../../components/ReturnModal/ReturnModal";
import {
  Button,
  Chip,
  CloudinaryImage,
  EmptyState,
  ErrorState,
  GlassCard,
  SectionHeading,
  Skeleton,
} from "../../components/ui";
import { orderStatusInfo } from "../../utils/orderStatus";
import {
  returnStatusInfo,
  returnedUnitsByLine,
  lineKey,
  reasonLabel,
  payableRefund,
} from "../../utils/returns";
import { STOREFRONT_CONFIG } from "../../theme/tokens";
import { ROUTES } from "../../utils/constants";
import useSeo from "../../hooks/useSeo";
import styles from "./OrderHistory.module.css";

// =============================================================================
// /orders — the ledger
// =============================================================================
//
// Every order the customer has placed, newest first: searchable by number,
// filtered by the five states, five to a page. Each record is a `GlassCard`
// carrying its number, its date, its status chip, a strip of the pieces it
// contains, the three-step passage it is on, and the actions still open to it —
// cancel, return, reorder, tracking, details.
//
// WHAT PROMPT 30 CHANGED, AND ONLY THIS: the look, plus two facts that had been
// written down twice. `deriveOrderStatus`/`STATUS_CONFIG` now live in
// `utils/orderStatus` (the account dashboard reads the same module, so the two
// screens cannot disagree about one order), and the return window is
// `STOREFRONT_CONFIG.returnsWindowDays` — the same number the PDP's "Easy
// returns" badge and the Delivery & Returns panel print. Every handler, guard,
// fetch and payload is otherwise untouched.
// =============================================================================

// Short, privacy-friendly display name for a review, e.g. "Bappi D." — matches
// the style of the seeded reviews.
const reviewDisplayName = (user) => {
  const first = user?.firstName?.trim() || "";
  const last = user?.lastName?.trim() || "";
  if (first && last) return `${first} ${last[0].toUpperCase()}.`;
  return first || user?.email?.split("@")[0] || "Customer";
};

// SweetAlert2 takes a colour VALUE, not a token — it renders outside the React
// tree, and a per-call confirmButtonColor is set as an inline variable on the
// button (see the Swal block in App.css). This mirrors --sf-color-danger from
// storefront-tokens.css; keep the two in sync if that token is ever retuned.
const DANGER_HEX = "#FF8A80";

const REVIEW_STATUS = {
  pending: { label: "Review pending approval", tone: "warning" },
  approved: { label: "Review published", tone: "success" },
  rejected: { label: "Review not approved", tone: "danger" },
};

const FILTER_OPTIONS = ["All", "Processing", "Shipped", "Delivered", "Cancelled"];
const ORDERS_PER_PAGE = 5;
// ONE source for the window (Prompt 30). It was a local `7` here and a
// `returnsWindowDays: 7` in theme/tokens.js — two numbers for one policy, and
// the badge on the product page was already reading the other one.
const RETURN_WINDOW_DAYS = STOREFRONT_CONFIG.returnsWindowDays;
const TIMELINE_STEPS = ["Placed", "Shipped", "Delivered"];

// Where an order line's picture leads: the product it was bought as, the same
// `productPath` the cart lines link through. An order line is a snapshot, and
// both backends write `productId` onto it, never the slug, so this is
// `/product/<id>` — which the product page resolves and then canonicalises to
// the slug URL, replacing the entry so Back still returns to this page. A line
// with no productId names no product, and stays a picture rather than becoming
// a link to `/product/undefined`.
const itemHref = (item) =>
  item?.slug || item?.productId != null ? productPath(item) : null;

/* ------------------------------------------------------------------ */
/*  Marks — hairline line art, never a filled icon                     */
/* ------------------------------------------------------------------ */

const Stroke = ({ size = 16, width = 1.5, children, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth={width}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
    {...rest}
  >
    {children}
  </svg>
);

const IconRefresh = (props) => (
  <Stroke {...props}>
    <polyline points="23 4 23 10 17 10" />
    <polyline points="1 20 1 14 7 14" />
    <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
  </Stroke>
);

const IconSearch = (props) => (
  <Stroke {...props}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </Stroke>
);

const IconClose = (props) => (
  <Stroke {...props}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Stroke>
);

const IconCopy = (props) => (
  <Stroke {...props}>
    <rect x="9" y="9" width="12" height="12" rx="1.5" />
    <path d="M5 15H4a1.5 1.5 0 01-1.5-1.5v-9A1.5 1.5 0 014 3h9A1.5 1.5 0 0114.5 4.5V5" />
  </Stroke>
);

const IconCheck = (props) => (
  <Stroke {...props}>
    <polyline points="20 6 9 17 4 12" />
  </Stroke>
);

const IconChevron = (props) => (
  <Stroke {...props}>
    <polyline points="6 9 12 15 18 9" />
  </Stroke>
);

const IconExternal = (props) => (
  <Stroke {...props}>
    <path d="M18 13v6a2 2 0 01-2 2H5a2 2 0 01-2-2V8a2 2 0 012-2h6" />
    <polyline points="15 3 21 3 21 9" />
    <line x1="10" y1="14" x2="21" y2="3" />
  </Stroke>
);

const IconStar = ({ size = 13 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
  >
    <polygon points="12 2.6 14.9 9 21.6 9.6 16.5 14.1 18 20.8 12 17.3 6 20.8 7.5 14.1 2.4 9.6 9.1 9" />
  </svg>
);

const OrderHistory = () => {
  useSeo({
    title: "Your orders",
    description: "Track your LAMIKAA Naturals orders, returns and refunds.",
    noindex: true,
  });

  const { addToCart, setIsCartOpen } = useCart();
  const { user, isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();

  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [reorderingId, setReorderingId] = useState(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState("All");
  const [expandedOrder, setExpandedOrder] = useState(null);
  const [trackingVisible, setTrackingVisible] = useState(null);
  const [copiedId, setCopiedId] = useState(null);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);
  const [currentPage, setCurrentPage] = useState(1);

  // Reviews authored by this customer (any status), keyed by productId for the
  // per-item "your review" state, plus the rate/review modal.
  const [myReviews, setMyReviews] = useState([]);
  const [reviewModal, setReviewModal] = useState({ open: false, product: null, existing: null, orderId: null, orderNumber: null });

  // Returns this customer has raised (any status) — the order card reads them
  // for its "Return requested / Refunded" line, and the request sheet reads
  // them to cap each line at what has not already been sent back.
  const [myReturns, setMyReturns] = useState([]);
  const [returnModal, setReturnModal] = useState({ open: false, order: null });

  useEffect(() => {
    if (authLoading) return; // session restore in progress — keep the loader up
    if (isAuthenticated) {
      fetchOrders();
    } else {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, authLoading]);

  const fetchOrders = async () => {
    setLoading(true);
    setFetchError(false);
    try {
      // Returns ride along with the orders — they are part of the same record
      // and a returned order that still reads "Delivered" is a lie. A failed
      // returns fetch degrades to an empty list rather than emptying the
      // ledger: the orders are the page, the returns are an annotation on it.
      const [response, reviews, returns] = await Promise.all([
        apiService.orders.getByUserId(user?.id),
        apiService.reviews.getMine(user?.id).catch(() => []),
        apiService.returns.getByUserId(user?.id).catch(() => []),
      ]);
      const data = Array.isArray(response) ? response : response?.data || response?.orders || [];
      const sorted = [...data].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
      setOrders(sorted);
      setMyReviews(Array.isArray(reviews) ? reviews : []);
      setMyReturns(Array.isArray(returns) ? returns : []);
    } catch (err) {
      // Keep "No orders yet" honest: a failed fetch renders the error state,
      // never the empty state.
      console.error("Failed to fetch orders:", err);
      setOrders([]);
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  };

  const handleCopy = async (text) => {
    // `copyToClipboard` also copies on a plain-HTTP page, where
    // `navigator.clipboard` does not exist, and its fallback needs this click's
    // activation, so nothing is awaited before it. A refusal (a locked-down
    // browser) stays silent rather than claim a copy that never happened.
    if (!(await copyToClipboard(text))) return;
    setCopiedId(text);
    // Another copy, of this number or a different one, restarts the
    // confirmation instead of being cut short by the previous one's timer.
    clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopiedId(null), 2000);
  };

  /** Every return this customer has raised against one order, newest first. */
  const returnsForOrder = (order) =>
    myReturns.filter((r) => String(r.orderId) === String(order?.id));

  /** The one worth showing on the card: the newest still-open request, else the newest of all. */
  const headlineReturn = (order) => {
    const rows = returnsForOrder(order);
    if (rows.length === 0) return null;
    return rows.find((r) => returnStatusInfo(r.status).open) || rows[0];
  };

  /** Units still returnable across the whole order — 0 once it's all been asked for. */
  const unitsLeftToReturn = (order) => {
    const claimed = returnedUnitsByLine(myReturns, order?.id);
    return (order?.items || []).reduce(
      (sum, it) => sum + Math.max(0, (Number(it.quantity) || 0) - (claimed[lineKey(it)] || 0)),
      0
    );
  };

  const isReturnEligible = (order) => {
    if (orderStatusInfo(order).status !== "delivered") return false;
    // The window starts when the parcel arrived: deliveredAt when recorded,
    // else updatedAt (bumped by the delivered status change) — never
    // createdAt, which would open the window before delivery.
    const deliveredOn = order.deliveredAt || order.updatedAt;
    if (!deliveredOn) return false;
    const daysSinceDelivery = (Date.now() - new Date(deliveredOn).getTime()) / (1000 * 60 * 60 * 24);
    if (daysSinceDelivery > RETURN_WINDOW_DAYS) return false;
    // Nothing left to send back — every piece is already on a request.
    return unitsLeftToReturn(order) > 0;
  };

  // Orders can be cancelled until they ship — i.e. while the derived status
  // is still "processing" (covers pending-payment and unfulfilled orders).
  const isCancellable = (order) => orderStatusInfo(order).status === "processing";

  // Purchase-gated reviews: a product is reviewable only from an order the
  // customer kept — derived status "delivered" (delivered, and NOT cancelled,
  // returned or refunded).
  const isReviewable = (order) => orderStatusInfo(order).status === "delivered";

  // Reorder re-adds the order's lines through the cart. An item can only be
  // re-added when it carries a productId (the key the cart lines on). We don't
  // fabricate stock — items without a productId are skipped and reported.
  const reorderableItems = (order) =>
    (order.items || []).filter((it) => it.productId != null);

  const handleReorder = async (order) => {
    if (reorderingId) return;
    const items = order.items || [];
    const addable = reorderableItems(order);
    const skipped = items.length - addable.length;

    if (addable.length === 0) {
      fireAlert({
        icon: "info",
        title: "Couldn't reorder",
        text: "These items are no longer available to add to your cart.",
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
      });
      return;
    }

    setReorderingId(order.id);
    try {
      // Funnel each line through CartContext (no direct cart mutation). Keep the
      // drawer closed per-add so it doesn't flash; we open it once at the end.
      for (const it of addable) {
        // eslint-disable-next-line no-await-in-loop
        await addToCart(
          {
            productId: it.productId,
            variantId: it.variantId ?? null,
            variantName: it.variantName ?? null,
            name: it.name,
            image: it.image,
            price: it.price,
            currency: it.currency,
          },
          it.quantity || 1,
          { openDrawer: false }
        );
      }
      setIsCartOpen(true);
      fireAlert({
        icon: "success",
        title: "Added to cart",
        text:
          skipped > 0
            ? `${addable.length} item${addable.length !== 1 ? "s" : ""} added — ${skipped} couldn't be re-added.`
            : `${addable.length} item${addable.length !== 1 ? "s" : ""} added to your cart.`,
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 3000,
        timerProgressBar: true,
      });
    } catch (err) {
      console.error("Failed to reorder:", err);
      fireAlert({
        icon: "error",
        title: "Couldn't reorder",
        text: "Something went wrong adding these items. Please try again.",
      });
    } finally {
      setReorderingId(null);
    }
  };

  // The customer's existing review for a product (if any), to drive the
  // edit flow and the "your review" status chip.
  const reviewFor = (productId) =>
    myReviews.find((r) => Number(r.productId) === Number(productId)) || null;

  const openReviewModal = (order, item) => {
    setReviewModal({
      open: true,
      orderId: order.id,
      orderNumber: order.orderNumber,
      product: { productId: item.productId, name: item.name, image: item.image },
      existing: reviewFor(item.productId),
    });
  };

  const closeReviewModal = () => setReviewModal((m) => ({ ...m, open: false }));

  const handleSubmitReview = async ({ rating, title, body, avatar, photos }) => {
    const { product, existing, orderId, orderNumber } = reviewModal;
    await apiService.reviews.submit({
      productId: product.productId,
      userId: user.id,
      userName: reviewDisplayName(user),
      rating,
      title,
      body,
      // The pictures are part of the same submission as the words: `avatar` is
      // the face beside the name (on the product page AND in "What our
      // customers say", which reads these same rows), `photos[]` the strip of
      // the product itself. Both are sent as the dialog currently has them, so
      // a removed photo is really removed.
      avatar,
      photos,
      orderId,
      orderNumber,
      isVerifiedPurchase: true,
    });
    // Refresh the customer's reviews so the chip reflects the new pending state.
    const refreshed = await apiService.reviews.getMine(user.id).catch(() => myReviews);
    setMyReviews(Array.isArray(refreshed) ? refreshed : []);
    closeReviewModal();
    fireAlert({
      icon: "success",
      title: existing ? "Review updated" : "Review submitted",
      text: "Thanks! Your review will appear on the product page once it's approved.",
      toast: true,
      position: "bottom-end",
      showConfirmButton: false,
      timer: 3000,
      timerProgressBar: true,
    });
  };

  const handleCancelOrder = async (order) => {
    if (cancellingId) return;
    // Payment-aware messaging: a prepaid order gets a refund; a COD order has
    // nothing collected yet, so there's nothing to refund.
    const isOnline = order.paymentMethod && order.paymentMethod !== "cod";
    const captured = ["paid", "partially_refunded"].includes(order.paymentStatus);
    const refundLine = captured
      ? ` A full refund of ${formatCurrency(order.total)} will be initiated to your ${isOnline ? "original payment method" : "bank / UPI"}.`
      : " No payment has been collected, so there's nothing to refund.";
    const result = await fireAlert({
      title: "Cancel this order?",
      html: `Order <strong>${order.orderNumber || `#${order.id}`}</strong> will be cancelled.${refundLine}`,
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: DANGER_HEX,
      confirmButtonText: "Cancel Order",
      cancelButtonText: "Keep Order",
    });
    if (!result.isConfirmed) return;

    setCancellingId(order.id);
    try {
      const updated = await apiService.orders.cancel(order.id);
      setOrders((prev) =>
        prev.map((o) => (o.id === order.id ? { ...o, ...updated } : o))
      );
    } catch (err) {
      console.error("Failed to cancel order:", err);
      fireAlert({
        icon: "error",
        title: "Couldn't cancel order",
        // The server's reason when it refused (the order has already shipped),
        // the plain line for anything else.
        text:
          getRejectionMessage(err) ||
          "Something went wrong while cancelling. Please try again.",
      });
    } finally {
      setCancellingId(null);
    }
  };

  // ---------------------------------------------------------------------------
  // RAISING A RETURN
  // ---------------------------------------------------------------------------
  // This used to navigate to the contact form with a subject line pre-filled,
  // which turned a return into a support lead: the request never reached
  // Admin → Returns, so that screen could only ever be filled by an admin
  // typing an order number in by hand. It now writes the real record — the same
  // one the admin's "New Return" writes — and the desk picks it up from the
  // queue with its Approve / Reject actions already live.
  const handleOpenReturn = (order) => setReturnModal({ open: true, order });

  const handleCreateReturn = async (payload) => {
    const created = await apiService.returns.create(payload);
    // Put it on the page immediately — the card's status line and the next
    // request's per-line cap both read this list.
    setMyReturns((prev) => [created, ...prev]);
    fireAlert({
      icon: "success",
      title: "Return requested",
      html: `We've logged <strong>${created.returnNumber}</strong>. You'll hear from us once it's reviewed — usually within a working day.`,
      confirmButtonText: "Done",
    });
    return created;
  };

  const filteredOrders = orders.filter((order) => {
    const statusInfo = orderStatusInfo(order);
    const matchesFilter =
      activeFilter === "All" ||
      statusInfo.label.toLowerCase() === activeFilter.toLowerCase();
    const matchesSearch =
      !searchQuery ||
      (order.orderNumber || order.id || "")
        .toString()
        .toLowerCase()
        .includes(searchQuery.toLowerCase());
    return matchesFilter && matchesSearch;
  });

  const totalPages = Math.ceil(filteredOrders.length / ORDERS_PER_PAGE);
  const paginatedOrders = filteredOrders.slice(
    (currentPage - 1) * ORDERS_PER_PAGE,
    currentPage * ORDERS_PER_PAGE
  );

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, activeFilter]);

  // Keep the page in range when the result set shrinks (e.g. after a refresh).
  useEffect(() => {
    if (totalPages > 0 && currentPage > totalPages) setCurrentPage(totalPages);
  }, [currentPage, totalPages]);

  // The page shell, so every state below is framed the same way.
  const shell = (children) => (
    <div className={styles.page}>
      <section className="sf-section">
        <div className="sf-container">{children}</div>
      </section>
    </div>
  );

  // A copy control: the word, then the check in gold once it has been copied.
  const copyControl = (text, label) => (
    <button
      type="button"
      className={`${styles.copyBtn} ${copiedId === text ? styles.copyBtnDone : ""}`}
      onClick={() => handleCopy(text)}
      aria-label={copiedId === text ? `Copied ${label}` : `Copy ${label}`}
    >
      {copiedId === text ? (
        <>
          <IconCheck size={13} width={2} />
          Copied
        </>
      ) : (
        <>
          <IconCopy size={13} />
          Copy
        </>
      )}
    </button>
  );

  const statusChip = (statusInfo) => (
    <Chip variant="status" tone={statusInfo.tone}>
      {statusInfo.label}
    </Chip>
  );

  // Not authenticated — show the sign-in invitation (only once the session
  // restore has settled, so a reload while logged in doesn't flash this screen)
  if (!authLoading && !isAuthenticated) {
    return shell(
      <>
        <SectionHeading
          as="h1"
          eyebrow="Your account"
          title="Your orders"
          lede="Sign in and every order you have placed — on its way or delivered — is waiting on this page, with its tracking and its papers."
        />
        <EmptyState
          className={styles.state}
          title="Your orders live here"
          icon="mdi:lock-outline"
          actions={
            <>
              <Button onClick={() => openAuthModal("login")}>Sign in</Button>
              <Button variant="secondary" to={ROUTES.SHOP}>
                Continue shopping
              </Button>
            </>
          }
        />
      </>
    );
  }

  return (
    <div className={styles.page}>
      <section className="sf-section">
        <div className="sf-container">
          {/* ── The head ─────────────────────────────────────────────────── */}
          <SectionHeading
            as="h1"
            eyebrow="Your account"
            title="Your orders"
            lede={
              !loading && !fetchError
                ? `${filteredOrders.length} order${filteredOrders.length !== 1 ? "s" : ""}${
                    activeFilter !== "All" || searchQuery ? " matching" : " on record"
                  }.`
                : undefined
            }
            actions={
              <Button
                variant="icon"
                srLabel="Refresh orders"
                onClick={fetchOrders}
                disabled={loading}
                title="Refresh orders"
                icon={<IconRefresh size={16} className={loading ? styles.spinning : undefined} />}
              />
            }
          />

          {/* ── Search & filters ─────────────────────────────────────────── */}
          <div className={styles.controls}>
            <div className={`sf-glass ${styles.search}`}>
              <IconSearch size={16} className={styles.searchIcon} />
              <input
                type="text"
                className={styles.searchInput}
                placeholder="Search by order number"
                aria-label="Search by order number"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery && (
                <button
                  type="button"
                  className={styles.clearSearch}
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                >
                  <IconClose size={15} />
                </button>
              )}
            </div>
            <div className={styles.tabs} role="group" aria-label="Filter orders by status">
              {FILTER_OPTIONS.map((filter) => (
                <Chip
                  key={filter}
                  as="button"
                  variant="glass"
                  active={activeFilter === filter}
                  className={styles.tab}
                  onClick={() => setActiveFilter(filter)}
                  aria-pressed={activeFilter === filter}
                >
                  {filter}
                </Chip>
              ))}
            </div>
          </div>

          {/* ── Loading — the list's own silhouette ──────────────────────── */}
          {loading && (
            <div className={styles.list} aria-busy="true" aria-live="polite">
              <p className="sf-visually-hidden">Loading your orders…</p>
              {Array.from({ length: 3 }).map((_, i) => (
                <GlassCard key={i} padding="lg" className={styles.skeletonCard}>
                  <div className={styles.skeletonRow}>
                    <Skeleton variant="block" width="11rem" height="14px" className={styles.skeletonLine} />
                    <Skeleton variant="block" width="6rem" height="14px" className={styles.skeletonLine} style={{ marginLeft: "auto" }} />
                  </div>
                  <div className={styles.skeletonRow}>
                    <Skeleton variant="block" width="56px" height="56px" className={styles.skeletonPlate} />
                    <Skeleton variant="block" width="56px" height="56px" className={styles.skeletonPlate} />
                    <Skeleton variant="block" width="7rem" height="14px" className={styles.skeletonLine} style={{ marginLeft: "auto" }} />
                  </div>
                </GlassCard>
              ))}
            </div>
          )}

          {/* ── Error — a failed fetch never masquerades as an empty ledger ── */}
          {!loading && fetchError && (
            <ErrorState
              className={styles.state}
              text="Your orders didn't come back to us. Nothing was changed — every order is still on record. Check your connection and try again."
              onRetry={fetchOrders}
            />
          )}

          {/* ── Empty ───────────────────────────────────────────────────── */}
          {!loading && !fetchError && filteredOrders.length === 0 && orders.length === 0 && (
            <EmptyState
              className={styles.state}
              title="No orders yet"
              titleAs="h2"
              text="Your first ritual opens this page. Everything you order is recorded here, with its tracking and its papers."
              icon="mdi:shopping-outline"
              actions={<Button to={ROUTES.SHOP}>Start shopping</Button>}
            />
          )}

          {/* ── No matches ──────────────────────────────────────────────── */}
          {!loading && !fetchError && filteredOrders.length === 0 && orders.length > 0 && (
            <EmptyState
              className={styles.state}
              title="No matching orders"
              titleAs="h2"
              text="Nothing on record answers to that search or filter. Widen it and your orders come back."
              icon="mdi:filter-remove-outline"
              actions={
                <Button
                  variant="secondary"
                  onClick={() => {
                    setSearchQuery("");
                    setActiveFilter("All");
                  }}
                >
                  Clear filters
                </Button>
              }
            />
          )}

          {/* ── The records ─────────────────────────────────────────────── */}
          {!loading && paginatedOrders.length > 0 && (
            <div className={styles.list}>
              {paginatedOrders.map((order) => {
                const statusInfo = orderStatusInfo(order);
                const derived = statusInfo.status;
                const orderItems = order.items || [];
                const orderKey = order.id || order.orderNumber;
                const orderRef = order.orderNumber || `#${order.id}`;
                const copyRef = order.orderNumber || order.id;
                const visibleItems = orderItems.slice(0, 3);
                const remainingCount = orderItems.length - 3;
                const isExpanded = expandedOrder === orderKey;
                const showTracking = trackingVisible === orderKey;
                const showPassage = derived !== "cancelled" && derived !== "returned";
                const stageIndex = derived === "delivered" ? 2 : derived === "shipped" ? 1 : 0;
                const addr = normalizeOrderAddress(order.shippingAddress);
                const canReorder = reorderableItems(order).length > 0;
                const orderReturn = headlineReturn(order);

                return (
                  <GlassCard
                    key={orderKey}
                    as="article"
                    padding="none"
                    className={styles.record}
                    aria-label={`Order ${orderRef}`}
                  >
                    <div className={styles.recordBody}>
                      {/* Identity */}
                      <div className={styles.recordHead}>
                        <div className={styles.identity}>
                          <div className={styles.numberRow}>
                            <span className={styles.number}>{orderRef}</span>
                            {copyControl(copyRef, "order number")}
                          </div>
                          <p className={styles.meta}>
                            {formatDate(order.createdAt)}
                            <span className={styles.metaSep} aria-hidden="true">
                              /
                            </span>
                            {orderItems.length} item{orderItems.length !== 1 ? "s" : ""}
                          </p>
                        </div>
                        {statusChip(statusInfo)}
                      </div>

                      {/* The pieces, and the total */}
                      <div className={styles.pieces}>
                        <div className={styles.plates}>
                          {visibleItems.map((item, i) => {
                            const href = itemHref(item);
                            const plate = (
                              <CloudinaryImage
                                src={item.image}
                                alt={item.name || "Product"}
                                plate
                                ar="1:1"
                                pad
                                aspectRatio="1 / 1"
                                widths={[112, 168, 224]}
                                sizes="56px"
                                className={styles.plate}
                              />
                            );
                            // The strip prints no names, so here the picture
                            // IS the link: in the tab order, and named by the
                            // image's alt — the product's name.
                            return href ? (
                              <Link key={i} to={href} className={styles.plateLink}>
                                {plate}
                              </Link>
                            ) : (
                              <React.Fragment key={i}>{plate}</React.Fragment>
                            );
                          })}
                          {remainingCount > 0 && (
                            <span className={styles.plateMore}>+{remainingCount} more</span>
                          )}
                        </div>
                        <p className={styles.total}>
                          <span className={styles.totalLabel}>Total</span>
                          <span className={styles.totalValue}>{formatCurrency(order.total)}</span>
                        </p>
                      </div>

                      {/* The passage — hidden for a cancelled or returned order,
                          where the chip has already said the outcome. */}
                      {showPassage && (
                        <div className={styles.passage}>
                          <p className="sf-visually-hidden">
                            {`Progress: stage ${stageIndex + 1} of 3. ` +
                              TIMELINE_STEPS.map(
                                (label, i) => `${label}: ${i <= stageIndex ? "done" : "not yet"}`
                              ).join(". ")}
                          </p>
                          <div className={styles.track} aria-hidden="true">
                            {TIMELINE_STEPS.map((label, i) => (
                              <React.Fragment key={label}>
                                {i > 0 && (
                                  <span
                                    className={`${styles.rail} ${i <= stageIndex ? styles.railDone : ""}`}
                                  />
                                )}
                                <span className={styles.stage}>
                                  <Chip
                                    variant="step"
                                    className={`${styles.node} ${i <= stageIndex ? styles.nodeDone : ""}`}
                                  >
                                    {i + 1}
                                  </Chip>
                                  <span
                                    className={`${styles.stageLabel} ${i <= stageIndex ? styles.stageLabelDone : ""}`}
                                  >
                                    {label}
                                  </span>
                                </span>
                              </React.Fragment>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* A return already on this order — its number, where it
                          has got to, and what it's worth back. Shown whatever
                          the window says: a request outlives its window. */}
                      {orderReturn && (
                        <div className={styles.returnLine}>
                          <Chip variant="status" tone={returnStatusInfo(orderReturn.status).tone}>
                            {`Return ${returnStatusInfo(orderReturn.status).label}`}
                          </Chip>
                          <p className={styles.returnMeta}>
                            <span className={styles.returnNumber}>{orderReturn.returnNumber}</span>
                            <span className={styles.metaSep} aria-hidden="true">
                              /
                            </span>
                            {reasonLabel(orderReturn.reason)}
                            <span className={styles.metaSep} aria-hidden="true">
                              /
                            </span>
                            {/* Once it is settled this is what was PAID, not
                                what was asked for — a deduction taken on
                                inspection is named rather than hidden. */}
                            {formatCurrency(
                              orderReturn.status === "refunded"
                                ? payableRefund(orderReturn)
                                : orderReturn.refundAmount
                            )}
                            {orderReturn.status === "refunded" &&
                            Number(orderReturn.deductionAmount) > 0
                              ? ` refunded — ${formatCurrency(
                                  orderReturn.deductionAmount
                                )} fee deducted`
                              : ""}
                            {orderReturn.status === "rejected" && orderReturn.rejectReason
                              ? ` — ${orderReturn.rejectReason}`
                              : ""}
                          </p>
                        </div>
                      )}

                      {/* Actions */}
                      <div className={styles.actions}>
                        {isCancellable(order) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className={styles.actionDanger}
                            onClick={() => handleCancelOrder(order)}
                            disabled={cancellingId !== null}
                          >
                            {cancellingId === order.id ? (
                              <>
                                <span className={styles.btnSpinner} aria-hidden="true" />
                                Cancelling…
                              </>
                            ) : (
                              "Cancel order"
                            )}
                          </Button>
                        )}
                        {isReturnEligible(order) && (
                          <Button
                            variant="secondary"
                            size="sm"
                            className={styles.actionAccent}
                            // A real request, not a letter about one: the sheet
                            // writes the return the desk works from.
                            onClick={() => handleOpenReturn(order)}
                          >
                            Return / exchange
                          </Button>
                        )}
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleReorder(order)}
                          disabled={reorderingId !== null || !canReorder}
                          title={
                            canReorder
                              ? "Add these items to your cart again"
                              : "These items can't be re-added to the cart"
                          }
                        >
                          {reorderingId === order.id ? (
                            <>
                              <span className={styles.btnSpinner} aria-hidden="true" />
                              Adding…
                            </>
                          ) : (
                            "Reorder"
                          )}
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className={showTracking ? styles.actionOpen : undefined}
                          onClick={() => setTrackingVisible(showTracking ? null : orderKey)}
                          aria-expanded={showTracking}
                          aria-controls={`tracking-${orderKey}`}
                          icon={
                            <IconChevron
                              size={14}
                              className={`${styles.chevron} ${showTracking ? styles.chevronUp : ""}`}
                            />
                          }
                          iconPosition="right"
                        >
                          Tracking
                        </Button>
                        <Button
                          variant="secondary"
                          size="sm"
                          className={isExpanded ? styles.actionOpen : undefined}
                          onClick={() => setExpandedOrder(isExpanded ? null : orderKey)}
                          aria-expanded={isExpanded}
                          aria-controls={`details-${orderKey}`}
                          icon={
                            <IconChevron
                              size={14}
                              className={`${styles.chevron} ${isExpanded ? styles.chevronUp : ""}`}
                            />
                          }
                          iconPosition="right"
                        >
                          Details
                        </Button>
                      </div>
                    </div>

                    {/* Drawer — tracking */}
                    <div
                      id={`tracking-${orderKey}`}
                      className={`${styles.drawer} ${showTracking ? styles.drawerOpen : ""}`}
                    >
                      <div className={styles.drawerPane}>
                        <div className={styles.drawerInner}>
                          <div className={styles.trackRow}>
                            <span className={styles.trackLabel}>Tracking number</span>
                            {order.trackingNumber ? (
                              <>
                                <span className={`${styles.trackValue} ${styles.trackMono}`}>
                                  {order.trackingNumber}
                                </span>
                                {copyControl(order.trackingNumber, "tracking number")}
                              </>
                            ) : (
                              <span className={`${styles.trackValue} ${styles.trackMuted}`}>
                                Not yet available
                              </span>
                            )}
                          </div>
                          {order.trackingUrl && (
                            <div className={styles.trackRow}>
                              <span className={styles.trackLabel}>Carrier</span>
                              <a
                                href={order.trackingUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className={styles.trackLink}
                              >
                                <IconExternal size={14} />
                                Open carrier tracking page
                                <span className="sf-visually-hidden">(opens in a new tab)</span>
                              </a>
                            </div>
                          )}
                          <div className={styles.trackRow}>
                            <span className={styles.trackLabel}>Status</span>
                            {statusChip(statusInfo)}
                          </div>
                          {order.refundStatus && (
                            <div className={styles.trackRow}>
                              <span className={styles.trackLabel}>Refund</span>
                              <span
                                className={`${styles.refundLine} ${
                                  order.refundStatus === "completed"
                                    ? styles.refundOk
                                    : order.refundStatus === "processing"
                                    ? styles.refundPending
                                    : order.refundStatus === "failed"
                                    ? styles.refundFailed
                                    : ""
                                }`}
                              >
                                {order.refundStatus === "completed"
                                  ? `Refunded${order.refundedAmount ? ` ${formatCurrency(order.refundedAmount)}` : ""} to your ${(order.refundMethod || "original payment").replace(/_/g, " ")}`
                                  : order.refundStatus === "processing"
                                  ? "Refund in progress — typically 5–7 business days"
                                  : order.refundStatus === "failed"
                                  ? "Refund delayed — our team is on it"
                                  : order.refundStatus}
                              </span>
                            </div>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Drawer — the full record */}
                    <div
                      id={`details-${orderKey}`}
                      className={`${styles.drawer} ${isExpanded ? styles.drawerOpen : ""}`}
                    >
                      <div className={styles.drawerPane}>
                        <div className={`${styles.drawerInner} ${styles.detailGrid}`}>
                          <div className={styles.detailCol}>
                            <section>
                              <h3 className={styles.blockTitle}>Items ordered</h3>
                              <ul className={styles.lines}>
                                {orderItems.map((item, i) => {
                                  const existing =
                                    item.productId != null ? reviewFor(item.productId) : null;
                                  const sc = existing ? REVIEW_STATUS[existing.status] : null;
                                  const href = itemHref(item);
                                  const thumb = (
                                    <CloudinaryImage
                                      src={item.image}
                                      alt={href ? "" : item.name || "Product"}
                                      plate
                                      ar="1:1"
                                      pad
                                      aspectRatio="1 / 1"
                                      widths={[112, 168, 224]}
                                      sizes="56px"
                                      className={styles.lineThumb}
                                    />
                                  );
                                  return (
                                    <li key={i} className={styles.line}>
                                      {/* The cart's pattern: the picture opens the
                                          product for a pointer, and the name beside
                                          it is the one link a keyboard or a screen
                                          reader meets, so a line is not announced
                                          twice. */}
                                      {href ? (
                                        <Link
                                          to={href}
                                          className={styles.lineThumbLink}
                                          tabIndex={-1}
                                          aria-hidden="true"
                                        >
                                          {thumb}
                                        </Link>
                                      ) : (
                                        thumb
                                      )}
                                      <div className={styles.lineBody}>
                                        <p className={styles.lineName}>
                                          {href ? (
                                            <Link to={href} className={styles.lineNameLink}>
                                              {item.name}
                                            </Link>
                                          ) : (
                                            item.name
                                          )}
                                        </p>
                                        {item.variantName && (
                                          <span className={styles.lineVariant}>
                                            {item.variantName}
                                          </span>
                                        )}
                                        <span className={styles.lineQty}>
                                          Qty {item.quantity}
                                        </span>
                                        {isReviewable(order) && item.productId != null && (
                                          <div className={styles.reviewControl}>
                                            <button
                                              type="button"
                                              className={styles.reviewBtn}
                                              onClick={() => openReviewModal(order, item)}
                                            >
                                              <span className={styles.reviewStar}>
                                                <IconStar />
                                              </span>
                                              {existing ? "Edit review" : "Write a review"}
                                            </button>
                                            {existing && sc && (
                                              <Chip variant="status" tone={sc.tone}>
                                                {sc.label}
                                              </Chip>
                                            )}
                                          </div>
                                        )}
                                      </div>
                                      <span className={styles.linePrice}>
                                        {formatCurrency(item.price * item.quantity, item.currency)}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ul>
                            </section>
                          </div>

                          <div className={styles.detailCol}>
                            <section>
                              <h3 className={styles.blockTitle}>Shipping address</h3>
                              {addr ? (
                                <>
                                  {addr.name && <p className={styles.addrName}>{addr.name}</p>}
                                  {addr.line1 && <p className={styles.addrLine}>{addr.line1}</p>}
                                  {addr.line2 && <p className={styles.addrLine}>{addr.line2}</p>}
                                  {addr.cityLine && (
                                    <p className={styles.addrLine}>{addr.cityLine}</p>
                                  )}
                                  {addr.country && <p className={styles.addrLine}>{addr.country}</p>}
                                  {addr.phone && <p className={styles.addrPhone}>{addr.phone}</p>}
                                </>
                              ) : (
                                <p className={styles.muted}>Shipping address not available</p>
                              )}
                            </section>

                            <section>
                              <h3 className={styles.blockTitle}>Payment</h3>
                              <p className={styles.payMethod}>
                                {order.paymentMethod
                                  ? order.paymentMethod.replace(/_/g, " ").toUpperCase()
                                  : "N/A"}
                              </p>
                              {order.paymentStatus && (
                                <p className={styles.muted}>
                                  Status: {order.paymentStatus.replace(/_/g, " ")}
                                </p>
                              )}
                            </section>

                            <section>
                              <h3 className={styles.blockTitle}>Order summary</h3>
                              <dl className={styles.ledger}>
                                <div className={styles.ledgerRow}>
                                  <dt>Subtotal</dt>
                                  <dd>{formatCurrency(order.subtotal)}</dd>
                                </div>
                                {(order.discountAmount ?? 0) > 0 && (
                                  <div className={`${styles.ledgerRow} ${styles.ledgerDiscount}`}>
                                    <dt>
                                      Discount{order.couponCode ? ` (${order.couponCode})` : ""}
                                    </dt>
                                    <dd>-{formatCurrency(order.discountAmount)}</dd>
                                  </div>
                                )}
                                <div className={styles.ledgerRow}>
                                  <dt>Shipping</dt>
                                  <dd>
                                    {(order.shippingAmount ?? order.shipping ?? 0) > 0
                                      ? formatCurrency(order.shippingAmount ?? order.shipping)
                                      : "FREE"}
                                  </dd>
                                </div>
                                <div className={styles.ledgerRow}>
                                  <dt>Tax</dt>
                                  <dd>{formatCurrency(order.taxAmount ?? order.tax ?? 0)}</dd>
                                </div>
                                <div className={`${styles.ledgerRow} ${styles.ledgerTotal}`}>
                                  <dt>Total</dt>
                                  <dd>{formatCurrency(order.total)}</dd>
                                </div>
                              </dl>
                            </section>
                          </div>
                        </div>
                      </div>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}

          {/* ── The pager ───────────────────────────────────────────────── */}
          {!loading && totalPages > 1 && (
            <nav className={styles.pager} aria-label="Order history pages">
              <div className={styles.pagerRow}>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={currentPage === 1}
                  onClick={() => setCurrentPage((p) => p - 1)}
                  aria-label="Previous page"
                  icon={<IconChevron size={14} className={styles.chevronPrev} />}
                >
                  Prev
                </Button>
                <div className={styles.pagerNums}>
                  {Array.from({ length: totalPages }, (_, i) => i + 1).map((page) => (
                    <button
                      key={page}
                      type="button"
                      className={`${styles.pagerNum} ${currentPage === page ? styles.pagerNumActive : ""}`}
                      onClick={() => setCurrentPage(page)}
                      aria-label={`Page ${page}`}
                      aria-current={currentPage === page ? "page" : undefined}
                    >
                      {page}
                    </button>
                  ))}
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={currentPage === totalPages}
                  onClick={() => setCurrentPage((p) => p + 1)}
                  aria-label="Next page"
                  icon={<IconChevron size={14} className={styles.chevronNext} />}
                  iconPosition="right"
                >
                  Next
                </Button>
              </div>
              <p className={styles.pagerInfo}>
                Page {currentPage} of {totalPages}
              </p>
            </nav>
          )}
        </div>
      </section>

      {/* `authorName` is the name the review publishes under — the dialog
          draws its monogram from it while no photo has been picked — and
          `defaultAvatar` offers the picture already on the account. */}
      <ReviewModal
        open={reviewModal.open}
        onClose={closeReviewModal}
        product={reviewModal.product}
        existing={reviewModal.existing}
        onSubmit={handleSubmitReview}
        authorName={reviewDisplayName(user)}
        defaultAvatar={user?.avatar || null}
      />

      <ReturnModal
        open={returnModal.open}
        order={returnModal.order}
        existingReturns={myReturns}
        onClose={() => setReturnModal((m) => ({ ...m, open: false }))}
        onSubmitted={handleCreateReturn}
      />
    </div>
  );
};

export default OrderHistory;
