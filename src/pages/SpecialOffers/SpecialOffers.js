import React, { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { Link } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useCart } from "../../hooks/useCart";
import { useWishlist } from "../../context/WishlistContext";
import { useDealsConfig } from "../../context/DealsConfigContext";
import ProductCard from "../../components/storefront/ProductCard";
import {
  Button,
  EmptyState,
  ErrorState,
  GlassCard,
  Price,
  Skeleton,
} from "../../components/ui";
import apiService from "../../services/api";
import {
  formatCurrency,
  getProductMinPrice,
  getProductMaxDiscount,
  buildCartItem,
  productPath,
  copyToClipboard,
  PLACEHOLDER_IMG,
  onImageError,
} from "../../utils/helpers";
import { isPriceKnown, stageSrc } from "../../utils/product";
import { resolveCountdownTarget, diffToParts } from "../../utils/dealsConfig";
import { reveal } from "../../theme/motion";
import { ROUTES } from "../../utils/constants";
import useSeo from "../../hooks/useSeo";
import styles from "./SpecialOffers.module.css";

// =============================================================================
// SPECIAL OFFERS  —  the season's offers, set editorially
// =============================================================================
// A boutique does not shout about a sale; it posts a card by the door. This page
// is that card. Four movements on the dark ground, and nothing between them but
// air and hairlines:
//
//   1. THE OPENING BAND — the admin's own eyebrow / headline / line, and one
//      tracked countdown line instead of a wall of digit tiles.
//   2. THE VOUCHERS — gold-toned glass cards, the figure set in the display
//      serif, the honest small print underneath, and the code on a dashed chip
//      in monospace gold with Copy beside it.
//   3. THE CHOSEN — the admin's Deal of the Day picks as large, image-led
//      features with a real savings line derived from comparePrice.
//   4. THE MARKDOWNS — a hairline category strip over a wall of the shared
//      `storefront/ProductCard`.
//
// EVERYTHING HERE IS ADMIN-STEERED
//   `useDealsConfig` is the single source of truth: the master `enabled` gate,
//   the hero copy, the countdown window (including the "endOfDay" rollover), and
//   the three ordered id selections. `pickByIds` renders a selection in exactly
//   the admin's order and quietly drops ids that no longer exist; an EMPTY
//   selection falls back to the discount-derived automatic set. No copy, price
//   or urgency on this page is written in code.
//
// HONESTY RULES (the reason several obvious "conversion" devices are missing)
//   • The countdown counts down to the admin's window and nothing else. There is
//     no per-product timer, because there is no per-product window.
//   • Savings come from real price vs comparePrice. A feature the admin picked
//     that is NOT reduced simply shows its price with no savings line.
//   • Coupons are filtered by the same gates checkout enforces (active, not
//     expired, not usage-exhausted) and come from the same `coupons` store the
//     Admin manages — so every code printed here actually redeems.
//   • No stock scares, no "12 people are viewing", no invented scarcity.
//
// ONE CARD, NOT TWO (Prompt 31)
//   The markdown wall used to draw its OWN card — a 110-line copy of the shared
//   one, kept "close enough" by hand. Two cards is two rating rules, two price
//   clusters and two answers to "is this product available", and the copy had
//   already drifted: it cropped the packaging to a 3:4 plate and knew nothing
//   about `priceTBA`, so five of the eight launch products would have offered an
//   Add to Cart for a price that does not exist yet. The wall now renders the
//   shared `storefront/ProductCard`. The tab strip and the feature stay local:
//   they are this page's own furniture, and nothing else has them.
// =============================================================================

// ── Coupon display helpers ───────────────────────────────────────────────────
// Coupons shown here come from the same store the Admin manages and Checkout
// validates against (apiService.coupons), so every advertised code redeems.

// Compact figure for promo copy, in the store's own currency — round values
// read cleaner without the minor unit.
const money = (n) => formatCurrency(Math.round(Number(n) || 0), null, { decimals: 0 });

// Expiry shown on a coupon card — the same instant the checkout enforces.
const formatExpiry = (iso) =>
  new Date(iso).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });

// Headline figure on a coupon's stub: "20%" for percentage, "₹500" for fixed.
const couponHeadline = (c) => (c.type === "percentage" ? `${c.value}%` : money(c.value));

// Only advertise coupons a shopper can actually redeem right now: active, not
// past expiry, not usage-exhausted — the same gates checkout enforces.
// (minOrderAmount is order-dependent, so it's shown on the card instead.)
const isCouponValid = (c, now = new Date()) =>
  c &&
  c.isActive !== false &&
  (!c.expiresAt || new Date(c.expiresAt) > now) &&
  !(c.usageLimit && c.usedCount >= c.usageLimit);

