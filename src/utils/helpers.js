import {
  DEFAULT_STORE_SETTINGS,
  SUPPORTED_CURRENCIES,
  formatMoney,
} from "./storeSettings";
// The "is there a price at all?" predicate lives in product.js, next to the
// rest of the product normalisation. The import cycle between the two files is
// deliberate: both directions are read at call time, inside function bodies.
import { isPriceKnown } from "./product";
// The canonical route map (Prompt 08). constants.js pulls in brand.js only, so
// there is no cycle back to this file.
import { ROUTES } from "./constants";
import { isCloudinary, originalUpload } from "./cloudinary";

// Inline SVG placeholder (no network) used when an image is missing or its URL
// fails to load, so image-bearing cards always degrade gracefully.
//
// The ground is DELIBERATELY transparent. A <canvas>-free data URI cannot read
// --sf-* custom properties, so any colour baked in here is stuck in one mode:
// the previous slate-grey fill (#e2e8f0) was an off-palette white plate punched
// into a dark page. Every image well on the storefront already paints
// --sf-color-surface-2 behind its <img> (ProductCard .mediaWrap, the PDP
// gallery, the cart and order thumbnails), so letting that show through is what
// keeps a failed image on-palette for free.
//
// #8E8B86 is the one colour left to choose: 5.0:1 on the sunken panel (#1C1C20)
// and 5.4:1 on a surface plate (#141416), clear of the 3:1 the non-text
// guidance asks for. The word here only ever restates the <img alt>, which
// assistive tech reads instead, so this is redundant labelling rather than
// content.
export const PLACEHOLDER_IMG =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='400' height='400'%3E%3Ctext x='50%25' y='50%25' font-family='system-ui,sans-serif' font-size='22' fill='%238E8B86' text-anchor='middle' dominant-baseline='middle'%3ENo Image%3C/text%3E%3C/svg%3E";

// <img onError> handler. Recovers before it gives up:
//
//   1. A Cloudinary delivery URL is a DERIVED image, built on first request,
//      and that build can fail transiently (a timeout or a rate limit on a
//      cold transformation) while the upload itself is fine. So the first
//      failure retries the untransformed original, which always serves if the
//      asset exists. Before this, one cold-cache hiccup painted a permanent
//      "No Image" plate over a picture that was really there.
//   2. Anything else, or a second failure, takes the placeholder.
//
// `srcset`/`sizes` are dropped at each step: while an <img> carries a srcset
// the browser picks its source from that list and IGNORES `src`, so a swap of
// `src` alone left responsive images showing the broken icon instead.
export const onImageError = (e) => {
  const img = e.currentTarget;
  if (!img || img.src === PLACEHOLDER_IMG) return;
  if (retryOriginalUpload(img)) return;
  img.src = PLACEHOLDER_IMG;
};

// Step 1 above on its own, for an <img> whose last resort is not the plate —
// a full-bleed ground that should drop out instead (FullPageCta). Swaps the
// failed element to the untransformed upload and returns true, or returns
// false when there is nothing left to try: a non-Cloudinary URL, or the
// original itself failing (the original of an original is itself, which is
// also what stops this from looping).
export const retryOriginalUpload = (img) => {
  if (!img) return false;
  const failed = img.currentSrc || img.src;
  img.removeAttribute("srcset");
  img.removeAttribute("sizes");
  const original = isCloudinary(failed) ? originalUpload(failed) : failed;
  if (!original || original === failed) return false;
  img.src = original;
  return true;
};

// ── Active currency ─────────────────────────────────────────────
// The currency the admin picked in Settings > General, mirrored here as module
// state by StoreSettingsProvider. formatCurrency() is called from ~20 places
// that have no reason to know where the setting came from, so they keep calling
// it with just an amount and quietly follow the store's currency.
//
// Components that must repaint the instant the setting changes (every price on
// the storefront and in the admin) read `formatPrice` off useStoreSettings()
// instead; this default is what keeps the stragglers correct.
let activeCurrency = {
  code: DEFAULT_STORE_SETTINGS.store.currency,
  symbol: DEFAULT_STORE_SETTINGS.store.currencySymbol,
};

export const setActiveCurrency = (code, symbol) => {
  activeCurrency = {
    code: code || DEFAULT_STORE_SETTINGS.store.currency,
    symbol: symbol || code || DEFAULT_STORE_SETTINGS.store.currencySymbol,
  };
};

export const getActiveCurrency = () => activeCurrency;

