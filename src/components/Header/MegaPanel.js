import React, { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { motion, useReducedMotion } from "framer-motion";
import apiService from "../../services/api";
import {
  categoryPath,
  concernPath,
  getShopMenuTree,
  ritualPath,
} from "../../utils/categories";
import {
  categoryPictureUrl,
  firstProductForCategory,
  productsForCategoryTree,
} from "../../utils/catalogue";
import { productPath } from "../../utils/helpers";
import { productAlt, primaryImage, primaryImageUrl } from "../../utils/product";
import { ROUTES } from "../../utils/constants";
import { Button, Chip, CloudinaryImage, GlassCard, Price } from "../ui";
import { sheet, t, DURATION } from "../../theme/motion";
import styles from "./MegaPanel.module.css";

// =============================================================================
// MegaPanel — the Shop menu, opened from the header's "Shop" trigger
// =============================================================================
//
// Three columns under one hairline: the seven CATEGORIES each with its own
// picture, the eleven CONCERNS as chips, and one FEATURED product on a glow
// card. Everything is data — categories, concerns, products and rituals all
// come from the API the admin writes — so the panel changes when the catalogue
// does and never when this file does.
//
// THE CATEGORY THUMBNAIL IS THE CATEGORY'S OWN PICTURE. `categoryPictureUrl()`
// reads the "Card image" the admin set on the category and only falls back to
// the first product's cover when the category has none — so editing a category
// image in the admin is visible here, which it was not while this panel looked
// exclusively at products. The rule is shared with the mobile drawer and the
// home rail (utils/catalogue.js), so all three agree at every width.
//
// WHERE IT LIVES IN THE DOM. Rendered INSIDE the Shop <li>, positioned against
// the sticky <header> (`top: 100%`, full width). That placement is the whole
// keyboard story: the panel's links follow their trigger in the tab order, so
// Tab walks categories -> concerns -> featured and Shift+Tab from the first
// link lands back on the Shop button with no JS holding the ring together. A
// sibling of the <ul> would have been visually identical and eight links away
// from the keyboard.
//
// THE DATA IS FETCHED ONCE AND KEPT. `loadMegaPanelData()` is a module-level
// promise, the same shape as SearchModal's `loadSearchData` — the panel opens
// and closes on every hover, and re-fetching four collections each time would
// be four round trips for a menu the visitor is skimming. A failed load clears
// the promise so the next open retries.
//
// …BUT IT IS DROPPED WHEN THE TAB COMES BACK. An owner editing the catalogue
// works in two tabs, and a cache that only expired on a hard reload meant a
// renamed category or a new category image sat invisible behind the Shop
// trigger for the rest of the session. Returning to the storefront clears the
// cache, so the next open reads the catalogue again — the same freshness rule
// SidebarMenu applies to the drawer's copy of the same two collections.
//
// HEADER OWNS THAT LISTENER, NOT THIS FILE. This component is mounted only
// WHILE the panel is open (`{megaOpen && <MegaPanel/>}`), and the visitor who
// comes back from the admin has the menu shut — so a focus listener here would
// be unmounted at exactly the moment it was needed. Header.js is on every
// storefront route and clears the cache there; the listener kept below only
// repaints a panel that happens to be OPEN when focus returns.
//
// TABLET (769-1024) NEVER RENDERS THIS. The header collapses into the hamburger
// there, so the panel has no trigger; Header.js gates it on a media query
// rather than this file hiding itself with CSS.
// =============================================================================

let megaDataCache = null;
let megaDataPromise = null;

/**
 * Categories, concerns, hero products and rituals, once.
 *
 * Every read is one of the four the storefront already has: none of them writes
 * and none of them is admin-only. `Promise.all` rather than four awaits because
 * they are independent, and the panel wants the whole grid or nothing — a
 * half-drawn menu reads as broken.
 */
export const loadMegaPanelData = () => {
  if (megaDataCache) return Promise.resolve(megaDataCache);
  if (!megaDataPromise) {
    megaDataPromise = Promise.all([
      apiService.categories.getAll(),
      apiService.concerns.getAll(),
      apiService.products.getHeroProducts(),
      apiService.rituals.getAll(),
    ])
      .then(([categories, concerns, products, rituals]) => {
        megaDataCache = {
          categories: Array.isArray(categories) ? categories : [],
          concerns: Array.isArray(concerns) ? concerns : [],
          products: Array.isArray(products) ? products : [],
          rituals: Array.isArray(rituals) ? rituals : [],
        };
        return megaDataCache;
      })
      .catch((err) => {
        megaDataPromise = null; // allow a retry on the next open
        throw err;
      });
  }
  return megaDataPromise;
};

/**
 * Forget the catalogue so the next `loadMegaPanelData()` goes to the network.
 *
 * Header.js calls this on every window focus — it is the surface that is always
 * mounted, and therefore the only one that can notice the admin changed
 * something while this panel was closed.
 */
export const clearMegaPanelCache = () => {
  megaDataCache = null;
  megaDataPromise = null;
};

const MegaPanel = ({ id = "mega-panel", onNavigate }) => {
  const reduce = useReducedMotion();
  // Marks the row or pill for the page the visitor is already on, the same
  // `aria-current` the mobile drawer sets on its rows.
  const { pathname } = useLocation();
  const currentFor = (to) => (pathname === to ? "page" : undefined);
  const [data, setData] = useState(megaDataCache);
  const [failed, setFailed] = useState(false);

  // `sheet()` carries the shape (fade + a 16px rise) and reduced motion; the
  // durations are re-tiered to the panel's own budget — 320ms in, 160ms out.
  // Slower in than out is the house rule that makes a sheet feel PLACED.
  const motionProps = useMemo(() => {
    const base = sheet(reduce);
    return {
      ...base,
      animate: { ...base.animate, transition: t(reduce, DURATION.base) },
      exit: { ...base.exit, transition: t(reduce, DURATION.fast) },
    };
  }, [reduce]);

  useEffect(() => {
    let active = true;

    const load = () =>
      loadMegaPanelData()
        .then((loaded) => {
          if (!active) return;
          setData(loaded);
          setFailed(false);
        })
        .catch(() => {
          if (active) setFailed(true);
        });

    load();

    // Focus returned while the panel is OPEN — repaint it against the current
    // catalogue rather than leaving a stale grid on screen. The closed-panel
    // case (the common one) is Header's, which clears the same cache so the
    // next open refetches; both clearing is harmless, the second is a no-op.
    const onFocus = () => {
      clearMegaPanelCache();
      load();
    };
    window.addEventListener("focus", onFocus);

    return () => {
      active = false;
      window.removeEventListener("focus", onFocus);
    };
  }, []);

  const concerns = data?.concerns || [];
  const products = data?.products || [];
  const rituals = data?.rituals || [];

  // One pass over the hero-ordered catalogue per category: the picture for its
  // row and how many products are in it. The picture is the category's own
  // "Card image" from the admin, and only when it has none does the first
  // product in the category (the lowest heroOrder, since getHeroProducts
  // returns them in that order) stand in. Both rules live in utils/catalogue.js
  // — the mobile drawer's Shop accordion (Prompt 10) draws the same row from
  // the same two helpers. Keyed on `data` itself: the `|| []` fallbacks above
  // are fresh arrays on every render, so they would defeat the memo they were
  // the dependencies of.
  //
  // The URL is the picture as uploaded: the row's CloudinaryImage asks for
  // 80 or 120px of it for the 40px slot (DPR 2 and 3) and frames it, so a wide
  // category banner is shown whole in the square rather than cut down to it.
  //
  // THE ROWS ARE A TREE (getShopMenuTree): only top-level categories the admin
  // put in the main menu are rows, each sub-category sits indented UNDER its
  // parent, and ritual sub-categories are not here at all — they belong to the
  // header's Rituals tab. A parent's count includes its children's products,
  // the same set its /category page lists.
  const rows = useMemo(() => {
    const cats = data?.categories || [];
    const catalogue = data?.products || [];
    return getShopMenuTree(cats).map(({ cat, children }) => ({
      cat,
      children,
      thumb: categoryPictureUrl(cat, firstProductForCategory(catalogue, cat)),
      count: productsForCategoryTree(catalogue, cat, cats).length,
    }));
  }, [data]);

  const featured = products[0] || null;
  const fallbackRitual = rituals[0] || null;

  // A load that failed leaves the trigger honest: the panel says where the
  // catalogue is rather than showing an empty grid.
  if (failed && !data) {
    return (
      <motion.div
        id={id}
        role="region"
        aria-label="Shop menu"
        className={`sf-on-dark ${styles.panel} sf-glass--strong`}
        {...motionProps}
      >
        <div className={styles.scroll}>
          <div className={`sf-container ${styles.inner} ${styles.innerEmpty}`}>
            <p className={styles.empty}>
              The catalogue could not be loaded just now.
            </p>
            <Button
              variant="secondary"
              size="sm"
              to={ROUTES.SHOP}
              onClick={onNavigate}
            >
              Go to the shop
            </Button>
          </div>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div
      id={id}
      role="region"
      aria-label="Shop menu"
      className={`sf-on-dark ${styles.panel} sf-glass--strong`}
      {...motionProps}
    >
      {/* The SHEET is `.panel` and the SCROLL BOX is this div, never the other
          way round: the panel paints its own near-black ground with an
          absolutely-positioned `::before`, and inside a scroll container that
          pseudo-element is anchored to the scroll origin and only as tall as
          the visible box — so a scrolled menu used to slide its own ground out
          from under the featured card. See MegaPanel.module.css. */}
      <div className={styles.scroll}>
        <div className={`sf-container ${styles.inner}`}>
          {/* ---- Column 1 — categories ---------------------------------- */}
          <div className={styles.column}>
            <p className={`sf-eyebrow ${styles.eyebrow}`}>Categories</p>
            <ul className={styles.categoryList}>
              {rows.map(({ cat, children, thumb, count }) => (
                <li key={cat.id} className={styles.categoryItem}>
                  <Link
                    to={categoryPath(cat)}
                    className={styles.categoryRow}
                    onClick={onNavigate}
                    aria-current={currentFor(categoryPath(cat))}
                  >
                    <span className={`sf-plate ${styles.thumb}`} aria-hidden="true">
                      {/* The category's picture as uploaded, framed by the rule
                          every product picture follows: a 3:4 cover is shown
                          whole with its own edges continued, never cut or
                          banded. An admin-typed URL that 404s falls back to
                          the placeholder, a quieter failure than a torn-image
                          glyph in a 40px slot. */}
                      {thumb ? (
                        <CloudinaryImage fill src={thumb} alt="" widths={[80, 120]} sizes="40px" />
                      ) : null}
                    </span>
                    <span className={styles.categoryText}>
                      <span className={styles.categoryName}>
                        {cat.displayName || cat.name}
                      </span>
                      {cat.description ? (
                        <span className={styles.categoryDesc}>{cat.description}</span>
                      ) : null}
                    </span>
                    {count > 0 ? (
                      <span className={styles.countChip} aria-hidden="true">
                        {count}
                      </span>
                    ) : null}
                  </Link>
                  {/* Sub-categories are pills under the parent, starting on
                      its name's x: a sibling list, never inside the row's
                      link, so each is its own tab stop. */}
                  {children.length > 0 ? (
                    <ul
                      className={styles.subList}
                      aria-label={`${cat.displayName || cat.name} sub-categories`}
                    >
                      {children.map((child) => (
                        <li key={child.id}>
                          <Link
                            to={categoryPath(child)}
                            className={styles.subPill}
                            onClick={onNavigate}
                            aria-current={currentFor(categoryPath(child))}
                          >
                            {child.displayName || child.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
              <li>
                <Link
                  to={ROUTES.SHOP}
                  className={`${styles.categoryRow} ${styles.allRow}`}
                  onClick={onNavigate}
                  aria-current={currentFor(ROUTES.SHOP)}
                >
                  {/* The empty thumbnail cell keeps this label on the same x as
                      the seven names above it. */}
                  <span aria-hidden="true" />
                  <span className={styles.categoryText}>
                    <span className={styles.categoryName}>All products</span>
                  </span>
                </Link>
              </li>
            </ul>
          </div>

          {/* ---- Column 2 — concerns -------------------------------------- */}
          <div className={styles.column}>
            <p className={`sf-eyebrow ${styles.eyebrow}`}>Shop by concern</p>
            <ul className={styles.concernList}>
              {concerns.map((concern) => (
                <li key={concern.id ?? concern.slug}>
                  <Chip
                    variant="concern"
                    as={Link}
                    to={concernPath(concern.slug)}
                    tone={concern.slug}
                    onClick={onNavigate}
                    className={styles.concernChip}
                  >
                    {concern.name}
                  </Chip>
                </li>
              ))}
            </ul>
          </div>

          {/* ---- Column 3 — featured -------------------------------------- */}
          <div className={styles.column}>
            <p className={`sf-eyebrow ${styles.eyebrow}`}>Featured</p>
            {featured ? (
              <GlassCard
                glow="duo"
                interactive
                padding="md"
                className={styles.featured}
              >
                <span className={`sf-plate ${styles.featuredPlate}`}>
                  {/* The product frame, like every card the pack appears on.
                      Up to 600 device px of art for a plate that tops out at
                      252 CSS px tall is the retina allowance, not a bigger
                      picture. */}
                  <CloudinaryImage
                    fill
                    src={primaryImageUrl(featured)}
                    alt={productAlt(featured, primaryImage(featured))}
                    widths={[240, 400, 600]}
                    sizes="210px"
                  />
                </span>
                <p className={`sf-eyebrow ${styles.featuredEyebrow}`}>
                  Black Rice Ritual · 01
                </p>
                <p className={styles.featuredName}>{featured.name}</p>
                {featured.promise ? (
                  <p className={styles.featuredPromise}>{featured.promise}</p>
                ) : null}
                <Price product={featured} size="sm" className={styles.featuredPrice} />
                <Button
                  variant="primary"
                  size="sm"
                  to={productPath(featured)}
                  onClick={onNavigate}
                  className={styles.featuredCta}
                >
                  Explore
                </Button>
              </GlassCard>
            ) : fallbackRitual ? (
              /* No hero product to feature — the first ritual takes the card, so
                 the column is never an empty box. */
              <GlassCard
                glow="duo"
                interactive
                padding="md"
                className={styles.featured}
              >
                <p className={`sf-eyebrow ${styles.featuredEyebrow}`}>Ritual</p>
                <p className={styles.featuredName}>{fallbackRitual.name}</p>
                {fallbackRitual.tagline ? (
                  <p className={styles.featuredPromise}>{fallbackRitual.tagline}</p>
                ) : null}
                <Button
                  variant="primary"
                  size="sm"
                  to={ritualPath(fallbackRitual)}
                  onClick={onNavigate}
                  className={styles.featuredCta}
                >
                  Build your ritual
                </Button>
              </GlassCard>
            ) : null}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export default MegaPanel;
