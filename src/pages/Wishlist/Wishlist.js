import React, { useEffect, useMemo, useState } from "react";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { useWishlist } from "../../context/WishlistContext";
import { useCart } from "../../hooks/useCart";
import { useAuth } from "../../hooks/useAuth";
import apiService from "../../services/api";
import { ProductCard, RelatedProducts } from "../../components/storefront";
import { Button, EmptyState, GlassCard, SectionHeading } from "../../components/ui";
import {
  getProductMinPrice,
  getDefaultCartVariant,
  buildCartItem,
  productFlags,
} from "../../utils/helpers";
import { isPriceKnown } from "../../utils/product";
import { DURATION, RISE, staggerDelay, t, tween } from "../../theme/motion";
import { ROUTES } from "../../utils/constants";
import useSeo from "../../hooks/useSeo";
import styles from "./Wishlist.module.css";

// =============================================================================
// WISHLIST — the things you saved
// =============================================================================
// A private gallery rather than an account screen: an eyebrow, a serif title
// and one honest line of counts; a glass invitation band for guests; one glass
// rule carrying Clear all and Sort; then nothing but the products, each with a
// full-width secondary pill beneath it.
//
// WHAT DID NOT CHANGE (and must not)
//   • The `useWishlist` surface and the guest→login sync are owned entirely by
//     WishlistContext. A guest's wishlist is a REAL wishlist — it works
//     completely on this device and merges into the account on login — so the
//     band here informs and invites; it never gates the page.
//   • Move to cart is still `addToCart(buildCartItem(...))` followed by a
//     SILENT remove, so the "Added to Cart" toast is not immediately replaced
//     by a "Removed" one.
//   • Clear all calls the context's own confirmed clear (it raises the dialog);
//     this page only offers the way in.
//   • The five sort options keep their values and their comparators, and the
//     rail is still seeded from the newest saved product (getRelated, falling
//     back to getFeatured) and deduped against everything already saved.
//   • Cards deep-link through the stored `slug` because ProductCard is used
//     exactly as the catalogue uses it — `{...item, id: item.productId}` —
//     with one addition: the merchant's CURRENT flags from the catalogue are
//     laid over the saved snapshot (see "The merchant's flags as they are NOW").
//
// THEMING
//   Tokens only. Every colour resolves through `--sf-*`, declared once in
//   `:root`. One theme, one stylesheet.
// =============================================================================

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const SORT_OPTIONS = [
  { value: "dateDesc", label: "Recently saved" },
  { value: "dateAsc", label: "Oldest first" },
  { value: "priceLow", label: "Price: low to high" },
  { value: "priceHigh", label: "Price: high to low" },
  { value: "ratingHigh", label: "Highest rated" },
];

// How many "You may also like" cards to show in the rail.
const REC_LIMIT = 10;

/**
 * A saved row as its card renders it: the snapshot, under the product's id
 * (a row keeps it as `productId`), with the catalogue's CURRENT flags laid over
 * the ones it was saved with when the catalogue still lists the product. See
 * "The merchant's flags as they are NOW" in the component. Exported for the
 * unit test.
 *
 * @param {object} item                        a wishlist row (a snapshot)
 * @param {Map<string, object>} [liveFlags]    product id -> productFlags(product)
 * @returns {object}
 */
export const savedCardProduct = (item, liveFlags) => ({
  ...item,
  ...liveFlags?.get(String(item.productId)),
  id: item.productId,
});

// How long a product is left fading before its cell is dropped. The timers below
// and the exit animation are deliberately the same number. This is BEHAVIOUR
// (it gates when the item actually leaves the list), not a motion value, so it
// stays a literal rather than moving onto the shared duration tiers.
const REMOVAL_MS = 300;

// ---------------------------------------------------------------------------
// Marks — hairline line art in the house drawing style
// ---------------------------------------------------------------------------
const BookmarkMark = () => (
  <svg className={styles.guestBandMark} width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" />
  </svg>
);

const ClearMark = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <line x1="5" y1="5" x2="19" y2="19" />
    <line x1="19" y1="5" x2="5" y2="19" />
  </svg>
);

const CartMark = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="9.5" cy="20" r="1.25" />
    <circle cx="18" cy="20" r="1.25" />
    <path d="M2.5 3h3l2.4 11.2a1.6 1.6 0 0 0 1.6 1.3h7.8a1.6 1.6 0 0 0 1.6-1.3L21 6.5H6" />
  </svg>
);