// The symbol to print for a currency code: the admin's own symbol when the code
// is the one they configured (so a hand-typed "Rs." survives), otherwise the
// table, otherwise the code itself.
export const currencySymbolFor = (code) => {
  if (!code || code === activeCurrency.code) return activeCurrency.symbol;
  const known = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  return known ? known.symbol : code;
};

// formatCurrency(1299)                        -> "₹1,299.00" (store currency)
// formatCurrency(1299, "USD")                 -> "$1,299.00"
// formatCurrency(1299, null, { decimals: 0 }) -> "₹1,299"
export const formatCurrency = (amount, currency, options = {}) => {
  const code = currency || activeCurrency.code;
  return formatMoney(amount, {
    currency: code,
    currencySymbol: options.symbol || currencySymbolFor(code),
    decimals: options.decimals ?? 2,
  });
};

// Get the minimum price from product variants.
//
// PLACEHOLDER-AWARE. Five of the eight LAMIKAA products ship before their MRP
// is set, carrying `price: null` (or `priceTBA: true`). Those must not fall
// through to `parseFloat(null) || 0` and be printed as a confident ₹0.00 — a
// free product is a very different promise from an unpriced one. The `unknown`
// flag is the signal every price surface reads: PriceBlock renders its "Price
// on launch" chip, ui/Price renders nothing else, and Add to Cart is disabled.
// The zeroes underneath keep arithmetic callers (cart totals, sorting) safe.
export const getProductMinPrice = (product) => {
  if (!product) return { sellingPrice: 0, originalPrice: 0, discount: 0, unknown: true };
  if (!isPriceKnown(product)) {
    return { sellingPrice: 0, originalPrice: 0, discount: 0, unknown: true };
  }

  const basePrice = parseFloat(product.price) || 0;
  const comparePrice = parseFloat(product.comparePrice) || 0;

  // If product has variants, find the minimum price variant
  if (product.variants && product.variants.length > 0) {
    const prices = product.variants.map((v) => parseFloat(v.price) || basePrice);
    const minPrice = Math.min(...prices);
    return {
      sellingPrice: minPrice,
      originalPrice: comparePrice || minPrice,
      discount: comparePrice > minPrice ? Math.round(((comparePrice - minPrice) / comparePrice) * 100) : 0,
    };
  }

  return {
    sellingPrice: basePrice,
    originalPrice: comparePrice || basePrice,
    discount: comparePrice > basePrice ? Math.round(((comparePrice - basePrice) / comparePrice) * 100) : 0,
  };
};

// Get the maximum discount from product pricing.
//
// Zero for a product with no price to sell at, like getProductMinPrice above. A
// listing held back with `priceTBA: true` can still carry its stored numbers,
// and a discount computed from them would rank it among the offers page's
// automatic deals although nobody can buy it.
export const getProductMaxDiscount = (product) => {
  if (!product || !isPriceKnown(product)) return 0;
  const price = parseFloat(product.price) || 0;
  const comparePrice = parseFloat(product.comparePrice) || 0;
  if (comparePrice > price && price > 0) {
    return Math.round(((comparePrice - price) / comparePrice) * 100);
  }
  return 0;
};

// Pick the variant whose price matches the displayed (minimum) price, i.e. the
// cheapest variant. Returns null for products without variants. Used so a
// card's quick "Add to Cart" enqueues exactly the variant whose price is shown.
export const getDefaultCartVariant = (product) => {
  if (!product?.variants?.length) return null;
  return product.variants.reduce((lowest, v) =>
    (parseFloat(v.price) || Infinity) < (parseFloat(lowest.price) || Infinity)
      ? v
      : lowest
  );
};

// Build a normalized cart line for a "quick add" from a product card. The id
// scheme mirrors the product detail page (`${id}-${variantId}` when a variant
// exists, otherwise the bare product id) so quick-adds merge with PDP adds, and
// the price always equals the (minimum) price the card displays — never a
// synthetic `${id}-default` id that would collide with real variant cart ids.
export const buildCartItem = (product) => {
  // A product without a price cannot become a cart line: there is nothing to
  // charge, and a ₹0 line would check out. Every caller disables its Add to
  // Cart before this can happen (the button reads `priceTBA` / isPriceKnown),
  // so reaching here is a bug in the caller — and a thrown PRICE_TBA is how it
  // surfaces as one rather than as a free order.
  if (!isPriceKnown(product)) throw new Error("PRICE_TBA");
  const { sellingPrice } = getProductMinPrice(product);
  const variant = getDefaultCartVariant(product);
  const stock = variant ? variant.stock : product.stock;
  return {
    id: variant ? `${product.id}-${variant.id}` : String(product.id),
    productId: product.id,
    // Carry the slug so the cart line can deep-link to the canonical slug URL
    // (falls back to the product id when absent — see productPath).
    slug: product.slug || null,
    variantId: variant?.id || null,
    variantName: variant?.name || null,
    name: product.name,
    image: product.images?.[0] || product.image || "",
    price: variant ? parseFloat(variant.price) || sellingPrice : sellingPrice,
    comparePrice: product.comparePrice || 0,
    currency: "INR",
    ...(stock != null && stock !== "" ? { stock: Number(stock) } : {}),
  };
};