// The small print, built ONLY from fields the coupon actually carries — every
// row is a condition checkout will really apply, and nothing is padded in to
// make the card look fuller.
const couponTerms = (c) => {
  const rows = [];
  rows.push(
    c.minOrderAmount > 0 ? `Minimum order ${money(c.minOrderAmount)}` : "No minimum order"
  );
  if (c.type === "percentage" && c.maxDiscount) {
    rows.push(`Capped at ${money(c.maxDiscount)}`);
  }
  rows.push(c.expiresAt ? `Valid through ${formatExpiry(c.expiresAt)}` : "No expiry date");
  return rows;
};

// ── Copying a code ───────────────────────────────────────────────────────────
// `copyToClipboard` reaches the clipboard on every browser the store supports,
// plain-HTTP pages included. A refusal is still possible (a locked-down
// browser), and then the page hands the code over instead of going quiet: the
// chip's text is selected and the button says what to do with it.

const NOT_COPIED = { code: null, ok: true, hint: "", seq: 0 };

// Select a node's text, so a refused copy leaves the code ready for one chord.
const selectContents = (el) => {
  const selection = window.getSelection?.();
  if (!el || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(el);
  selection.removeAllRanges();
  selection.addRange(range);
};

// What a refused copy tells the visitor to do instead. The code is already
// selected, so a keyboard needs one chord; a touch screen needs a long press.
const manualCopyHint = () => {
  if (window.matchMedia?.("(pointer: coarse)").matches) return "Hold to copy";
  const platform =
    navigator.userAgentData?.platform || navigator.platform || navigator.userAgent || "";
  return /mac|iphone|ipad|ipod/i.test(platform) ? "Press ⌘C" : "Press Ctrl+C";
};

// Resolve an ordered id selection against a list, preserving the admin order and
// dropping ids that no longer exist.
const pickByIds = (items, ids) => {
  const byId = new Map(items.map((it) => [String(it.id), it]));
  return (ids || []).map((id) => byId.get(String(id))).filter(Boolean);
};

const pad = (n) => String(n).padStart(2, "0");

// The countdown said out loud. The digits tick every second, which is unbearable
// on a screen reader, so the visual pairs are aria-hidden and this coarse form —
// hours and minutes only — is what actually gets read.
const countdownSpeech = ({ hours, minutes }) => {
  const h = Number(hours) || 0;
  const m = Number(minutes) || 0;
  if (h <= 0 && m <= 0) return "less than a minute";
  const said = [];
  if (h > 0) said.push(`${h} hour${h === 1 ? "" : "s"}`);
  if (m > 0) said.push(`${m} minute${m === 1 ? "" : "s"}`);
  return `about ${said.join(" and ")}`;
};

// ── Countdown Hook (admin-configured) ────────────────────────────────────────
// Targets the admin's window (fixed end date, or end-of-day when none) and
// re-evaluates each second so a fixed end can expire live and honour onExpiry.
const computeCountdown = (timer) => {
  const r = resolveCountdownTarget(timer);
  if (!r.active) {
    return { show: false, ended: !!r.ended, parts: { hours: 0, minutes: 0, seconds: 0 } };
  }
  return { show: true, ended: false, parts: diffToParts(r.target) };
};

const useDealsCountdown = (timer) => {
  const [state, setState] = useState(() => computeCountdown(timer));
  const enabled = timer?.enabled;
  const endAt = timer?.endAt;
  const onExpiry = timer?.onExpiry;

  useEffect(() => {
    setState(computeCountdown({ enabled, endAt, onExpiry }));
    const id = setInterval(
      () => setState(computeCountdown({ enabled, endAt, onExpiry })),
      1000
    );
    return () => clearInterval(id);
  }, [enabled, endAt, onExpiry]);

  return state;
};

// Brief "Added" confirmation after a successful add — the same reassurance the
// shared card and the PDP give, so an offers add doesn't feel like it went
// nowhere. Purely visual; the cart is updated by the caller either way.
const useAddedFlash = (ms = 1400) => {
  const [added, setAdded] = useState(false);
  const timer = useRef(null);
  useEffect(() => () => clearTimeout(timer.current), []);
  const flash = useCallback(() => {
    setAdded(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setAdded(false), ms);
  }, [ms]);
  return [added, flash];
};

// ── Marks ────────────────────────────────────────────────────────────────────
// Hairline line art in the brand's drawing style: one stroke weight, no fills,
// a single gold thread. The artwork reads its colours from the local --offer-*
// aliases, which resolve to tokens, so it inverts with the page.

const ChevronMark = ({ dir }) => (
  <svg
    viewBox="0 0 24 24"
    width="15"
    height="15"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    <polyline points={dir === "left" ? "15 6 9 12 15 18" : "9 6 15 12 9 18"} />
  </svg>
);

// Two sheets, one over the other — the copy action, drawn as a hairline.
const CopyMark = () => (
  <svg
    className={styles.copyMark}
    viewBox="0 0 24 24"
    width="15"
    height="15"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M15 9V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h3" />
  </svg>
);

// The tick that replaces it once the code is on the clipboard. Its stroke is
// drawn in (CSS), so each successful copy is seen to land.
const CheckMark = () => (
  <svg
    className={`${styles.copyMark} ${styles.copyMarkCheck}`}
    viewBox="0 0 24 24"
    width="15"
    height="15"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <polyline points="5 12.5 10 17.5 19 7" />
  </svg>
);

// ── The countdown line ───────────────────────────────────────────────────────
// One tracked line, not a wall of tiles. Each pair is a fixed 2ch box set in
// tabular figures, so the second ticking from 09 to 10 cannot shove the colons
// sideways once a second for the life of the page.
const CountdownLine = ({ parts, label, className }) => (
  <p className={`${styles.countdown} ${className || ""}`}>
    <span className={styles.countdownLabel}>{label}</span>
    <span className={styles.countdownDigits} aria-hidden="true">
      <span className={styles.countdownPair}>{pad(parts.hours)}</span>
      <span className={styles.countdownSep}>:</span>
      <span className={styles.countdownPair}>{pad(parts.minutes)}</span>
      <span className={styles.countdownSep}>:</span>
      <span className={styles.countdownPair}>{pad(parts.seconds)}</span>
    </span>
    <span className={styles.srOnly}>{countdownSpeech(parts)}</span>
  </p>
);

// ── Category strip ───────────────────────────────────────────────────────────
// A hairline strip of words, not a row of pills. It never hides a tab: edge
// fades and scroll marks appear when there is more off-screen, and the active
// word is scrolled into view. The marks are hidden on touch (CSS), where the
// strip is swiped instead. These are toggle buttons rather than a tab widget —
// Tab reaches every word in order, and `aria-pressed` says which filter is on.
const CategoryTabs = ({ categories, activeTab, onChange }) => {
  const scrollRef = useRef(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(true);
  const reduceMotion = useReducedMotion();
  const behavior = reduceMotion ? "auto" : "smooth";

  const updateEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const { scrollLeft, scrollWidth, clientWidth } = el;
    setAtStart(scrollLeft <= 1);
    setAtEnd(scrollLeft + clientWidth >= scrollWidth - 1);
  }, []);

  useEffect(() => {
    updateEdges();
    const el = scrollRef.current;
    if (!el) return undefined;
    el.addEventListener("scroll", updateEdges, { passive: true });
    window.addEventListener("resize", updateEdges);
    return () => {
      el.removeEventListener("scroll", updateEdges);
      window.removeEventListener("resize", updateEdges);
    };
  }, [updateEdges, categories.length]);

  // Keep the active word visible when it changes.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const active = el.querySelector('[data-active="true"]');
    if (active) active.scrollIntoView({ inline: "center", block: "nearest", behavior });
  }, [activeTab, behavior]);

  const scrollByDir = (dir) => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollBy({ left: dir * Math.max(180, el.clientWidth * 0.6), behavior });
  };

  return (
    <div className={styles.tabsWrap}>
      <button
        type="button"
        className={`${styles.tabScroll} ${styles.tabScrollLeft} ${atStart ? styles.tabScrollHidden : ""}`}
        onClick={() => scrollByDir(-1)}
        aria-label="Scroll categories left"
        tabIndex={atStart ? -1 : 0}
      >
        <ChevronMark dir="left" />
      </button>
      <span
        className={`${styles.tabFade} ${styles.tabFadeLeft} ${atStart ? styles.tabFadeHidden : ""}`}
        aria-hidden="true"
      />

      <div
        className={styles.tabStrip}
        ref={scrollRef}
        role="group"
        aria-label="Filter the markdowns by category"
      >
        <button
          type="button"
          data-active={activeTab === "all"}
          aria-pressed={activeTab === "all"}
          className={`${styles.tab} ${activeTab === "all" ? styles.tabActive : ""}`}
          onClick={() => onChange("all")}
        >
          All Deals
        </button>
        {categories.map((cat) => (
          <button
            key={cat.id}
            type="button"
            data-active={activeTab === cat.id}
            aria-pressed={activeTab === cat.id}
            className={`${styles.tab} ${activeTab === cat.id ? styles.tabActive : ""}`}
            onClick={() => onChange(cat.id)}
          >
            {cat.name}
          </button>
        ))}
      </div>

      <span
        className={`${styles.tabFade} ${styles.tabFadeRight} ${atEnd ? styles.tabFadeHidden : ""}`}
        aria-hidden="true"
      />
      <button
        type="button"
        className={`${styles.tabScroll} ${styles.tabScrollRight} ${atEnd ? styles.tabScrollHidden : ""}`}
        onClick={() => scrollByDir(1)}
        aria-label="Scroll categories right"
        tabIndex={atEnd ? -1 : 0}
      >
        <ChevronMark dir="right" />
      </button>
    </div>
  );
};