// ---------------------------------------------------------------------------
// Skeleton cell — the card's silhouette on the shared `sf-skeleton` primitive.
// `withAction` adds the Move-to-cart line so the loading grid stands as tall as
// the real one; the rail's cells carry no such button.
// ---------------------------------------------------------------------------
const SkeletonCell = ({ withAction = false }) => (
  <div className={styles.skelCell} aria-hidden="true">
    <div className={`sf-skeleton ${styles.skelMedia}`} />
    <div className={styles.skelBody}>
      <div className={`sf-skeleton ${styles.skelBrand}`} />
      <div className={`sf-skeleton ${styles.skelName}`} />
      <div className={`sf-skeleton ${styles.skelStars}`} />
      <div className={`sf-skeleton ${styles.skelPrice}`} />
    </div>
    {withAction && <div className={`sf-skeleton ${styles.skelAction}`} />}
  </div>
);

// ---------------------------------------------------------------------------
// Main Component
// ---------------------------------------------------------------------------
const Wishlist = () => {
  useSeo({
    title: "Your wishlist",
    description: "The LAMIKAA Naturals products you have saved for later.",
    // A signed-in visitor's own list — never an index entry.
    noindex: true,
  });

  const shouldReduceMotion = useReducedMotion();
  const {
    wishlistItems,
    isLoading,
    removeFromWishlist,
    clearWishlist,
    toggleWishlist,
    isInWishlist,
  } = useWishlist();
  const { addToCart } = useCart();
  const { user, isLoading: authLoading, openAuthModal } = useAuth();

  const [sortBy, setSortBy] = useState("dateDesc");
  const [removingId, setRemovingId] = useState(null);

  // ── "You may also like" rail — REAL related/featured products only ────────
  const [recs, setRecs] = useState([]);
  const [recsLoading, setRecsLoading] = useState(true);

  // Seed the rail with the most recently saved item; fall back to featured when
  // the wishlist is empty (or related resolves to nothing). Memoised so the
  // fetch effect only re-runs when the seed product actually changes.
  const recSeedId = useMemo(() => {
    if (!wishlistItems.length) return null;
    return [...wishlistItems].sort(
      (a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0)
    )[0].productId;
  }, [wishlistItems]);

  // Set of product ids already saved, so recommendations never duplicate the grid.
  const wishlistIdSet = useMemo(
    () => new Set(wishlistItems.map((item) => String(item.productId))),
    [wishlistItems]
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setRecsLoading(true);
      try {
        const seed = wishlistItems.find(
          (item) => item.productId === recSeedId
        );
        // Over-fetch a little so dedup against the wishlist still leaves a full rail.
        const fetchLimit = REC_LIMIT + wishlistIdSet.size + 2;
        let list = [];
        if (seed) {
          // getRelated keys off product.id; wishlist rows store it as productId.
          list = await apiService.products.getRelated(
            { ...seed, id: seed.productId },
            fetchLimit
          );
        }
        if (!Array.isArray(list) || list.length === 0) {
          list = await apiService.products.getFeatured(fetchLimit);
        }
        const deduped = (Array.isArray(list) ? list : [])
          .filter((p) => p && !wishlistIdSet.has(String(p.id)))
          .slice(0, REC_LIMIT);
        if (!cancelled) setRecs(deduped);
      } catch (error) {
        console.error("Error loading recommendations:", error);
        if (!cancelled) setRecs([]);
      } finally {
        if (!cancelled) setRecsLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // recSeedId + wishlistIdSet capture every change that affects the rail.
  }, [recSeedId, wishlistIdSet, wishlistItems]);

  // ── The merchant's flags as they are NOW ──────────────────────────────────
  // A wishlist row is a snapshot of the product taken when it was saved — a
  // guest's lives in this browser, and in mock mode it is a row in db.json — so
  // its Featured / New / Trending / Hot are whatever the merchant had switched
  // on THEN, and a row saved before the snapshot carried Featured and New has
  // neither. The card's marks should be the merchant's current switches, so the
  // live catalogue's flags are laid over each row by product id. ONLY the flags:
  // price, stock and the rest keep the snapshot's existing rules. Until the
  // catalogue answers (or if it never does) a row shows the flags it was saved
  // with; a product the catalogue no longer lists keeps them too.
  const [liveFlags, setLiveFlags] = useState(() => new Map());
  const hasItems = wishlistItems.length > 0;
  useEffect(() => {
    if (!hasItems) return undefined;
    let cancelled = false;
    apiService.products
      .getAll()
      .then((catalogue) => {
        if (cancelled || !Array.isArray(catalogue)) return;
        setLiveFlags(
          new Map(catalogue.map((product) => [String(product.id), productFlags(product)]))
        );
      })
      // The snapshot's own flags are the fallback; a failed read is not worth
      // a message on a page that still works without it.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [hasItems]);

  const getSortedItems = () => {
    const items = [...wishlistItems];
    switch (sortBy) {
      case "dateAsc":
        return items.sort((a, b) => new Date(a.addedAt || 0) - new Date(b.addedAt || 0));
      case "dateDesc":
        return items.sort((a, b) => new Date(b.addedAt || 0) - new Date(a.addedAt || 0));
      case "priceLow":
        return items.sort(
          (a, b) => getProductMinPrice(a).sellingPrice - getProductMinPrice(b).sellingPrice
        );
      case "priceHigh":
        return items.sort(
          (a, b) => getProductMinPrice(b).sellingPrice - getProductMinPrice(a).sellingPrice
        );
      case "ratingHigh":
        return items.sort((a, b) => (b.rating || 0) - (a.rating || 0));
      default:
        return items;
    }
  };

  // Filled-heart toggle on the card removes the item. The brief delay lets the
  // card's exit animation play before the row leaves the wishlist.
  const handleHeartRemove = (productId) => {
    setRemovingId(productId);
    setTimeout(() => {
      removeFromWishlist(productId);
      setRemovingId(null);
    }, REMOVAL_MS);
  };

  // Add to cart WITHOUT removing from the wishlist. Same normalized line shape
  // as card/PDP quick-adds (same default variant + id scheme) so it merges into
  // the existing cart line. The wishlist row's product id lives in `productId`.
  //
  // THE GUARD IS NOT DECORATION. `buildCartItem` THROWS PRICE_TBA for a product
  // with no committed price — that is the guardrail that stops a ₹0 line
  // checking out — and five of the eight products ship that way. The card above
  // this button has always known (its own Add reads "Coming soon" and is
  // disabled); this button did not, so clicking it on a saved unpriced product
  // threw out of the click handler: nothing added, no toast, nothing said.
  const handleAddToCart = (item) => {
    if (!isPriceKnown(item)) return false;
    addToCart(buildCartItem({ ...item, id: item.productId }), 1);
    return true;
  };

  // Move to cart: add, then silently remove from the wishlist (keeps the
  // "Added to Cart" toast on screen instead of replacing it with a "Removed" one).
  // A row that could not be added stays saved — moving it to a cart it never
  // reached would lose it.
  const handleMoveToCart = (e, item) => {
    e.stopPropagation();
    if (!handleAddToCart(item)) return;
    setRemovingId(item.productId);
    setTimeout(() => {
      removeFromWishlist(item.productId, { silent: true });
      setRemovingId(null);
    }, REMOVAL_MS);
  };

  const sortedItems = getSortedItems();
  const count = wishlistItems.length;

  // The head is the same object in every state — eyebrow, the page's one <h1>,
  // and a single line of real counts underneath it.
  const renderHead = (note) => (
    <SectionHeading
      as="h1"
      eyebrow="Wishlist"
      title="Your wishlist"
      lede={note}
      className={styles.head}
    />
  );

  // Guests keep a fully working wishlist (saved on this device) — the same open
  // access as the heart toggles on cards/PDP. This band is the single login
  // entry point and opens the global AuthModal (there is no /login route); on
  // login the local items merge into the account's wishlist. Hidden while the
  // session restore is pending so it doesn't flash on reload.
  const guestBand = !user && !authLoading && (
    <GlassCard padding="md" className={styles.guestBand}>
      <BookmarkMark />
      <p className={styles.guestBandText}>
        <span className={styles.guestBandLead}>
          Sign in to keep your wishlist.
        </span>
        <span className={styles.guestBandNote}>
          These are saved on this device. Signing in keeps them with your
          account, on every screen you open.
        </span>
      </p>
      <Button
        variant="secondary"
        size="sm"
        className={styles.guestBandBtn}
        onClick={() => openAuthModal("login")}
      >
        Sign in
      </Button>
    </GlassCard>
  );

  // "You may also like" — a curated rail of REAL products. Skeletons on the
  // shared primitive while it resolves; RelatedProducts (which renders nothing
  // for an empty set) once it has. Never filler.
  const recommendations = recsLoading ? (
    <section className={styles.recsSkeleton} aria-label="You may also like">
      <h2 className={styles.recsSkeletonTitle}>You may also like</h2>
      <div className={styles.recsSkeletonRail}>
        {Array.from({ length: 5 }).map((_, i) => (
          <SkeletonCell key={i} />
        ))}
      </div>
    </section>
  ) : (
    <RelatedProducts
      title="You may also like"
      products={recs}
      onAddToCart={(cartItem) => addToCart(cartItem)}
      onToggleWishlist={(p) => toggleWishlist(p)}
      isInWishlist={isInWishlist}
    />
  );

  // ── Loading — the head, then the grid's own silhouette ────────────────────
  if (isLoading) {
    return (
      <div className={styles.page}>
        <section className="sf-section">
          <div className="sf-container">
            {renderHead("Gathering what you saved…")}
            <div className={styles.grid}>
              {Array.from({ length: 8 }).map((_, i) => (
                <SkeletonCell key={i} withAction />
              ))}
            </div>
          </div>
        </section>
      </div>
    );
  }

  // ── Empty — one card, one way forward, and the rail still offers a way in ──
  if (!wishlistItems || wishlistItems.length === 0) {
    return (
      <div className={styles.page}>
        <section className="sf-section">
          <div className="sf-container">
            {renderHead("Nothing saved yet.")}
            {guestBand}
            <EmptyState
              className={styles.state}
              title="Your wishlist is empty"
              titleAs="h2"
              text="Tap the heart on anything and it waits for you here — the formula, the size and the price, held until you are ready."
              icon="mdi:heart-outline"
              actions={<Button to={ROUTES.SHOP}>Explore the range</Button>}
            />

            {recommendations}
          </div>
        </section>
      </div>
    );
  }

  // ── The wishlist ──────────────────────────────────────────────────────────
  return (
    <div className={styles.page}>
      <section className="sf-section">
        <div className="sf-container">
          {renderHead(
            <>
              <strong>{count}</strong> {count === 1 ? "product" : "products"} saved.
            </>
          )}
          {guestBand}

          {/* One glass rule, two controls. */}
          <div className={`sf-glass ${styles.toolbar}`}>
            <button
              type="button"
              className={styles.clearBtn}
              onClick={clearWishlist}
            >
              <ClearMark />
              <span className={styles.clearBtnText}>Clear all</span>
            </button>

            <div className={styles.sortField}>
              <label htmlFor="wishlist-sort" className={styles.sortLabelText}>
                Sort
              </label>
              <span className={styles.selectWrap}>
                <select
                  id="wishlist-sort"
                  className={styles.sortSelect}
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  {SORT_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </span>
            </div>
          </div>

          {/* The wall — the shared ProductCard, so a saved product looks exactly
              as it did in the catalogue, plus this page's own quiet action. */}
          <div className={styles.grid}>
            <AnimatePresence mode="popLayout">
              {sortedItems.map((item, index) => {
                // Stock of what "Move to cart" would add: the default (cheapest)
                // variant when the product has variants, else the product itself.
                // Unknown stock (older saved rows) is treated as in-stock.
                const defaultVariant = getDefaultCartVariant(item);
                const stockValue = defaultVariant ? defaultVariant.stock : item.stock;
                const inStock =
                  stockValue == null || stockValue === "" || Number(stockValue) > 0;
                // The same two reasons a product cannot be added anywhere else
                // on the storefront, in the same order and the same words as
                // ProductCard's own button: no committed price first, then stock.
                const comingSoon = !isPriceKnown(item);
                const isRemoving = removingId === item.productId;

                return (
                  <motion.div
                    key={item.productId}
                    className={`${styles.cell} ${isRemoving ? styles.cardRemoving : ""}`}
                    layout
                    initial={
                      shouldReduceMotion ? false : { opacity: 0, y: RISE.reveal }
                    }
                    // The removal fade is the SAME animation as the entrance, run
                    // backwards: the card dims in place for REMOVAL_MS while the
                    // timer above waits, then AnimatePresence closes the gap.
                    animate={{
                      opacity: isRemoving ? 0 : 1,
                      y: isRemoving && !shouldReduceMotion ? RISE.micro : 0,
                    }}
                    exit={
                      shouldReduceMotion
                        ? { opacity: 0 }
                        : { opacity: 0, y: RISE.micro }
                    }
                    transition={
                      isRemoving
                        ? // REMOVAL_MS is behaviour, not a motion tier: the fade
                          // has to end exactly when the timer drops the row.
                          {
                            ...tween(shouldReduceMotion ? 0 : REMOVAL_MS / 1000),
                          }
                        : {
                            ...t(shouldReduceMotion, DURATION.slow),
                            delay: shouldReduceMotion ? 0 : staggerDelay(index),
                          }
                    }
                  >
                    <ProductCard
                      product={savedCardProduct(item, liveFlags)}
                      onAddToCart={(cartItem) => addToCart(cartItem)}
                      onToggleWishlist={() => handleHeartRemove(item.productId)}
                      isWishlisted
                    />
                    {/* Per-item Move to cart (add + silent remove). */}
                    <Button
                      variant="secondary"
                      block
                      className={styles.moveBtn}
                      onClick={(e) => handleMoveToCart(e, item)}
                      disabled={comingSoon || !inStock}
                      icon={<CartMark />}
                    >
                      {comingSoon
                        ? "Coming soon"
                        : !inStock
                        ? "Out of stock"
                        : "Move to cart"}
                    </Button>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {recommendations}
        </div>
      </section>
    </div>
  );
};

export default Wishlist;