// Canonical storefront URL for a product — /product/<slug> (Prompt 08; the
// pre-rebuild /products/<slug> is redirected by components/routing/
// LegacyRedirects.js). Prefers the human-readable slug and falls back to the
// numeric product id, which the product detail route still resolves (and then
// redirects to the slug). Accepts a full product object or a cart/wishlist
// snapshot. NB: `productId` is preferred over `id` because a cart line's `id`
// may be a composite like "1-v2" (productId-variantId), not the product id.
export const productPath = (product) => {
  if (!product) return ROUTES.SHOP;
  const idPart = product.slug || product.productId || product.id;
  return `/product/${idPart}`;
};

// The merchandising flags a merchant sets by hand in
// Admin → Products → Visibility & Flags, and the mark the storefront prints for
// each. EVERY switch on that screen prints a mark: a flag the merchant can turn
// on in the admin and then find nowhere on the store reads as a broken switch.
// (This list used to hold only `trending` and `hot`, so "Featured" and "New"
// were saved, shown in the admin's Products table, and printed nowhere.)
//
// The order is the admin's own — Featured, New, Trending, Hot — so a product's
// marks read in the same sequence on the store as in the Products table.
// `isNew` is the record's key for "New" (doc 04 §1.1).
//
// ONE reader, so the card, the chapter and the product page can never disagree
// about what "Trending" means — and `=== true` on purpose: the same honest-data
// rule the ribbon follows, so a stray truthy value can't invent a mark.
// `className` names the global primitive in theme/storefront-primitives.css.
export const PRODUCT_FLAG_MARKS = [
  { key: "featured", label: "Featured", className: "sf-flag-featured" },
  { key: "isNew", label: "New", className: "sf-flag-new" },
  { key: "trending", label: "Trending", className: "sf-flag-trending" },
  { key: "hot", label: "Hot", className: "sf-flag-hot" },
];

export const productFlagMarks = (product) =>
  PRODUCT_FLAG_MARKS.filter((flag) => product?.[flag.key] === true);

// The same switches as plain data — `{ featured, isNew, trending, hot }`, each
// strictly `true` or `false` by the same `=== true` rule — for the places that
// COPY a product's flags rather than print them: the wishlist's snapshot of a
// saved product, and the wishlist page laying the catalogue's current flags
// over a snapshot saved before a flag changed. Driven by the list above, so a
// flag added there is carried everywhere without a second edit.
export const productFlags = (product) =>
  Object.fromEntries(
    PRODUCT_FLAG_MARKS.map(({ key }) => [key, product?.[key] === true])
  );

export const formatNumber = (num) => {
  return new Intl.NumberFormat("en-US").format(num);
};

export const calculateDiscount = (originalPrice, salePrice) => {
  if (!originalPrice || originalPrice <= salePrice) return 0;
  return Math.round(((originalPrice - salePrice) / originalPrice) * 100);
};

export const truncateText = (text, maxLength = 50) => {
  if (!text) return "";
  if (text.length <= maxLength) return text;
  return text.slice(0, maxLength) + "...";
};

export const capitalizeFirst = (str) => {
  if (!str) return "";
  return str.charAt(0).toUpperCase() + str.slice(1);
};

export const capitalizeWords = (str) => {
  if (!str) return "";
  return str
    .split(" ")
    .map((word) => capitalizeFirst(word))
    .join(" ");
};

export const slugify = (text) => {
  return text
    .toString()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^\w-]+/g, "")
    .replace(/--+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
};

export const generateId = () => {
  return Date.now().toString(36) + Math.random().toString(36).substring(2);
};

export const debounce = (func, wait = 300) => {
  let timeoutId;
  return function executedFunction(...args) {
    const later = () => {
      clearTimeout(timeoutId);
      func(...args);
    };
    clearTimeout(timeoutId);
    timeoutId = setTimeout(later, wait);
  };
};

export const throttle = (func, limit = 300) => {
  let inThrottle;
  return function (...args) {
    if (!inThrottle) {
      func.apply(this, args);
      inThrottle = true;
      setTimeout(() => (inThrottle = false), limit);
    }
  };
};