// ── The voucher ──────────────────────────────────────────────────────────────
// The figure, the honest small print, and the code on its dashed chip with Copy
// beside it. The chip copies too: it is what a shopper reaches for first. The
// button stays the keyboard's way in, and its label carries the outcome:
// "Copied" with a tick, or (on a refusal) what to do with the selected code.
const Voucher = ({ coupon, copied, onCopy }) => {
  const codeRef = useRef(null);
  const mine = copied.code === coupon.code;
  const done = mine && copied.ok;
  const refused = mine && !copied.ok;
  const copy = () => onCopy(coupon.code, codeRef.current);

  return (
    <GlassCard as="article" glow="gold" padding="md" className={styles.voucher}>
      <p className={styles.voucherFigure}>
        <span className={styles.voucherValue}>{couponHeadline(coupon)}</span>
        <span className={styles.voucherOff}>off</span>
      </p>

      {coupon.description && <p className={styles.voucherDesc}>{coupon.description}</p>}

      {/* The small print — every row a condition checkout applies. */}
      <ul className={styles.voucherTerms}>
        {couponTerms(coupon).map((row) => (
          <li key={row}>{row}</li>
        ))}
      </ul>

      <div className={styles.voucherFoot}>
        {/* A pointer's shortcut to the button beside it, so it is not a tab
            stop of its own. */}
        <code
          ref={codeRef}
          className={`${styles.voucherCode} ${done ? styles.voucherCodeDone : ""}`}
          onClick={copy}
        >
          {coupon.code}
        </code>
        <button
          type="button"
          className={`${styles.copyBtn} ${done ? styles.copyBtnDone : ""} ${
            refused ? styles.copyBtnRefused : ""
          }`}
          onClick={copy}
          aria-label={`Copy coupon code ${coupon.code}`}
        >
          {/* Keyed on the copy, so a second click draws the tick again. */}
          {done ? <CheckMark key={copied.seq} /> : <CopyMark />}
          <span className={styles.copyLabel}>
            {done ? "Copied" : refused ? copied.hint : "Copy"}
          </span>
        </button>
      </div>
    </GlassCard>
  );
};