export const isEmailValid = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

export const isPasswordStrong = (password) => {
  return password.length >= 6;
};

// Validate an Indian mobile number. Accepts an optional +91 / 0 prefix and a
// 10-digit number starting 6–9, ignoring spaces, dashes and parentheses (so
// the stored "+91 9876543210" style still passes). Rejects the previously
// permissive "any 7–15 spaced digits" that let junk like "12 34 56 7" through.
export const isValidPhone = (phone) => {
  if (!phone) return false;
  const cleaned = String(phone).replace(/[\s\-()]/g, "");
  return /^(\+91|0)?[6-9]\d{9}$/.test(cleaned);
};

export const getInitials = (firstName, lastName) => {
  const first = firstName ? firstName.charAt(0).toUpperCase() : "";
  const last = lastName ? lastName.charAt(0).toUpperCase() : "";
  return first + last;
};

// Orders store addresses in the checkout shape (firstName/lastName, phone,
// addressLine1/addressLine2, city, state, postalCode, country). Some sources
// may still carry legacy aliases (name, street/line1, zip) — collapse them
// here so Order Confirmation and Order History render identical blocks.
export const normalizeOrderAddress = (address) => {
  if (!address) return null;
  const name =
    [address.firstName, address.lastName].filter(Boolean).join(" ") ||
    address.name ||
    "";
  const postalCode = address.postalCode || address.zip || "";
  const cityLine = [
    [address.city, address.state].filter(Boolean).join(", "),
    postalCode,
  ]
    .filter(Boolean)
    .join(" - ");
  return {
    name,
    line1: address.addressLine1 || address.street || address.line1 || address.address || "",
    line2: address.addressLine2 || address.line2 || "",
    cityLine,
    country: address.country || "",
    phone: address.phone || "",
  };
};

export const formatDate = (date, format = "medium") => {
  const options = {
    short: { month: "short", day: "numeric", year: "numeric" },
    medium: { month: "long", day: "numeric", year: "numeric" },
    long: { weekday: "long", month: "long", day: "numeric", year: "numeric" },
    time: { hour: "2-digit", minute: "2-digit" },
    datetime: {
      month: "short",
      day: "numeric",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    },
  };

  return new Date(date).toLocaleDateString(
    "en-US",
    options[format] || options.medium
  );
};

export const formatRelativeTime = (date) => {
  const now = new Date();
  const then = new Date(date);
  const seconds = Math.floor((now - then) / 1000);

  const intervals = {
    year: 31536000,
    month: 2592000,
    week: 604800,
    day: 86400,
    hour: 3600,
    minute: 60,
    second: 1,
  };

  for (const [unit, secondsInUnit] of Object.entries(intervals)) {
    const count = Math.floor(seconds / secondsInUnit);
    if (count >= 1) {
      return count === 1 ? `1 ${unit} ago` : `${count} ${unit}s ago`;
    }
  }

  return "just now";
};

export const getRandomItem = (array) => {
  return array[Math.floor(Math.random() * array.length)];
};

export const shuffleArray = (array) => {
  const shuffled = [...array];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
};

export const groupBy = (array, key) => {
  return array.reduce((result, item) => {
    const group = item[key];
    if (!result[group]) result[group] = [];
    result[group].push(item);
    return result;
  }, {});
};

export const sortBy = (array, key, order = "asc") => {
  return [...array].sort((a, b) => {
    const aVal = a[key];
    const bVal = b[key];

    if (order === "asc") {
      return aVal > bVal ? 1 : aVal < bVal ? -1 : 0;
    } else {
      return aVal < bVal ? 1 : aVal > bVal ? -1 : 0;
    }
  });
};

export const filterByQuery = (items, query, keys = ["name"]) => {
  if (!query) return items;

  const searchQuery = query.toLowerCase();
  return items.filter((item) => {
    return keys.some((key) => {
      const value = item[key];
      return value && value.toString().toLowerCase().includes(searchQuery);
    });
  });
};

export const calculateCartTotal = (items) => {
  return items.reduce((total, item) => total + item.price * item.quantity, 0);
};

// ── Clipboard ────────────────────────────────────────────────────────────────
// `navigator.clipboard` exists only in a SECURE context (HTTPS, or localhost),
// and even there it can refuse: an unfocused document, an iframe without
// `clipboard-write`. A storefront opened over plain HTTP (the dev server on a
// LAN address from a phone, a host without a certificate) has no
// `navigator.clipboard` at all. The helper used to call it unguarded, so every
// Copy button on such a page threw, caught, and did nothing.
//
// So there are two writers. The async Clipboard API where the page may use it,
// and otherwise the select-and-`execCommand("copy")` path. execCommand is
// deprecated, but every browser the storefront supports still has it, and it
// is the only clipboard write an insecure page can make. It needs the click's
// user activation, which is why there is no `await` ahead of it when the API is
// missing: the copy happens inside the click itself.
//
// Resolves `true` only once the text has really been handed to the clipboard,
// so a caller can say "Copied" without lying.

/** Copy through a throwaway selection. Synchronous; true on success. */
const copyWithSelection = (text) => {
  if (
    typeof document === "undefined" ||
    !document.body ||
    typeof document.execCommand !== "function"
  ) {
    return false;
  }

  const selection = document.getSelection ? document.getSelection() : null;
  // Whatever the visitor had selected goes back afterwards, untouched.
  const previous = [];
  if (selection) {
    for (let i = 0; i < selection.rangeCount; i += 1) {
      previous.push(selection.getRangeAt(i));
    }
  }

  // A span, not a textarea: nothing takes focus, so no on-screen keyboard
  // opens and no focus ring is handed back to the button. Rendered (a node
  // with `display: none` cannot be selected) but clipped to nothing, pinned
  // so that adding it cannot scroll the page, and selectable whatever the
  // page's own `user-select` says.
  const mark = document.createElement("span");
  mark.textContent = text;
  mark.setAttribute("aria-hidden", "true");
  mark.style.cssText = [
    "all: unset",
    "position: fixed",
    "top: 0",
    "left: 0",
    "clip: rect(0, 0, 0, 0)",
    "white-space: pre",
    "-webkit-user-select: text",
    "user-select: text",
  ].join(";");

  // Write the string itself as plain text, never the span's styling as HTML.
  const onCopy = (event) => {
    if (!event.clipboardData) return;
    event.preventDefault();
    event.clipboardData.setData("text/plain", text);
  };

  let copied = false;
  document.body.appendChild(mark);
  document.addEventListener("copy", onCopy, true);
  try {
    const range = document.createRange();
    range.selectNodeContents(mark);
    if (selection) {
      selection.removeAllRanges();
      selection.addRange(range);
    }
    copied = document.execCommand("copy") === true;
  } catch (err) {
    copied = false;
  } finally {
    document.removeEventListener("copy", onCopy, true);
    if (selection) {
      selection.removeAllRanges();
      previous.forEach((range) => selection.addRange(range));
    }
    mark.remove();
  }
  return copied;
};

export const copyToClipboard = async (text) => {
  const value = text == null ? "" : String(text);
  if (!value) return false;

  if (
    typeof navigator !== "undefined" &&
    typeof navigator.clipboard?.writeText === "function"
  ) {
    try {
      await navigator.clipboard.writeText(value);
      return true;
    } catch (err) {
      // Refused. Chrome and Firefox keep the click's activation for a few
      // seconds, so the older path can still succeed from here.
      if (copyWithSelection(value)) return true;
      console.error("Failed to copy:", err);
      return false;
    }
  }

  if (copyWithSelection(value)) return true;
  console.error("Failed to copy: this browser does not allow clipboard writes here.");
  return false;
};

export const downloadFile = (data, filename, type = "application/json") => {
  const blob = new Blob([data], { type });
  const url = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.URL.revokeObjectURL(url);
};

export const getImageUrl = (path) => {
  if (!path) return "/assets/placeholder.jpg";
  if (path.startsWith("http")) return path;
  return `/assets/${path}`;
};

export const preloadImage = (src) => {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = resolve;
    img.onerror = reject;
    img.src = src;
  });
};

export const validateForm = (formData, rules) => {
  const errors = {};

  Object.keys(rules).forEach((field) => {
    const value = formData[field];
    const fieldRules = rules[field];

    if (fieldRules.required && !value) {
      errors[field] = `${capitalizeFirst(field)} is required`;
    }

    if (fieldRules.minLength && value && value.length < fieldRules.minLength) {
      errors[field] = `${capitalizeFirst(field)} must be at least ${
        fieldRules.minLength
      } characters`;
    }

    if (fieldRules.maxLength && value && value.length > fieldRules.maxLength) {
      errors[field] = `${capitalizeFirst(field)} must be less than ${
        fieldRules.maxLength
      } characters`;
    }

    if (fieldRules.email && value && !isEmailValid(value)) {
      errors[field] = "Please enter a valid email address";
    }

    if (fieldRules.custom && value) {
      const customError = fieldRules.custom(value, formData);
      if (customError) errors[field] = customError;
    }
  });

  return errors;
};