// ── The feature (Deal of the Day) ────────────────────────────────────────────
// The page's one large gesture: a 4:5 plate, the name in the display serif, the
// price cluster, and — only where the arithmetic supports it — the savings line.
// A feature the admin picked that carries no markdown simply prints its price.
//
// A PICK WITH NO PRICE YET SAYS SO. The admin can feature any active product,
// the ones still waiting on their MRP (`priceTBA`) included. Such a feature
// wears the storefront's "Price on launch" chip instead of a figure, and its
// button reads "Coming soon" and is disabled — exactly how the shared card in
// the wall below treats the same product. It used to print a price of 0.00
// over an Add to Cart that threw PRICE_TBA in buildCartItem and added nothing.
const DealFeature = ({ product, categoryName, onAddToCart, index, reduceMotion }) => {
  const { sellingPrice, originalPrice, discount } = getProductMinPrice(product);
  const saving = originalPrice - sellingPrice;
  const outOfStock = product.stock === 0;
  const comingSoon = !isPriceKnown(product);
  const unavailable = outOfStock || comingSoon;
  const [added, flashAdded] = useAddedFlash();

  const handleAdd = () => {
    if (unavailable) return;
    onAddToCart(product);
    flashAdded();
  };

  // "Coming soon" first, as on the shared card: a product with no price cannot
  // be bought whatever its stock says.
  const actionLabel = comingSoon
    ? "Coming soon"
    : outOfStock
    ? "Out of Stock"
    : added
    ? "Added ✓"
    : "Add to Cart";

  return (
    <motion.article
      className={`${styles.feature} ${unavailable ? styles.isUnavailable : ""}`}
      {...reveal(reduceMotion, { index })}
    >
      <div className={styles.featureMedia}>
        <Link to={productPath(product)} className={styles.plate} aria-label={product.name}>
          {/* Through `stageSrc`, like every other product plate: the WHOLE frame,
              sized for this box and padded to 4:5 on a ground sampled from the
              shot's own edges. The raw `images[0]` this used to render was the
              full multi-megapixel upload, and the plate then cut a 4:5 window
              out of it — the feature showed a slice of the pack at the cost of
              downloading all of it. */}
          <img
            src={stageSrc(product, { w: 900, ar: "4:5" }) || PLACEHOLDER_IMG}
            alt={product.name}
            loading="lazy"
            onError={onImageError}
          />
        </Link>
        {discount > 0 && (
          <span className={`sf-badge-discount ${styles.badge}`}>{discount}% off</span>
        )}
        {outOfStock && <span className={styles.stockTag}>Out of Stock</span>}
      </div>

      <div className={styles.featureBody}>
        {categoryName && <span className={styles.cardEyebrow}>{categoryName}</span>}
        <Link to={productPath(product)} className={styles.featureName}>
          {product.name}
        </Link>

        {/* No price yet: the shared chip, not a figure. `live={false}` because
            the chip arrives with its feature and never changes in place. */}
        {comingSoon ? (
          <Price product={product} size="md" live={false} />
        ) : (
          /* In the store's currency (Admin → Settings → General), like every
             other price on the page. Never `product.currency`: every product
             record carries a legacy "INR" there whatever the admin has chosen,
             and passing it pinned these figures to ₹ after a currency change. */
          <div className={styles.priceRow}>
            <span className={styles.price}>{formatCurrency(sellingPrice)}</span>
            {discount > 0 && (
              <>
                <span className={styles.compare}>{formatCurrency(originalPrice)}</span>
                <span className={styles.percentOff}>{discount}% off</span>
              </>
            )}
          </div>
        )}

        {/* Printed only where comparePrice genuinely exceeds the price paid. */}
        {saving > 0 && <p className={styles.savings}>You save {formatCurrency(saving)}</p>}
      </div>

      {/* Outside the body, so the growing body pushes it to the foot of the
          card and the three features line their buttons up whatever the names
          do to the stack above. */}
      <button
        type="button"
        className={`${styles.featureBtn} ${added ? styles.btnAdded : ""}`}
        onClick={handleAdd}
        disabled={unavailable}
      >
        {actionLabel}
      </button>
    </motion.article>
  );
};

// ── Skeletons ────────────────────────────────────────────────────────────────
// The silhouette of the thing that is coming, drawn on the shared `sf-skeleton`
// primitive — the surface breathing, not a grey block. The markdown wall's cell is
// `Skeleton variant="card"`, the shared card's own silhouette, so the grid does
// not shift when the products land; the voucher and the head are this page's.

const VoucherSkeleton = () => (
  <div className={styles.skelVoucher}>
    <div className={`sf-skeleton ${styles.skelFigure}`} />
    <div className={`sf-skeleton ${styles.skelLineWide}`} />
    <div className={`sf-skeleton ${styles.skelLineMid}`} />
    <div className={styles.skelRule} />
    <div className={`sf-skeleton ${styles.skelLineShort}`} />
    <div className={`sf-skeleton ${styles.skelLineShort}`} />
    <div className={`sf-skeleton ${styles.skelChip}`} />
  </div>
);

const HeadSkeleton = () => (
  <div className={styles.skelHead}>
    <div className={`sf-skeleton ${styles.skelHeadEyebrow}`} />
    <div className={`sf-skeleton ${styles.skelHeadTitle}`} />
    <div className={`sf-skeleton ${styles.skelHeadLine}`} />
  </div>
);

// ── Main Component ───────────────────────────────────────────────────────────

const SpecialOffers = () => {
  useSeo({
    title: "Offers",
    description: "Current offers across the LAMIKAA Naturals Black Rice range.",
  });

  const { addToCart } = useCart();
  const { toggleWishlist, isInWishlist } = useWishlist();
  const reduceMotion = useReducedMotion();
  // The whole page is admin-managed via this config (master toggle, hero,
  // timer, featured coupon/product selections).
  const { config, loading: configLoading } = useDealsConfig();
  const enabled = config.enabled !== false;

  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);
  const [coupons, setCoupons] = useState([]);
  const [loading, setLoading] = useState(true);
  // A dropped read is NOT "no offers": the page says so and offers the retry,
  // rather than telling a shopper the offers desk is quiet when it never
  // answered. (Prompt 31 — "a fetch error never masquerades as empty".)
  const [failed, setFailed] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  // { code, ok, hint, seq } — the last Copy. Drives the button's own label, the
  // chip AND the polite announcement, including the honest case where the
  // browser refused the write. `seq` counts copies, so a repeat redraws the tick.
  const [copied, setCopied] = useState(NOT_COPIED);
  const copyTimer = useRef(null);
  useEffect(() => () => clearTimeout(copyTimer.current), []);

  const countdown = useDealsCountdown(config.timer);

  // Fetch products (for deals), categories (for accurate tabs) and the real
  // coupons (so advertised codes match what checkout accepts) in one pass. Only
  // when the page is actually enabled — no point fetching for a hidden page.
  // Bumped by "Try again" to re-run the effect below with the same guards.
  const [reloadKey, setReloadKey] = useState(0);
  const retry = useCallback(() => setReloadKey((n) => n + 1), []);

  useEffect(() => {
    if (!enabled) {
      setLoading(false);
      return undefined;
    }
    let cancelled = false;
    const fetchData = async () => {
      try {
        setLoading(true);
        setFailed(false);
        const [productsData, categoriesData, couponsData] = await Promise.all([
          apiService.products.getAll(),
          apiService.categories.getAll(),
          apiService.coupons.getActive(),
        ]);
        if (cancelled) return;
        setProducts(Array.isArray(productsData) ? productsData : []);
        setCategories(Array.isArray(categoriesData) ? categoriesData : []);
        setCoupons(Array.isArray(couponsData) ? couponsData : []);
      } catch (error) {
        console.error("Error fetching offers data:", error);
        if (cancelled) return;
        setProducts([]);
        setCategories([]);
        setCoupons([]);
        setFailed(true);
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    fetchData();
    return () => {
      cancelled = true;
    };
  }, [enabled, reloadKey]);

  // Coupons to advertise: the admin's ordered selection (kept to valid ones), or
  // — when nothing is selected — every valid active coupon (automatic).
  const featuredCoupons = useMemo(() => {
    const valid = coupons.filter((c) => isCouponValid(c));
    if (config.featuredCouponIds?.length) {
      return pickByIds(valid, config.featuredCouponIds);
    }
    return valid;
  }, [coupons, config.featuredCouponIds]);

  // Map of categoryId → name; products carry a numeric categoryId only.
  const categoryMap = useMemo(() => {
    const map = {};
    categories.forEach((c) => { map[c.id] = c.name; });
    return map;
  }, [categories]);

  // Discounted products, highest discount first — the automatic deal pool.
  const discountedProducts = useMemo(() => {
    return products
      .filter((p) => getProductMaxDiscount(p) > 0)
      .sort((a, b) => getProductMaxDiscount(b) - getProductMaxDiscount(a));
  }, [products]);

  // Deal of the Day: the admin's ordered picks, else the top 3 by discount.
  const dealOfTheDay = useMemo(() => {
    if (config.dealOfTheDayIds?.length) return pickByIds(products, config.dealOfTheDayIds);
    return discountedProducts.slice(0, 3);
  }, [products, discountedProducts, config.dealOfTheDayIds]);

  // Deals grid: the admin's ordered picks, else every discounted product.
  const gridProducts = useMemo(() => {
    if (config.featuredProductIds?.length) return pickByIds(products, config.featuredProductIds);
    return discountedProducts;
  }, [products, discountedProducts, config.featuredProductIds]);

  // Category tabs = real categories represented in the grid, in catalogue order.
  const dealCategories = useMemo(() => {
    const ids = new Set(gridProducts.map((p) => p.categoryId).filter((id) => id != null));
    return categories.filter((c) => ids.has(c.id));
  }, [gridProducts, categories]);

  // Filtered by active tab (tab value is a categoryId, or "all").
  const filteredProducts = useMemo(() => {
    if (activeTab === "all") return gridProducts;
    return gridProducts.filter((p) => p.categoryId === activeTab);
  }, [gridProducts, activeTab]);

  // If the active tab's category drops out of the deal set, fall back to "all".
  useEffect(() => {
    if (activeTab !== "all" && !dealCategories.some((c) => c.id === activeTab)) {
      setActiveTab("all");
    }
  }, [dealCategories, activeTab]);

  // Handlers
  // Called straight from the click: the clipboard write needs that activation.
  const handleCopyCode = useCallback(async (code, codeEl) => {
    const ok = await copyToClipboard(code);
    // Refused: hand the code over instead, selected and ready to copy.
    if (!ok) selectContents(codeEl);
    const hint = ok ? "" : manualCopyHint();
    setCopied((prev) => ({ code, ok, hint, seq: prev.seq + 1 }));
    clearTimeout(copyTimer.current);
    // The instruction stays up long enough to be read and followed.
    copyTimer.current = setTimeout(
      () => setCopied((prev) => ({ ...NOT_COPIED, seq: prev.seq })),
      ok ? 2400 : 6000
    );
  }, []);

  const handleAddToCart = useCallback(
    // buildCartItem produces the same id scheme (and default variant/price) the
    // product page uses, so offer adds merge with PDP adds instead of duplicating.
    (product) => addToCart(buildCartItem(product), 1),
    [addToCart]
  );

  // The shared card has already called buildCartItem by the time it calls back —
  // it hands over a finished cart line, not a product.
  const handleAddCartItem = useCallback(
    (cartItem) => addToCart(cartItem, 1),
    [addToCart]
  );

  const handleToggleWishlist = useCallback(
    (product) => {
      toggleWishlist(product);
    },
    [toggleWishlist]
  );

  // Spoken once per copy — never once per tick of the clock.
  const copyAnnouncement = copied.code
    ? copied.ok
      ? `Code ${copied.code} copied to your clipboard.`
      : `Could not copy ${copied.code} automatically. The code is selected, ready for you to copy.`
    : "";

  // ── Master toggle: page hidden ─────────────────────────────────────────────
  // While the config is still loading we show the head's own silhouette so a
  // disabled page never flashes its content first.
  if (configLoading) {
    return (
      <div className={styles.page}>
        <div className={styles.container}>
          <HeadSkeleton />
        </div>
      </div>
    );
  }

  // The seed ships `dealsConfig.enabled: false`, so this is what /special-offers
  // shows out of the box — and it is the page's <h1>, not a note inside one.
  if (!enabled) {
    return (
      <div className={styles.page}>
        <div className={`${styles.container} ${styles.stateFrame}`}>
          <EmptyState
            eyebrow="Offers"
            title="No offers right now"
            titleAs="h1"
            text="The offers desk is quiet for the moment. When the next markdowns are ready they will be posted here — the full collection stays open in the meantime."
            icon="mdi:tag-off-outline"
            actions={<Button to={ROUTES.SHOP}>Browse the collection</Button>}
          />
        </div>
      </div>
    );
  }

  const showCountdown = config.timer?.enabled !== false && countdown.show;
  const timerEnded = config.timer?.enabled !== false && countdown.ended;
  const nothingToShow =
    !loading && !failed && gridProducts.length === 0 && dealOfTheDay.length === 0;

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className={styles.page}>
      {/* One polite region, for the copy confirmations. The countdown is
          deliberately NOT live — a per-second announcement is unusable. */}
      <p className={styles.srOnly} role="status" aria-live="polite">
        {copyAnnouncement}
      </p>

      {/* ── 1. The opening band ───────────────────────────────────────────── */}
      <header className={styles.band}>
        <div className={styles.container}>
          <div className={styles.bandInner}>
            {config.hero?.tag && <p className={styles.eyebrow}>{config.hero.tag}</p>}
            <h1 className={styles.title}>{config.hero?.title || "Special Offers & Deals"}</h1>
            {config.hero?.subtitle && <p className={styles.lede}>{config.hero.subtitle}</p>}

            {showCountdown ? (
              <CountdownLine parts={countdown.parts} label="Ends in" />
            ) : timerEnded ? (
              <p className={styles.ended}>
                This offer window has closed. New markdowns are being prepared.
              </p>
            ) : null}
          </div>
        </div>
      </header>

      <div className={styles.container}>
        {/* ── 2. The vouchers ────────────────────────────────────────────── */}
        <section className={styles.section} aria-labelledby="offers-vouchers">
          <div className={styles.sectionHead}>
            <div className={styles.sectionHeadText}>
              <p className={styles.eyebrow}>Vouchers</p>
              <h2 id="offers-vouchers" className={styles.sectionTitle}>
                Codes You Can Use
              </h2>
              <p className={styles.sectionLede}>
                Copy a code and apply it in the cart or at checkout. Every code listed here is
                live in our system — nothing is printed for show.
              </p>
            </div>
          </div>

          {loading ? (
            <div className={styles.voucherGrid}>
              {Array.from({ length: 3 }, (_, i) => (
                <VoucherSkeleton key={i} />
              ))}
            </div>
          ) : failed ? (
            <ErrorState
              className={styles.state}
              text="We couldn't load the offers. Nothing was changed — no code has been applied to your cart."
              onRetry={retry}
              actions={
                <Button variant="ghost" to={ROUTES.SHOP}>
                  Browse the collection
                </Button>
              }
            />
          ) : featuredCoupons.length > 0 ? (
            <div className={styles.voucherGrid}>
              {featuredCoupons.map((coupon) => (
                <Voucher
                  key={coupon.id ?? coupon.code}
                  coupon={coupon}
                  copied={copied}
                  onCopy={handleCopyCode}
                />
              ))}
            </div>
          ) : (
            /* Says nothing about the markdowns below — this note also shows on a
               page where nothing is reduced either. */
            <p className={styles.quietNote}>
              No codes are running at the moment — the prices shown are the prices you pay.
            </p>
          )}
        </section>

        {/* ── 3. The chosen (Deal of the Day) ────────────────────────────── */}
        {!loading && !failed && dealOfTheDay.length > 0 && (
          <section className={styles.section} aria-labelledby="offers-chosen">
            <div className={styles.sectionHead}>
              <div className={styles.sectionHeadText}>
                <p className={styles.eyebrow}>Chosen Today</p>
                <h2 id="offers-chosen" className={styles.sectionTitle}>
                  Deal of the Day
                </h2>
                <p className={styles.sectionLede}>
                  Put forward by the studio for this window, at the prices shown.
                </p>
              </div>
              {showCountdown && (
                <div className={styles.sectionHeadAside}>
                  <CountdownLine
                    parts={countdown.parts}
                    label="Ends in"
                    className={styles.countdownChip}
                  />
                </div>
              )}
            </div>

            <div className={styles.featureGrid}>
              {dealOfTheDay.map((product, idx) => (
                <DealFeature
                  key={product.id}
                  product={product}
                  categoryName={categoryMap[product.categoryId]}
                  onAddToCart={handleAddToCart}
                  index={idx}
                  reduceMotion={reduceMotion}
                />
              ))}
            </div>
          </section>
        )}

        {/* ── 4. The markdowns ───────────────────────────────────────────── */}
        {!loading && !failed && gridProducts.length > 0 && (
          <section className={styles.section} aria-labelledby="offers-markdowns">
            <div className={styles.sectionHead}>
              <div className={styles.sectionHeadText}>
                <p className={styles.eyebrow}>The Markdowns</p>
                <h2 id="offers-markdowns" className={styles.sectionTitle}>
                  {dealCategories.length > 0 ? "Reduced by Category" : "Reduced Right Now"}
                </h2>
                <p className={styles.sectionLede} aria-live="polite">
                  {filteredProducts.length}{" "}
                  {filteredProducts.length === 1 ? "piece" : "pieces"} on this list
                  {activeTab !== "all" && categoryMap[activeTab]
                    ? ` in ${categoryMap[activeTab]}`
                    : ""}
                  .
                </p>
              </div>
            </div>

            {dealCategories.length > 0 && (
              <CategoryTabs
                categories={dealCategories}
                activeTab={activeTab}
                onChange={setActiveTab}
              />
            )}

            {/* The shared card, in a motion wrapper: the card itself is a plain
                component, so the reveal and the exit (when a tab filters a piece
                out) belong to the cell around it. */}
            <div className={styles.cardGrid}>
              <AnimatePresence mode="popLayout">
                {filteredProducts.map((product, index) => (
                  <motion.div
                    key={product.id}
                    className={styles.cardCell}
                    layout
                    {...reveal(reduceMotion, { index })}
                    exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 8 }}
                  >
                    <ProductCard
                      product={product}
                      onAddToCart={handleAddCartItem}
                      onToggleWishlist={handleToggleWishlist}
                      isWishlisted={isInWishlist(product.id)}
                    />
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>
          </section>
        )}

        {/* ── Loading: the wall's silhouette ─────────────────────────────── */}
        {loading && (
          <section className={styles.section}>
            <div className={styles.cardGrid}>
              {Array.from({ length: 8 }, (_, i) => (
                <Skeleton key={i} variant="card" />
              ))}
            </div>
          </section>
        )}

        {/* ── Nothing reduced ────────────────────────────────────────────── */}
        {nothingToShow && (
          <section className={styles.section}>
            <EmptyState
              className={styles.state}
              eyebrow="The markdowns"
              title="Nothing is reduced today"
              text="No piece in the catalogue is currently marked below its original price. Rather than pad this page, we would rather show you the whole collection."
              icon="mdi:tag-off-outline"
              actions={<Button to={ROUTES.SHOP}>Browse the collection</Button>}
            />
          </section>
        )}
      </div>
    </div>
  );
};

export default SpecialOffers;
