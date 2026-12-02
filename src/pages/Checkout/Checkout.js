import React, { useState, useEffect, useRef } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { motion, AnimatePresence, useReducedMotion } from "framer-motion";
import { Icon } from "@iconify/react";
import { fireAlert } from "../../utils/alerts";
import { useCart } from "../../hooks/useCart";
import { useAuth } from "../../hooks/useAuth";
import { useOrder } from "../../context/OrderContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import apiService from "../../services/api";
import { getErrorMessage } from "../../utils/errorMessage";
import {
  formatCurrency,
  PLACEHOLDER_IMG,
  onImageError,
} from "../../utils/helpers";
import { cld } from "../../utils/cloudinary";
import { STOREFRONT_CONFIG } from "../../theme/tokens";
import { collapse } from "../../theme/motion";
import { ONLINE_PAYMENTS_ENABLED, ROUTES } from "../../utils/constants";
import useSeo from "../../hooks/useSeo";
import { Button, Chip, EmptyState, GlassCard, SectionHeading } from "../../components/ui";
import QuantityStepper from "../../components/storefront/QuantityStepper";
import styles from "./Checkout.module.css";

// =============================================================================
// CHECKOUT — four steps on the LAMIKAA surfaces
// =============================================================================
// A step line of gradient-ringed numerals, one glass card per step, a sticky
// summary rail beside it on a desktop and a collapsible glass bar above the CTA
// on a phone. Tokens and the shared primitives only — `--sf-*`, `ui/Button`,
// `ui/Chip`, `ui/GlassCard`, `ui/SectionHeading`.
//
// WHAT PROMPT 29 CHANGED: markup, class names and copy. Nothing else.
//
// WHAT IT DID NOT CHANGE, AND WHAT MUST NOT CHANGE
//   • The 4-step state machine. `step` 0–3 over STEPS, `handleNext`'s gating
//     (empty-cart bail → auth gate → validateAddress + selectedShipping), Back
//     as one step back, the scroll-to-top effect, the AnimatePresence keys
//     ("cart" / "shipping" / "payment" / "review") and the Review step's Edit
//     jumps (setStep(1) / setStep(2)).
//   • Every number. subtotal from getCartTotal, couponDiscountFor, the shipping
//     free/flat rule, taxRatePct from settings.store.taxRate, `total`, the
//     maxApplicableCredit / storeCreditApplied / amountPayable chain, the COD
//     bounds and the force-reset, and the whole `orderData` payload — read by
//     the new markup, never recomputed inside it.
//   • The API surface: shipping.getMethods (active only, first auto-selected),
//     settings.get, wallet.getBalance, coupons.validate, createOrder, then
//     clearCart({ silent: true }) and the confirmation navigation.
//   • `useExistingAddress` keeps its null-vs-selected shape: null reveals the
//     inline form, an object selects a saved address.
//   • The payment forms are still mock fields — nothing here is read, validated
//     or submitted, because there is no gateway on this branch.
//
// TWO GUARDS WERE ADDED, both additive
//   1. THE TBA GUARD at step 0. Nothing in the UI can put an uncommitted price
//      into the cart (`buildCartItem` throws PRICE_TBA and every Add button is
//      disabled before it), but a cart is restored from localStorage and merged
//      from the API, so a line whose price is not a finite number above zero
//      can still arrive here. It is dropped with a toast rather than charged
//      at zero.
//   2. THE FAILURE PANEL. A thrown `createOrder` used to be logged and nothing
//      else — the button simply un-busied itself and the shopper was left
//      guessing whether they had been charged. It now raises a role="alert"
//      panel that says nothing was charged, with one Try again.
// =============================================================================

const STEPS = ["Cart", "Shipping", "Payment", "Review"];

// ── Steps live in the browser history ────────────────────────────────────────
// The step used to be component state only, so the device / browser Back
// button left /checkout altogether and dropped the shopper on the product
// page with everything they had typed gone. Each step is now its own history
// entry (`/checkout?step=shipping` …), so Back walks Review → Payment →
// Shipping → Cart exactly like the on-screen Back button, and a refresh keeps
// the step. `/checkout` with no (or an unknown) `step` is the Cart step.
const STEP_KEYS = ["cart", "shipping", "payment", "review"];
const stepFromParam = (value) => Math.max(0, STEP_KEYS.indexOf(value));

// ── The checkout draft ───────────────────────────────────────────────────────
// What the shopper has entered (address, saved-address choice, shipping
// method, payment method) is kept in sessionStorage for this tab, so leaving
// checkout and coming back — or a refresh — never makes them fill it again.
// Cleared once the order is placed.
const DRAFT_KEY = "checkoutDraft";
const readDraft = () => {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY);
    const draft = raw ? JSON.parse(raw) : null;
    return draft && typeof draft === "object" ? draft : null;
  } catch {
    return null;
  }
};
const writeDraft = (draft) => {
  try { sessionStorage.setItem(DRAFT_KEY, JSON.stringify(draft)); } catch { /* storage unavailable */ }
};
const clearDraft = () => {
  try { sessionStorage.removeItem(DRAFT_KEY); } catch { /* storage unavailable */ }
};

const REQUIRED_ADDRESS_FIELDS = ["firstName", "lastName", "phone", "addressLine1", "city", "state", "postalCode"];
const isAddressComplete = (addr) =>
  !!addr && REQUIRED_ADDRESS_FIELDS.every((key) => String(addr[key] ?? "").trim());

// Discount for an applied coupon at the current subtotal. Derived (never
// stored), so qty changes can't leave a stale amount and re-applying a coupon
// can't stack. `capped` flags when maxDiscount limited the raw value.
const couponDiscountFor = (coupon, amount) => {
  if (!coupon) return { discount: 0, capped: false };
  const raw =
    coupon.type === "percentage"
      ? Math.round((amount * coupon.value) / 100)
      : coupon.value;
  const cap = coupon.maxDiscount || Infinity;
  return { discount: Math.max(0, Math.min(raw, cap, amount)), capped: raw > cap };
};

/* Joins the ids a control is described by, dropping the ones that aren't
   rendered. Returns undefined (not "") so React omits the attribute. */
const describedBy = (...ids) => ids.filter(Boolean).join(" ") || undefined;

// The method's own ETA, in the store's words. Renders nothing when the admin
// left the field empty — never a guessed window.
const etaFor = (method) => {
  const days = method?.estimatedDays;
  if (days == null || days === "") return null;
  return String(days) === "0" ? "Same day" : `${days} business days`;
};

/** The plate image for a cart LINE, which stores a bare URL and nothing else. */
const lineThumb = (item, w) =>
  item?.image ? cld(item.image, { w, ar: "1:1", pad: true }) : PLACEHOLDER_IMG;

/** The stepper's ceiling: real stock when the line carries it, else none. */
const stockCap = (item) =>
  typeof item?.stock === "number" && item.stock > 0 ? item.stock : Infinity;

/** Is this line something the store can actually charge for? */
const isChargeable = (item) => {
  const price = Number(item?.price);
  return Number.isFinite(price) && price > 0;
};

// ---------------------------------------------------------------------------
// Marks — hairline line art in the house drawing style
// ---------------------------------------------------------------------------
const CheckMark = () => (
  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <polyline points="4 12.5 9.5 18.5 20 6" />
  </svg>
);

// ---------------------------------------------------------------------------
// Payment marks — the same hairline drawing, one per method
// ---------------------------------------------------------------------------
// Line art at 22px on a 24-unit grid, stroked in currentColor so a single
// definition serves the muted row, the selected row and the Review recap.
// Nothing here is a brand logo and nothing is an emoji: a card, a phone with a
// transfer arrow, a bank facade, a wallet and a banknote, all drawn in the same
// weight as the mark above.
const markProps = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.25,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
};

const CardMark = () => (
  <svg {...markProps}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="1.75" />
    <line x1="2.5" y1="9.75" x2="21.5" y2="9.75" />
    <line x1="6" y1="14.75" x2="10.5" y2="14.75" />
  </svg>
);

const UpiMark = () => (
  <svg {...markProps}>
    <rect x="6.5" y="2.5" width="11" height="19" rx="2" />
    <line x1="10.5" y1="18.5" x2="13.5" y2="18.5" />
    <polyline points="9.5 10.25 12 7.5 14.5 10.25" />
    <line x1="12" y1="7.5" x2="12" y2="14.5" />
  </svg>
);

const BankMark = () => (
  <svg {...markProps}>
    <path d="M3.5 9.5 L12 4.25 L20.5 9.5" />
    <line x1="3.5" y1="19.75" x2="20.5" y2="19.75" />
    <line x1="6.75" y1="12.25" x2="6.75" y2="17.25" />
    <line x1="12" y1="12.25" x2="12" y2="17.25" />
    <line x1="17.25" y1="12.25" x2="17.25" y2="17.25" />
  </svg>
);

const WalletMark = () => (
  <svg {...markProps}>
    <rect x="2.5" y="5.5" width="19" height="13" rx="2" />
    <path d="M21.5 9.75 H16.75 A2.25 2.25 0 0 0 16.75 14.25 H21.5" />
    <circle cx="17" cy="12" r="0.85" />
  </svg>
);

const CashMark = () => (
  <svg {...markProps}>
    <rect x="2.5" y="6.5" width="19" height="11" rx="1.5" />
    <circle cx="12" cy="12" r="2.75" />
    <line x1="5.5" y1="12" x2="6.5" y2="12" />
    <line x1="17.5" y1="12" x2="18.5" y2="12" />
  </svg>
);

// The one assurance the store attests to (TRUST_BADGE_CATALOG.securePayment).
const LockMark = () => (
  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <rect x="4" y="10.5" width="16" height="10.5" rx="2" />
    <path d="M7.75 10.5 V7 a4.25 4.25 0 0 1 8.5 0 v3.5" />
  </svg>
);

// The method list. `Mark` is the component, not a glyph — declared here (after
// the marks) so the module evaluates without a temporal-dead-zone reference.
const PAYMENT_OPTIONS = [
  { id: "card", label: "Credit / Debit Card", Mark: CardMark, desc: "Visa, Mastercard, RuPay" },
  { id: "upi", label: "UPI", Mark: UpiMark, desc: "Google Pay, PhonePe, Paytm" },
  { id: "net_banking", label: "Net Banking", Mark: BankMark, desc: "All major banks supported" },
  { id: "wallet", label: "Wallet", Mark: WalletMark, desc: "Paytm, PhonePe, Amazon Pay" },
  { id: "cod", label: "Cash on Delivery", Mark: CashMark, desc: "Pay when you receive" },
];

// WHAT THIS BUILD ACTUALLY OFFERS. The four online methods have no gateway
// behind them, so unless the build switches them on (ONLINE_PAYMENTS_ENABLED —
// see utils/constants.js) the list is Cash on Delivery alone. The full list
// above stays the single definition of every method, so switching them back on
// is one environment variable and no code.
const OFFERED_PAYMENT_OPTIONS = ONLINE_PAYMENTS_ENABLED
  ? PAYMENT_OPTIONS
  : PAYMENT_OPTIONS.filter((pm) => pm.id === "cod");
const DEFAULT_PAYMENT_METHOD = ONLINE_PAYMENTS_ENABLED ? "card" : "cod";
const isOfferedMethod = (id) => OFFERED_PAYMENT_OPTIONS.some((pm) => pm.id === id);

// Said when nothing on the list can be chosen: the store offers Cash on
// Delivery only, and this order falls outside the rules the admin set for it.
const NO_PAYMENT_METHOD_MESSAGE =
  "Cash on Delivery is not available for this order, and it is the only way to pay right now. Please change your order or contact us and we will help.";

/** The field error, said in words with a mark beside them — never colour alone. */
const FieldError = ({ id, children }) => (
  <span id={id} className={styles.fieldError}>
    <Icon icon="mdi:alert-circle-outline" aria-hidden="true" />
    {children}
  </span>
);

const Checkout = () => {
  useSeo({
    title: "Checkout",
    description: "Complete your LAMIKAA Naturals order.",
    noindex: true,
  });

  const navigate = useNavigate();
  const shouldReduceMotion = useReducedMotion();
  const {
    cartItems,
    getCartTotal,
    getCartItemCount,
    updateQuantity,
    removeFromCart,
    clearCart,
    // Shared with the tray and /cart: a code applied before this screen is
    // already applied ON it, so the discount the shopper was shown is the
    // discount the order is placed with. clearCart() drops it with the lines.
    appliedCoupon: couponApplied,
    setAppliedCoupon: setCouponApplied,
  } = useCart();
  const { user, isAuthenticated, isLoading: authLoading, openAuthModal } = useAuth();
  const { createOrder } = useOrder();
  // Tax rate, tax treatment, COD rules, the currency symbol and the care
  // address the rail quotes all come from the admin's Settings > General — one
  // shared read, live.
  const {
    payment: paymentCfg,
    taxRate: taxRatePct,
    taxIncluded,
    email: storeEmail,
    currencySymbol,
    fillCopy,
  } = useStoreSettings();

  const location = useLocation();
  const [searchParams] = useSearchParams();
  const step = stepFromParam(searchParams.get("step"));

  // Every step change is a history push, tagged with the step it came from so
  // the on-screen Back can simply pop the entry when it is the previous step.
  const setStep = (next, { replace = false } = {}) => {
    if (next === step) return;
    navigate(
      { pathname: location.pathname, search: next === 0 ? "" : `?step=${STEP_KEYS[next]}` },
      { replace, state: { checkoutFrom: step } }
    );
  };
  const goBack = () => {
    if (step === 0) return;
    if (location.state?.checkoutFrom === step - 1) navigate(-1);
    else setStep(step - 1);
  };

  // Read once: the draft this tab already has, if any.
  const draftRef = useRef(undefined);
  if (draftRef.current === undefined) draftRef.current = readDraft();
  const draft = draftRef.current;
  // Set once the order is placed, so the draft is not written back after it
  // has been cleared.
  const orderDoneRef = useRef(false);

  const [couponCode, setCouponCode] = useState("");
  const [couponError, setCouponError] = useState("");
  const [shippingMethods, setShippingMethods] = useState([]);
  const [selectedShipping, setSelectedShipping] = useState(null);
  const [shippingError, setShippingError] = useState("");
  // A draft can name a method this build does not offer (it was saved while the
  // online methods were on) — fall back rather than submit it.
  const [paymentMethod, setPaymentMethod] = useState(
    isOfferedMethod(draft?.paymentMethod) ? draft.paymentMethod : DEFAULT_PAYMENT_METHOD
  );
  const [paymentError, setPaymentError] = useState("");
  const [shippingLoaded, setShippingLoaded] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [orderPlaced, setOrderPlaced] = useState(null);
  // Additive (Prompt 29): the order could not be created. Nothing was charged —
  // `createOrder` threw before any of it happened — and the panel says so.
  const [orderFailed, setOrderFailed] = useState(false);
  // Why, when the server said why (sold out, cash on delivery not available…).
  const [orderFailReason, setOrderFailReason] = useState("");
  // Mobile only: the summary rail is a collapsible band above the CTA. On
  // desktop the stylesheet hides the toggle and shows the body unconditionally,
  // so this flag never reaches the two-column layout.
  const [summaryOpen, setSummaryOpen] = useState(false);

  // Store-credit wallet
  const [walletBalance, setWalletBalance] = useState(0);
  const [applyStoreCredit, setApplyStoreCredit] = useState(false);
  const [creditAmount, setCreditAmount] = useState(0); // amount the customer chose to apply

  const [shippingAddress, setShippingAddress] = useState(() => ({
    firstName: user?.firstName || "", lastName: user?.lastName || "",
    phone: user?.phone || "", addressLine1: "", addressLine2: "",
    city: "", state: "", postalCode: "", country: "India",
    ...(draft?.shippingAddress || {}),
  }));
  const [addressErrors, setAddressErrors] = useState({});
  const [useExistingAddress, setUseExistingAddress] = useState(null);
  // The user id whose saved-address choice has been settled (draft or default),
  // so a later profile update never silently swaps the address picked here.
  const [addressHydratedFor, setAddressHydratedFor] = useState(null);

  useEffect(() => {
    const loadShipping = async () => {
      try {
        // Storefront endpoint (active methods only) — never the admin-scoped
        // method, which needs an admin token on the Laravel branch.
        const methods = await apiService.shipping.getMethods();
        const active = methods.filter((m) => m.isActive !== false);
        setShippingMethods(active);
        if (active.length > 0) {
          const saved = draftRef.current?.shippingId;
          setSelectedShipping(active.find((m) => saved != null && m.id === saved) || active[0]);
        }
      } catch (e) { console.error("Load shipping methods error:", e); }
      finally { setShippingLoaded(true); }
    };
    loadShipping();
  }, []);

  // Load the signed-in customer's store-credit balance so it can be applied here.
  useEffect(() => {
    if (!user?.id) { setWalletBalance(0); return; }
    let active = true;
    (async () => {
      try {
        const balance = await apiService.wallet.getBalance(user.id);
        if (active) setWalletBalance(Number(balance) || 0);
      } catch (e) { console.error("Load wallet balance error:", e); }
    })();
    return () => { active = false; };
  }, [user]);

  useEffect(() => {
    if (user) {
      setShippingAddress((prev) => ({
        ...prev,
        firstName: prev.firstName || user.firstName || "",
        lastName: prev.lastName || user.lastName || "",
        phone: prev.phone || user.phone || "",
      }));
      if (addressHydratedFor === user.id) {
        // Already settled for this account — only refresh the selected saved
        // address's details if the profile changed underneath it.
        setUseExistingAddress((prev) =>
          prev ? user.addresses?.find((a) => a.id === prev.id) || prev : prev
        );
        return;
      }
      const saved = draftRef.current;
      const ownDraft = saved && (saved.userId == null || saved.userId === user.id);
      if (saved && !ownDraft) {
        // Another account's draft in this tab — never show its address here.
        setShippingAddress({
          firstName: user.firstName || "", lastName: user.lastName || "",
          phone: user.phone || "", addressLine1: "", addressLine2: "",
          city: "", state: "", postalCode: "", country: "India",
        });
      }
      if (ownDraft && saved.addressMode === "new") {
        setUseExistingAddress(null);
      } else if (user.addresses?.length > 0) {
        const fromDraft = ownDraft && saved.addressMode === "saved"
          ? user.addresses.find((a) => a.id === saved.savedAddressId)
          : null;
        const defaultAddr = user.addresses.find((a) => a.isDefault) || user.addresses[0];
        setUseExistingAddress(fromDraft || defaultAddr);
      }
      setAddressHydratedFor(user.id);
    }
  }, [user, addressHydratedFor]);

  // Keep the draft current as the shopper types and chooses.
  useEffect(() => {
    if (orderDoneRef.current || cartItems.length === 0) return;
    writeDraft({
      userId: user?.id ?? null,
      shippingAddress,
      addressMode: useExistingAddress ? "saved" : "new",
      savedAddressId: useExistingAddress?.id ?? null,
      shippingId: selectedShipping?.id ?? draftRef.current?.shippingId ?? null,
      paymentMethod,
    });
  }, [user, shippingAddress, useExistingAddress, selectedShipping, paymentMethod, cartItems.length]);

  // A step reached through history, a refresh or a pasted URL still has to
  // meet the same gates handleNext enforces. Once auth and the address have
  // settled, anything that is not satisfied sends the shopper back to the
  // first step that needs them (replacing, so Back is not a loop).
  useEffect(() => {
    if (step === 0 || authLoading) return;
    if (!isAuthenticated) { setStep(0, { replace: true }); return; }
    if (step < 2 || addressHydratedFor !== user?.id) return;
    if (!isAddressComplete(useExistingAddress || shippingAddress)) {
      setStep(1, { replace: true });
      return;
    }
    if (shippingLoaded && !selectedShipping) setStep(1, { replace: true });
    // setStep is recreated each render; the inputs below are what matter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, authLoading, isAuthenticated, user, addressHydratedFor, useExistingAddress,
      shippingAddress, shippingLoaded, selectedShipping]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [step]);

  // ── Order math ────────────────────────────────────────────────────────────
  // total = subtotal − discount + shipping + tax (added only when the store
  // prices tax-exclusively), with tax figured on the discounted subtotal. The
  // same rounded figures are stored on the order so Confirmation, Order History
  // and Admin all display exactly what was charged.
  const subtotal = getCartTotal();
  const { discount: couponDiscount, capped: couponCapped } = couponDiscountFor(couponApplied, subtotal);
  const shippingCost = selectedShipping
    ? selectedShipping.rateType === "free" || (selectedShipping.freeAbove && subtotal >= selectedShipping.freeAbove) ? 0 : selectedShipping.flatRate
    : 0;
  // Tax rate and whether listed prices already carry it both come from
  // Settings > General.
  //   exclusive (default) — tax is computed on the discounted subtotal and
  //                         ADDED to the total.
  //   inclusive           — the same tax is already inside the prices, so it is
  //                         extracted for the receipt line and NOT added again.
  const taxableBase = Math.max(0, subtotal - couponDiscount);
  const taxAmount = taxIncluded
    ? Math.round(taxableBase - taxableBase / (1 + taxRatePct / 100))
    : Math.round(taxableBase * (taxRatePct / 100));
  const total =
    subtotal - couponDiscount + shippingCost + (taxIncluded ? 0 : taxAmount);

  // Store credit is applied LAST, against the grand total (it behaves like a
  // prepaid gift card — after discounts, shipping and tax). The customer can
  // apply up to their balance, capped by the order total; the remainder, if
  // any, is collected via the chosen payment method. (See PR notes.)
  const maxApplicableCredit = Math.min(walletBalance, total);
  const storeCreditApplied = applyStoreCredit
    ? Math.min(Math.max(0, Math.round(creditAmount)), maxApplicableCredit)
    : 0;
  const amountPayable = Math.max(0, total - storeCreditApplied);
  const fullyCovered = storeCreditApplied > 0 && amountPayable === 0;

  // COD availability comes from store settings, bounded by the amount actually
  // collected on delivery (the payable remainder after store credit).
  const codEnabled = paymentCfg.codEnabled !== false;
  const codMinOrder = Number(paymentCfg.codMinOrder) || 0;
  // ZERO IS "NO MAXIMUM", NOT A ZERO-RUPEE CAP. Admin > Settings > Payment says
  // so in as many words ("0 = no maximum"), it is the field's own default, and
  // it is what db.json seeds — so `?? null` (which only falls back on null and
  // undefined) kept a stored 0 as a real bound and made `amountPayable <=
  // codMaxOrder` false for every order that costs anything. COD was offered in
  // the rail ("Cash on delivery available", which reads codEnabled) and then
  // shown disabled at the payment step under "Available for orders up to
  // ₹0.00". Found by the Prompt 39 regression.
  const codMaxOrder = Number(paymentCfg.codMaxOrder) > 0 ? Number(paymentCfg.codMaxOrder) : null;
  const codAvailable = codEnabled && amountPayable > 0 &&
    amountPayable >= codMinOrder && (codMaxOrder == null || amountPayable <= codMaxOrder);

  // Nothing left to collect: store credit covers the order (`fullyCovered`), or
  // the order itself comes to zero (a coupon for the full amount). Neither
  // needs a payment method.
  const nothingDue = amountPayable === 0;
  // With the online methods off, a zero-total order has no method to choose at
  // all (Cash on Delivery needs something to collect), so the list gives way to
  // a line saying so. With them on, the list behaves exactly as it always has.
  const noMethodNeeded = nothingDue && !fullyCovered && !ONLINE_PAYMENTS_ENABLED;
  // Can this order be paid for as things stand? The gate for leaving the
  // payment step and for placing the order.
  const paymentReady =
    nothingDue || (paymentMethod === "cod" ? codAvailable : ONLINE_PAYMENTS_ENABLED);

  // The handling fee the store charges for paying at the door. Added only when
  // COD is the method actually chosen, so switching methods re-prices honestly.
  const codFee = paymentMethod === "cod" && codAvailable ? paymentCfg.codFee || 0 : 0;
  const amountDue = amountPayable + codFee;

  // If totals shift (qty/coupon/shipping) and COD falls out of range, move the
  // selection back to card rather than letting an invalid method be submitted.
  // Only when there IS a card to move to: with the online methods off, Cash on
  // Delivery stays selected and `paymentReady` holds the step instead.
  useEffect(() => {
    if (ONLINE_PAYMENTS_ENABLED && paymentMethod === "cod" && !codAvailable) setPaymentMethod("card");
  }, [paymentMethod, codAvailable]);

  // "No way to pay" is only worth saying while it is true.
  useEffect(() => {
    if (paymentReady) setPaymentError("");
  }, [paymentReady]);

  // Keep the chosen credit amount within the current applicable maximum — e.g.
  // when the cart total drops after removing an item or a coupon — so the input
  // never displays (or submits) more than can actually be applied.
  useEffect(() => {
    if (applyStoreCredit && creditAmount > maxApplicableCredit) {
      setCreditAmount(maxApplicableCredit);
    }
  }, [applyStoreCredit, creditAmount, maxApplicableCredit]);

  // A coupon only stays applied while the cart still meets its minimum.
  useEffect(() => {
    if (couponApplied && subtotal < (couponApplied.minOrderAmount || 0)) {
      setCouponApplied(null);
      setCouponCode("");
      setCouponError(
        `${couponApplied.code} was removed — it needs a minimum order of ${formatCurrency(couponApplied.minOrderAmount)}.`
      );
    }
    // See the drawer: the setter comes from the cart context now.
  }, [subtotal, couponApplied, setCouponApplied]);

  const applyCoupon = async () => {
    setCouponError("");
    if (!couponCode.trim()) { setCouponError("Enter a coupon code"); return; }
    try {
      const coupon = await apiService.coupons.validate(couponCode.trim(), subtotal);
      setCouponApplied(coupon);
    } catch (e) {
      setCouponError(getErrorMessage(e) || "Invalid coupon");
      setCouponApplied(null);
    }
  };

  const removeCoupon = () => {
    setCouponCode("");
    setCouponApplied(null);
    setCouponError("");
  };

  /**
   * The address fields in the order they are read, so a failed validation can
   * send the visitor to the FIRST thing that is wrong rather than to the top.
   * The ids are the inputs' own (see the panel below).
   */
  const ADDRESS_FIELD_ORDER = [
    ["firstName", "ship-first"],
    ["lastName", "ship-last"],
    ["phone", "ship-phone"],
    ["addressLine1", "ship-line1"],
    ["city", "ship-city"],
    ["state", "ship-state"],
    ["postalCode", "ship-postal"],
  ];

  const validateAddress = () => {
    const addr = useExistingAddress || shippingAddress;
    const errs = {};
    if (!addr.firstName?.trim()) errs.firstName = "Required";
    if (!addr.lastName?.trim()) errs.lastName = "Required";
    if (!addr.phone?.trim()) errs.phone = "Required";
    if (!addr.addressLine1?.trim()) errs.addressLine1 = "Required";
    if (!addr.city?.trim()) errs.city = "Required";
    if (!addr.state?.trim()) errs.state = "Required";
    if (!addr.postalCode?.trim()) errs.postalCode = "Required";
    setAddressErrors(errs);

    // THE ERROR HAS TO REACH THE PERSON WHO CANNOT SEE IT (Prompt 38). Every
    // field already carries `aria-invalid` and an `aria-describedby` pointing
    // at its message, which satisfies 3.3.1 on paper — but with focus left on
    // the button a screen-reader user is told nothing at all, and a keyboard
    // visitor has to Shift+Tab back up the form hunting for whichever field
    // failed. Moving focus to the first invalid input reads its label, its
    // invalid state and its message in one go, and puts the caret where the
    // work is. After the paint, so the message exists to be read.
    const firstBad = ADDRESS_FIELD_ORDER.find(([key]) => errs[key]);
    if (firstBad) {
      requestAnimationFrame(() => {
        const input = document.getElementById(firstBad[1]);
        if (input) input.focus({ preventScroll: false });
      });
    }

    return Object.keys(errs).length === 0;
  };

  // ── The TBA guard (additive, Prompt 29) ───────────────────────────────────
  // A line the store cannot charge for must never reach `createOrder`: a zero
  // or non-numeric price would check out as a free order. The UI cannot create
  // one, but a cart restored from localStorage or merged from the API can carry
  // one, so step 0 drops it and says so instead of continuing.
  const unpricedLines = cartItems.filter((item) => !isChargeable(item));

  const dropUnpricedLines = () => {
    if (unpricedLines.length === 0) return false;
    const count = unpricedLines.length;
    unpricedLines.forEach((item) => removeFromCart(item.id));
    fireAlert({
      toast: true,
      position: "bottom-end",
      icon: "warning",
      title: "Removed from your order",
      text: `${count === 1 ? "One item has" : `${count} items have`} no price yet and cannot be checked out.`,
      showConfirmButton: false,
      timer: 4000,
      timerProgressBar: true,
    });
    return true;
  };

  const handleNext = () => {
    if (step === 0) {
      if (cartItems.length === 0) return;
      if (dropUnpricedLines()) return;
      if (!isAuthenticated) { openAuthModal("login"); return; }
      setStep(1);
    } else if (step === 1) {
      if (!validateAddress()) return;
      if (!selectedShipping) { setShippingError("Please select a shipping method."); return; }
      setShippingError("");
      setStep(2);
    } else if (step === 2) {
      if (!paymentReady) { setPaymentError(NO_PAYMENT_METHOD_MESSAGE); return; }
      setStep(3);
    } else {
      // Review can be reached by history or a refresh, so the gate is repeated.
      if (!paymentReady) {
        setPaymentError(NO_PAYMENT_METHOD_MESSAGE);
        setStep(2);
        return;
      }
      placeOrder();
    }
  };

  const placeOrder = async () => {
    setIsProcessing(true);
    setOrderFailed(false);
    setOrderFailReason("");
    try {
      const addr = useExistingAddress || shippingAddress;
      const orderData = {
        items: cartItems.map((item) => ({
          productId: item.productId, variantId: item.variantId,
          name: `${item.name}${item.variantName ? ` - ${item.variantName}` : ""}`,
          image: item.image, sku: item.sku || "", price: item.price,
          quantity: item.quantity, subtotal: item.price * item.quantity,
        })),
        shippingAddress: addr,
        billingAddress: addr,
        subtotal,
        discountAmount: couponDiscount,
        couponCode: couponApplied?.code || null,
        shippingAmount: shippingCost,
        taxAmount,
        codFee,
        total: total + codFee,
        // Store credit applied at checkout, and what's left for the gateway.
        storeCreditUsed: storeCreditApplied,
        amountPayable: amountDue,
        // A fully store-credit order needs no further payment, so it is "paid"
        // via store credit; otherwise the chosen method settles the remainder.
        // An order that comes to zero has nothing to collect either, so it is
        // "paid" too rather than a cash-on-delivery order waiting on ₹0.
        paymentMethod: fullyCovered ? "store_credit" : paymentMethod,
        paymentStatus: nothingDue ? "paid" : paymentMethod === "cod" ? "pending" : "paid",
        fulfillmentStatus: "unfulfilled",
        shippingStatus: "pending",
        trackingNumber: null,
        notes: "",
      };

      const result = await createOrder(orderData);
      if (result.success) {
        setOrderPlaced(result.order);
        clearCart({ silent: true });
        orderDoneRef.current = true;
        clearDraft();
        const orderNum = result.order.orderNumber || result.order.id;
        // Replace the Review entry so Back from the confirmation never offers
        // to place the same order again.
        navigate(`/order-confirmation/${orderNum}`, { replace: true });
      } else {
        setOrderFailReason(result.reason || "");
        setOrderFailed(true);
      }
    } catch (e) {
      console.error("Order error:", e);
      setOrderFailed(true);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleAddressChange = (e) => {
    const { name, value } = e.target;
    setShippingAddress((prev) => ({ ...prev, [name]: value }));
    if (addressErrors[name]) setAddressErrors((prev) => ({ ...prev, [name]: "" }));
  };

  // ═══════════════════════════════════════════════════════════════════════════
  // EMPTY STATE
  // ═══════════════════════════════════════════════════════════════════════════
  if (cartItems.length === 0 && !orderPlaced) {
    return (
      <div className={styles.page}>
        <section className={`sf-section ${styles.container}`}>
          <div className="sf-container">
            <SectionHeading
              as="h1"
              eyebrow="Checkout"
              title="Your cart is empty"
              lede="There is nothing to check out yet."
            />
            <EmptyState
              className={styles.state}
              title="Nothing here yet"
              text="Add something to your cart and it will be waiting here."
              icon="mdi:shopping-outline"
              actions={<Button to={ROUTES.SHOP}>Continue shopping</Button>}
            />
          </div>
        </section>
      </div>
    );
  }

  const reviewAddress = useExistingAddress || shippingAddress;
  const selectedPaymentOption = PAYMENT_OPTIONS.find((pm) => pm.id === paymentMethod);
  const SelectedPaymentMark = selectedPaymentOption?.Mark;
  const reviewEta = etaFor(selectedShipping);
  const itemCount = getCartItemCount();
  const itemWord = itemCount === 1 ? "item" : "items";

  // The inline form a method opens beneath itself. Mock fields only — there is
  // no gateway on this branch, so nothing here is read, validated or submitted;
  // they exist so the step reads like the real counter. Returns null for a
  // method that asks nothing, which keeps the expanded area from opening empty.
  const payFormFor = (id) => {
    if (id === "card") {
      return (
        <>
          <div className={styles.formGroup}>
            <label htmlFor="pay-card-number">Card number</label>
            <input
              id="pay-card-number"
              type="text"
              inputMode="numeric"
              autoComplete="cc-number"
              placeholder="1234 5678 9012 3456"
              maxLength={19}
            />
          </div>
          <div className={styles.formRow}>
            <div className={styles.formGroup}>
              <label htmlFor="pay-card-expiry">Expiry</label>
              <input
                id="pay-card-expiry"
                type="text"
                inputMode="numeric"
                autoComplete="cc-exp"
                placeholder="MM/YY"
                maxLength={5}
              />
            </div>
            <div className={styles.formGroup}>
              <label htmlFor="pay-card-cvv">CVV</label>
              <input
                id="pay-card-cvv"
                type="password"
                inputMode="numeric"
                autoComplete="cc-csc"
                placeholder="&bull;&bull;&bull;"
                maxLength={4}
              />
            </div>
          </div>
          <div className={styles.formGroup}>
            <label htmlFor="pay-card-name">Name on card</label>
            <input
              id="pay-card-name"
              type="text"
              autoComplete="cc-name"
              placeholder="Full name"
            />
          </div>
        </>
      );
    }
    if (id === "upi") {
      return (
        <div className={styles.formGroup}>
          <label htmlFor="pay-upi-id">UPI ID</label>
          <input
            id="pay-upi-id"
            type="text"
            inputMode="email"
            autoComplete="off"
            placeholder="name@upi"
          />
        </div>
      );
    }
    if (id === "net_banking") {
      return (
        <div className={styles.formGroup}>
          <label htmlFor="pay-bank">Bank</label>
          <select id="pay-bank" defaultValue="State Bank of India">
            <option>State Bank of India</option>
            <option>HDFC Bank</option>
            <option>ICICI Bank</option>
            <option>Axis Bank</option>
            <option>Kotak Mahindra Bank</option>
            <option>Punjab National Bank</option>
          </select>
        </div>
      );
    }
    if (id === "cod") {
      return (
        <p className={styles.payNote}>
          Pay in cash when the parcel is handed to you —{" "}
          {formatCurrency(amountDue)} collected at the door.
        </p>
      );
    }
    return null;
  };

  // The shared in-place swap from theme/motion.js — the same fade-and-short-
  // rise the PDP's tab panels and Profile's sections use. Reduced motion swaps
  // instantly. The AnimatePresence around the steps is untouched: only the
  // timing moved.
  const stepMotion = collapse(shouldReduceMotion);

  // The assurance line under the rail. Store-attested facts ONLY — the returns
  // window from STOREFRONT_CONFIG, COD from the live payment settings, the
  // store's own care address. Nothing here implies live demand or urgency, and
  // a fact whose source is empty simply doesn't appear.
  const assurances = [
    STOREFRONT_CONFIG.returnsWindowDays > 0
      ? `${STOREFRONT_CONFIG.returnsWindowDays}-day returns`
      : null,
    codEnabled ? "Cash on delivery available" : null,
    storeEmail ? `Questions? ${storeEmail}` : null,
  ].filter(Boolean);

  // The store's own words for how tax sits in its prices — "inclusive of all
  // taxes" for the LAMIKAA packs, "exclusive of 18% tax, which is calculated at
  // checkout" for a store that prices the other way. One source, so the rail,
  // the PDP and the policies can never phrase it differently.
  const taxSentence = fillCopy("Prices are {taxNote}.");

  const ctaLabel = isProcessing
    ? "Placing your order…"
    : step === 0
    ? isAuthenticated
      ? "Continue to shipping"
      : "Sign in to continue"
    : step === 1
    ? "Continue to payment"
    : step === 2
    ? "Review order"
    : "Place order";

  return (
    <div className={styles.page}>
      <section className={`sf-section ${styles.container}`}>
        <div className="sf-container">
          <SectionHeading
            as="h1"
            eyebrow={`Step ${step + 1} of ${STEPS.length}`}
            title="Checkout"
          />

          {/* The step line: four gradient-ringed numerals joined by hairlines.
              A gold check behind you, the ring where you stand. */}
          <nav className={styles.stepline} aria-label="Checkout progress">
            <ol className={styles.steplineList}>
              {STEPS.map((s, i) => {
                const done = i < step;
                const current = i === step;
                return (
                  <li
                    key={s}
                    className={`${styles.stepItem} ${done ? styles.stepDone : ""} ${current ? styles.stepCurrent : ""}`}
                    aria-current={current ? "step" : undefined}
                  >
                    <Chip variant="step" className={styles.stepChip}>
                      {done ? <CheckMark /> : i + 1}
                    </Chip>
                    <span className={styles.stepName}>{s}</span>
                    <span className="sf-visually-hidden">
                      {done ? " — completed" : current ? " — current step" : " — not started"}
                    </span>
                  </li>
                );
              })}
            </ol>
          </nav>

          <div className={styles.layout}>
            {/* ── The content column ───────────────────────────────────── */}
            <div className={styles.steps}>
              <AnimatePresence mode="wait">
                {/* ═════════════════════════════════════════════════════════
                    STEP 0 — CART
                    ═════════════════════════════════════════════════════ */}
                {step === 0 && (
                  <motion.div key="cart" {...stepMotion}>
                    <GlassCard padding="lg" className={styles.card}>
                      <h2 className={styles.sectionTitle}>Your cart</h2>
                      <p className={styles.sectionNote}>
                        {itemCount} {itemWord} ready to check out.
                      </p>

                      <ul className={styles.lines}>
                        {cartItems.map((item) => (
                          <li key={item.id} className={styles.line}>
                            <div className={`sf-plate ${styles.plate}`}>
                              <img
                                src={lineThumb(item, 240)}
                                alt=""
                                loading="lazy"
                                onError={onImageError}
                              />
                            </div>

                            <div className={styles.lineBody}>
                              <h3 className={styles.lineName}>{item.name}</h3>
                              {item.variantName && (
                                <span className={styles.lineVariant}>{item.variantName}</span>
                              )}
                              <span className={styles.lineUnit}>
                                {formatCurrency(item.price)} each
                              </span>

                              <div className={styles.lineFoot}>
                                <QuantityStepper
                                  value={item.quantity}
                                  min={1}
                                  max={stockCap(item)}
                                  onChange={(next) => updateQuantity(item.id, next)}
                                />
                                <span className={styles.lineTotal}>
                                  {formatCurrency(item.price * item.quantity)}
                                </span>
                              </div>
                            </div>

                            <Button
                              variant="icon"
                              size="sm"
                              icon="mdi:close"
                              srLabel={`Remove ${item.name} from cart`}
                              className={styles.remove}
                              onClick={() => removeFromCart(item.id)}
                            />
                          </li>
                        ))}
                      </ul>

                      {/* Promo code */}
                      <div className={styles.promo}>
                        <h3 className={styles.blockTitle}>Have a code?</h3>
                        {couponApplied ? (
                          <div className={styles.couponChip}>
                            <Icon icon="mdi:ticket-confirmation-outline" aria-hidden="true" />
                            <span className={styles.couponCode}>{couponApplied.code}</span>
                            <span className={styles.couponValue}>
                              &minus;{formatCurrency(couponDiscount)}
                            </span>
                            <Button
                              variant="icon"
                              size="sm"
                              icon="mdi:close"
                              srLabel={`Remove coupon ${couponApplied.code}`}
                              className={styles.couponRemove}
                              onClick={removeCoupon}
                            />
                          </div>
                        ) : (
                          <div className={styles.promoField}>
                            <label className="sf-visually-hidden" htmlFor="checkout-coupon">
                              Coupon code
                            </label>
                            <input
                              id="checkout-coupon"
                              type="text"
                              className={styles.promoInput}
                              placeholder="Enter code"
                              value={couponCode}
                              autoComplete="off"
                              autoCapitalize="characters"
                              spellCheck="false"
                              onChange={(e) => { setCouponCode(e.target.value.toUpperCase()); setCouponError(""); }}
                              aria-invalid={couponError ? true : undefined}
                              aria-describedby={describedBy(couponError && "checkout-coupon-msg")}
                            />
                            <Button
                              variant="secondary"
                              size="sm"
                              className={styles.promoApply}
                              onClick={applyCoupon}
                            >
                              Apply
                            </Button>
                          </div>
                        )}
                        {/* Both notes arrive without the customer asking — a cap
                            applied silently, or a coupon dropped because the cart
                            fell under its minimum — so the region announces them
                            politely rather than leaving them for the eye alone. */}
                        <div aria-live="polite">
                          {couponApplied && couponCapped && (
                            <p className={styles.promoMsg}>
                              Capped at this coupon&rsquo;s maximum discount of{" "}
                              {formatCurrency(couponApplied.maxDiscount)}.
                            </p>
                          )}
                          {couponError && (
                            <p
                              id="checkout-coupon-msg"
                              className={`${styles.promoMsg} ${styles.promoError}`}
                            >
                              <Icon icon="mdi:alert-circle-outline" aria-hidden="true" />
                              {couponError}
                            </p>
                          )}
                        </div>
                      </div>

                      {/* The gate, said kindly. Continue opens the same AuthModal;
                          the cart survives the login and merges into the account. */}
                      {!isAuthenticated && (
                        <div className={styles.gate}>
                          <p className={styles.gateText}>
                            <span className={styles.gateLead}>Sign in to continue.</span>
                            <span className={styles.gateNote}>
                              Your cart stays exactly as it is. Signing in keeps it
                              with your account, alongside your saved addresses and
                              past orders.
                            </span>
                          </p>
                          <Button
                            variant="secondary"
                            className={styles.gateBtn}
                            onClick={() => openAuthModal("login")}
                          >
                            Sign in
                          </Button>
                        </div>
                      )}
                    </GlassCard>
                  </motion.div>
                )}

                {/* ═════════════════════════════════════════════════════════
                    STEP 1 — SHIPPING
                    ═════════════════════════════════════════════════════ */}
                {step === 1 && (
                  <motion.div key="shipping" {...stepMotion}>
                    <GlassCard padding="lg" className={styles.card}>
                      <h2 className={styles.sectionTitle}>Shipping</h2>
                      <p className={styles.sectionNote}>Where should we send it?</p>

                      {user?.addresses?.length > 0 && (
                        <div className={styles.block}>
                          <h3 className={styles.blockTitle}>Saved addresses</h3>
                          <div className={styles.options}>
                            {user.addresses.map((addr, i) => (
                              <label
                                key={addr.id ?? i}
                                className={`${styles.option} ${useExistingAddress?.id === addr.id ? styles.optionSelected : ""}`}
                              >
                                <input
                                  type="radio"
                                  name="savedAddress"
                                  className={styles.control}
                                  checked={useExistingAddress?.id === addr.id}
                                  onChange={() => { setUseExistingAddress(addr); setAddressErrors({}); }}
                                />
                                <span className={`${styles.box} ${styles.boxRound}`} aria-hidden="true" />
                                <span className={styles.optionCopy}>
                                  <span className={styles.addrHead}>
                                    <span className={styles.optionName}>{addr.label || "Address"}</span>
                                    {addr.isDefault && (
                                      <span className={styles.addrDefault}>Default</span>
                                    )}
                                  </span>
                                  <span className={styles.optionDesc}>
                                    {addr.firstName} {addr.lastName}
                                  </span>
                                  <span className={styles.optionMeta}>
                                    {addr.addressLine1}, {addr.city}, {addr.state} - {addr.postalCode}
                                  </span>
                                  <span className={styles.optionMeta}>{addr.phone}</span>
                                </span>
                              </label>
                            ))}
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            icon="mdi:plus"
                            className={styles.newAddressBtn}
                            onClick={() => setUseExistingAddress(null)}
                            aria-expanded={!useExistingAddress}
                            aria-controls="checkout-address-form"
                          >
                            Add new address
                          </Button>
                        </div>
                      )}

                      {!useExistingAddress && (
                        <div id="checkout-address-form" className={styles.block}>
                          {user?.addresses?.length > 0 && (
                            <h3 className={styles.blockTitle}>New address</h3>
                          )}
                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label htmlFor="ship-first">First name *</label>
                              <input
                                id="ship-first"
                                type="text"
                                name="firstName"
                                autoComplete="given-name"
                                value={shippingAddress.firstName}
                                onChange={handleAddressChange}
                                className={addressErrors.firstName ? styles.inputError : ""}
                                aria-invalid={addressErrors.firstName ? true : undefined}
                                aria-describedby={describedBy(addressErrors.firstName && "ship-first-error")}
                              />
                              {addressErrors.firstName && (
                                <FieldError id="ship-first-error">{addressErrors.firstName}</FieldError>
                              )}
                            </div>
                            <div className={styles.formGroup}>
                              <label htmlFor="ship-last">Last name *</label>
                              <input
                                id="ship-last"
                                type="text"
                                name="lastName"
                                autoComplete="family-name"
                                value={shippingAddress.lastName}
                                onChange={handleAddressChange}
                                className={addressErrors.lastName ? styles.inputError : ""}
                                aria-invalid={addressErrors.lastName ? true : undefined}
                                aria-describedby={describedBy(addressErrors.lastName && "ship-last-error")}
                              />
                              {addressErrors.lastName && (
                                <FieldError id="ship-last-error">{addressErrors.lastName}</FieldError>
                              )}
                            </div>
                          </div>

                          <div className={styles.formGroup}>
                            <label htmlFor="ship-phone">Phone *</label>
                            <input
                              id="ship-phone"
                              type="tel"
                              name="phone"
                              autoComplete="tel"
                              value={shippingAddress.phone}
                              onChange={handleAddressChange}
                              placeholder="+91 …"
                              className={addressErrors.phone ? styles.inputError : ""}
                              aria-invalid={addressErrors.phone ? true : undefined}
                              aria-describedby={describedBy(addressErrors.phone && "ship-phone-error")}
                            />
                            {addressErrors.phone && (
                              <FieldError id="ship-phone-error">{addressErrors.phone}</FieldError>
                            )}
                          </div>

                          <div className={styles.formGroup}>
                            <label htmlFor="ship-line1">Address line 1 *</label>
                            <input
                              id="ship-line1"
                              type="text"
                              name="addressLine1"
                              autoComplete="address-line1"
                              value={shippingAddress.addressLine1}
                              onChange={handleAddressChange}
                              placeholder="House/Flat No., Building, Street"
                              className={addressErrors.addressLine1 ? styles.inputError : ""}
                              aria-invalid={addressErrors.addressLine1 ? true : undefined}
                              aria-describedby={describedBy(addressErrors.addressLine1 && "ship-line1-error")}
                            />
                            {addressErrors.addressLine1 && (
                              <FieldError id="ship-line1-error">{addressErrors.addressLine1}</FieldError>
                            )}
                          </div>

                          <div className={styles.formGroup}>
                            <label htmlFor="ship-line2">Address line 2</label>
                            <input
                              id="ship-line2"
                              type="text"
                              name="addressLine2"
                              autoComplete="address-line2"
                              value={shippingAddress.addressLine2}
                              onChange={handleAddressChange}
                              placeholder="Landmark, Area (optional)"
                            />
                          </div>

                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label htmlFor="ship-city">City *</label>
                              <input
                                id="ship-city"
                                type="text"
                                name="city"
                                autoComplete="address-level2"
                                value={shippingAddress.city}
                                onChange={handleAddressChange}
                                className={addressErrors.city ? styles.inputError : ""}
                                aria-invalid={addressErrors.city ? true : undefined}
                                aria-describedby={describedBy(addressErrors.city && "ship-city-error")}
                              />
                              {addressErrors.city && (
                                <FieldError id="ship-city-error">{addressErrors.city}</FieldError>
                              )}
                            </div>
                            <div className={styles.formGroup}>
                              <label htmlFor="ship-state">State *</label>
                              <input
                                id="ship-state"
                                type="text"
                                name="state"
                                autoComplete="address-level1"
                                value={shippingAddress.state}
                                onChange={handleAddressChange}
                                className={addressErrors.state ? styles.inputError : ""}
                                aria-invalid={addressErrors.state ? true : undefined}
                                aria-describedby={describedBy(addressErrors.state && "ship-state-error")}
                              />
                              {addressErrors.state && (
                                <FieldError id="ship-state-error">{addressErrors.state}</FieldError>
                              )}
                            </div>
                          </div>

                          <div className={styles.formRow}>
                            <div className={styles.formGroup}>
                              <label htmlFor="ship-postal">Postal code *</label>
                              <input
                                id="ship-postal"
                                type="text"
                                name="postalCode"
                                autoComplete="postal-code"
                                inputMode="numeric"
                                value={shippingAddress.postalCode}
                                onChange={handleAddressChange}
                                className={addressErrors.postalCode ? styles.inputError : ""}
                                aria-invalid={addressErrors.postalCode ? true : undefined}
                                aria-describedby={describedBy(addressErrors.postalCode && "ship-postal-error")}
                              />
                              {addressErrors.postalCode && (
                                <FieldError id="ship-postal-error">{addressErrors.postalCode}</FieldError>
                              )}
                            </div>
                            <div className={styles.formGroup}>
                              {/* Read-only: the store ships within India only.
                                  An owner decision to revisit before shipping
                                  abroad — see PROGRESS.md, Prompt 29. */}
                              <label htmlFor="ship-country">Country</label>
                              <input
                                id="ship-country"
                                type="text"
                                autoComplete="country-name"
                                value={shippingAddress.country}
                                readOnly
                                className={styles.readOnly}
                              />
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Shipping method — the store's own methods, rates and ETAs. */}
                      <div className={styles.block}>
                        <h3 className={styles.blockTitle}>Shipping method</h3>
                        <div className={styles.options}>
                          {shippingMethods.map((method) => {
                            const isFree = method.rateType === "free" || (method.freeAbove && subtotal >= method.freeAbove);
                            const eta = etaFor(method);
                            const freeNote =
                              !isFree && Number(method.freeAbove) > 0
                                ? `Complimentary above ${formatCurrency(method.freeAbove)}`
                                : null;
                            return (
                              <label
                                key={method.id}
                                className={`${styles.option} ${selectedShipping?.id === method.id ? styles.optionSelected : ""}`}
                              >
                                <input
                                  type="radio"
                                  name="shipping"
                                  className={styles.control}
                                  checked={selectedShipping?.id === method.id}
                                  onChange={() => { setSelectedShipping(method); setShippingError(""); }}
                                />
                                <span className={`${styles.box} ${styles.boxRound}`} aria-hidden="true" />
                                <span className={styles.optionCopy}>
                                  <span className={styles.optionName}>{method.name}</span>
                                  {method.description && (
                                    <span className={styles.optionDesc}>{method.description}</span>
                                  )}
                                  {(eta || freeNote) && (
                                    <span className={styles.optionMeta}>
                                      {eta}
                                      {eta && freeNote && <span aria-hidden="true"> &middot; </span>}
                                      {freeNote}
                                    </span>
                                  )}
                                </span>
                                <span className={`${styles.optionCost} ${isFree ? styles.optionFree : ""}`}>
                                  {isFree ? "Complimentary" : formatCurrency(method.flatRate)}
                                </span>
                              </label>
                            );
                          })}
                          {shippingMethods.length === 0 && (
                            <p className={styles.optionsEmpty}>
                              No shipping methods are available right now. Please try again later.
                            </p>
                          )}
                        </div>
                        {shippingError && (
                          <p className={styles.blockError} role="alert">
                            <Icon icon="mdi:alert-circle-outline" aria-hidden="true" />
                            {shippingError}
                          </p>
                        )}
                      </div>
                    </GlassCard>
                  </motion.div>
                )}

                {/* ═════════════════════════════════════════════════════════
                    STEP 2 — PAYMENT
                    Store credit first (it can settle the whole order and remove
                    the question), then the method list. Every rule above this
                    line — the clamps, the COD bounds, `fullyCovered` — is read
                    here, never re-derived.
                    ═════════════════════════════════════════════════════ */}
                {step === 2 && (
                  <motion.div key="payment" {...stepMotion}>
                    <GlassCard padding="lg" className={styles.card}>
                      <h2 className={styles.sectionTitle}>Payment</h2>
                      <p className={styles.sectionNote}>
                        {fullyCovered
                          ? "Nothing further is due on this order."
                          : `${formatCurrency(amountDue)} due on this order.`}
                      </p>

                      {/* ── Store credit ───────────────────────────────────
                          Shown only when there is a balance to spend. The
                          checkbox pre-fills the maximum; the field lets it be
                          trimmed, and the two rows below read straight off the
                          live figures. */}
                      {walletBalance > 0 && (
                        <GlassCard
                          as="section"
                          padding="md"
                          glow="violet"
                          className={styles.credit}
                          aria-labelledby="checkout-credit-title"
                        >
                          <div className={styles.creditHead}>
                            <span className={styles.creditMark} aria-hidden="true">
                              <WalletMark />
                            </span>
                            <div className={styles.creditIntro}>
                              <h3 id="checkout-credit-title" className={styles.creditTitle}>
                                Store credit
                              </h3>
                              <p className={styles.creditBalance}>
                                {formatCurrency(walletBalance)} available
                              </p>
                            </div>
                          </div>

                          <label className={styles.creditToggle}>
                            <input
                              type="checkbox"
                              className={styles.control}
                              checked={applyStoreCredit}
                              onChange={(e) => {
                                const on = e.target.checked;
                                setApplyStoreCredit(on);
                                setCreditAmount(on ? maxApplicableCredit : 0);
                              }}
                            />
                            <span className={styles.box} aria-hidden="true">
                              <CheckMark />
                            </span>
                            <span className={styles.creditToggleLabel}>Apply to this order</span>
                          </label>

                          {applyStoreCredit && (
                            <div className={styles.creditApply}>
                              <div className={styles.formGroup}>
                                <label htmlFor="checkout-credit-amount">Amount to apply</label>
                                <div className={styles.creditInputRow}>
                                  <span className={styles.creditCurrency} aria-hidden="true">
                                    {currencySymbol}
                                  </span>
                                  <input
                                    id="checkout-credit-amount"
                                    type="number"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    min="0"
                                    max={maxApplicableCredit}
                                    step="1"
                                    className={styles.creditInput}
                                    value={creditAmount}
                                    onChange={(e) => {
                                      const n = Number(e.target.value);
                                      setCreditAmount(Number.isFinite(n) ? Math.max(0, n) : 0);
                                    }}
                                    aria-describedby="checkout-credit-max"
                                  />
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    className={styles.creditMax}
                                    onClick={() => setCreditAmount(maxApplicableCredit)}
                                  >
                                    Use max
                                  </Button>
                                </div>
                                <span id="checkout-credit-max" className={styles.creditHint}>
                                  Up to {formatCurrency(maxApplicableCredit)} on this order.
                                </span>
                              </div>

                              <dl className={styles.creditRows}>
                                <div className={styles.creditRow}>
                                  <dt>Store credit applied</dt>
                                  <dd className={styles.creditRowCredit}>
                                    &minus;{formatCurrency(storeCreditApplied)}
                                  </dd>
                                </div>
                                <div className={styles.creditRow}>
                                  <dt>Remaining to pay</dt>
                                  <dd className={styles.creditRowPayable}>
                                    {formatCurrency(amountPayable)}
                                  </dd>
                                </div>
                              </dl>
                            </div>
                          )}
                        </GlassCard>
                      )}

                      {/* The credit settles the whole order: the method list has
                          nothing left to ask, so it does not appear at all. */}
                      {fullyCovered && (
                        <p className={styles.covered}>
                          <span className={styles.coveredLead}>
                            Fully covered by your store credit.
                          </span>
                          <span className={styles.coveredNote}>
                            {formatCurrency(storeCreditApplied)} will be drawn from your
                            balance when the order is placed. Nothing further is due, so no
                            payment method is needed.
                          </span>
                        </p>
                      )}

                      {/* The order itself comes to zero and the only method on
                          offer is Cash on Delivery, which needs something to
                          collect — so there is no list to show either. */}
                      {noMethodNeeded && (
                        <p className={styles.covered}>
                          <span className={styles.coveredLead}>Nothing to pay.</span>
                          <span className={styles.coveredNote}>
                            This order comes to {formatCurrency(0)}, so no payment method
                            is needed.
                          </span>
                        </p>
                      )}

                      {!fullyCovered && !noMethodNeeded && (
                        <div className={styles.block}>
                          <h3 className={styles.blockTitle}>Payment method</h3>
                          <div className={styles.options}>
                            {OFFERED_PAYMENT_OPTIONS.map((pm) => {
                              const isCod = pm.id === "cod";
                              const isDisabled = isCod && !codAvailable;
                              // Copy only — the bounds themselves are decided by
                              // `codAvailable` above and are never restated as logic.
                              const codHint = !codEnabled
                                ? "Currently unavailable"
                                : codMaxOrder == null
                                ? `Available for orders from ${formatCurrency(codMinOrder)}`
                                : codMinOrder > 0
                                ? `Available for orders between ${formatCurrency(codMinOrder)} and ${formatCurrency(codMaxOrder)}`
                                : `Available for orders up to ${formatCurrency(codMaxOrder)}`;
                              const selected = paymentMethod === pm.id;
                              const Mark = pm.Mark;
                              const formId = `pay-form-${pm.id}`;
                              const form = payFormFor(pm.id);
                              return (
                                <div
                                  key={pm.id}
                                  className={`${styles.payRow} ${selected ? styles.payRowSelected : ""} ${isDisabled ? styles.payRowDisabled : ""}`}
                                >
                                  <label className={`${styles.option} ${styles.payHead}`}>
                                    <input
                                      type="radio"
                                      name="payment"
                                      className={styles.control}
                                      value={pm.id}
                                      checked={selected}
                                      disabled={isDisabled}
                                      onChange={() => setPaymentMethod(pm.id)}
                                      aria-describedby={describedBy(selected && form && formId)}
                                    />
                                    <span
                                      className={`${styles.box} ${styles.boxRound}`}
                                      aria-hidden="true"
                                    />
                                    <span className={styles.payMark} aria-hidden="true">
                                      <Mark />
                                    </span>
                                    <span className={styles.optionCopy}>
                                      <span className={styles.optionName}>{pm.label}</span>
                                      <span className={styles.optionDesc}>
                                        {isDisabled
                                          ? codHint
                                          : isCod && paymentCfg.codFee > 0
                                          ? `${pm.desc} — ${formatCurrency(
                                              paymentCfg.codFee
                                            )} handling fee`
                                          : pm.desc}
                                      </span>
                                    </span>
                                  </label>

                                  {selected && !isDisabled && form && (
                                    <div id={formId} className={styles.payForm}>
                                      {form}
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>

                          {paymentError && (
                            <p className={styles.blockError} role="alert">
                              <Icon icon="mdi:alert-circle-outline" aria-hidden="true" />
                              {paymentError}
                            </p>
                          )}

                          {/* The one assurance this store attests to (the catalogue
                              calls it securePayment). Nothing about demand, timing
                              or stock is claimed anywhere on this step. */}
                          <p className={styles.secure}>
                            <span className={styles.secureMark} aria-hidden="true">
                              <LockMark />
                            </span>
                            Secure checkout
                          </p>
                        </div>
                      )}
                    </GlassCard>
                  </motion.div>
                )}

                {/* ═════════════════════════════════════════════════════════
                    STEP 3 — REVIEW & CONFIRM
                    Three blocks, each with the Edit that jumps back to the step
                    that owns it, then the items themselves. The order is placed
                    by the one primary CTA in the nav row below — one Place order
                    control on the page, not two.
                    ═════════════════════════════════════════════════════ */}
                {step === 3 && (
                  <motion.div key="review" {...stepMotion}>
                    <GlassCard padding="lg" className={styles.card}>
                      <h2 className={styles.sectionTitle}>Review</h2>
                      <p className={styles.sectionNote}>
                        {itemCount} {itemWord}
                        <span aria-hidden="true"> &middot; </span>
                        {fullyCovered
                          ? "settled with store credit."
                          : `${formatCurrency(amountDue)} to pay.`}
                      </p>

                      <div className={styles.recap}>
                        <section className={styles.recapBlock}>
                          <div className={styles.recapHead}>
                            <h3 className={styles.recapTitle}>Ship to</h3>
                            <Button
                              variant="ghost"
                              size="sm"
                              className={styles.recapEdit}
                              onClick={() => setStep(1)}
                            >
                              Edit
                              <span className="sf-visually-hidden"> shipping address</span>
                            </Button>
                          </div>
                          <p className={styles.recapLead}>
                            {reviewAddress.firstName} {reviewAddress.lastName}
                          </p>
                          <p className={styles.recapLine}>
                            {reviewAddress.addressLine1}
                            {reviewAddress.addressLine2 ? `, ${reviewAddress.addressLine2}` : ""}
                          </p>
                          <p className={styles.recapLine}>
                            {reviewAddress.city}, {reviewAddress.state} &ndash;{" "}
                            {reviewAddress.postalCode}
                          </p>
                          <p className={styles.recapLine}>{reviewAddress.country}</p>
                          <p className={styles.recapLine}>{reviewAddress.phone}</p>
                        </section>

                        <section className={styles.recapBlock}>
                          <div className={styles.recapHead}>
                            <h3 className={styles.recapTitle}>Delivery method</h3>
                            <Button
                              variant="ghost"
                              size="sm"
                              className={styles.recapEdit}
                              onClick={() => setStep(1)}
                            >
                              Edit
                              <span className="sf-visually-hidden"> delivery method</span>
                            </Button>
                          </div>
                          <p className={styles.recapLead}>{selectedShipping?.name}</p>
                          {selectedShipping?.description && (
                            <p className={styles.recapLine}>{selectedShipping.description}</p>
                          )}
                          {reviewEta && <p className={styles.recapLine}>{reviewEta}</p>}
                          <p
                            className={`${styles.recapLine} ${shippingCost === 0 ? styles.recapFree : ""}`}
                          >
                            {shippingCost === 0 ? "Complimentary" : formatCurrency(shippingCost)}
                          </p>
                        </section>

                        <section className={styles.recapBlock}>
                          <div className={styles.recapHead}>
                            <h3 className={styles.recapTitle}>Payment</h3>
                            <Button
                              variant="ghost"
                              size="sm"
                              className={styles.recapEdit}
                              onClick={() => setStep(2)}
                            >
                              Edit
                              <span className="sf-visually-hidden"> payment method</span>
                            </Button>
                          </div>
                          {fullyCovered ? (
                            <>
                              <p className={styles.recapLead}>
                                <span className={styles.recapMark} aria-hidden="true">
                                  <WalletMark />
                                </span>
                                Store credit
                              </p>
                              <p className={styles.recapLine}>
                                Paid in full with store credit ({formatCurrency(storeCreditApplied)}).
                              </p>
                            </>
                          ) : noMethodNeeded ? (
                            <p className={styles.recapLine}>
                              Nothing to pay on this order, so no payment method is needed.
                            </p>
                          ) : (
                            <>
                              <p className={styles.recapLead}>
                                {SelectedPaymentMark && (
                                  <span className={styles.recapMark} aria-hidden="true">
                                    <SelectedPaymentMark />
                                  </span>
                                )}
                                {selectedPaymentOption?.label}
                              </p>
                              {storeCreditApplied > 0 && (
                                <p className={styles.recapLine}>
                                  Store credit &minus;{formatCurrency(storeCreditApplied)}
                                </p>
                              )}
                              <p className={styles.recapLine}>
                                {paymentMethod === "cod"
                                  ? `${formatCurrency(amountDue)} collected on delivery.`
                                  : `${formatCurrency(amountDue)} charged when you place the order.`}
                              </p>
                            </>
                          )}
                        </section>
                      </div>

                      <div className={styles.block}>
                        <h3 className={styles.blockTitle}>
                          {itemCount} {itemWord}
                        </h3>
                        <ul className={styles.recapList}>
                          {cartItems.map((item) => (
                            <li key={item.id} className={styles.recapItem}>
                              <div className={`sf-plate ${styles.recapThumb}`}>
                                <img
                                  src={lineThumb(item, 160)}
                                  alt=""
                                  loading="lazy"
                                  onError={onImageError}
                                />
                              </div>
                              <div className={styles.recapItemBody}>
                                <h4 className={styles.recapItemName}>{item.name}</h4>
                                {item.variantName && (
                                  <span className={styles.recapItemVariant}>{item.variantName}</span>
                                )}
                                <span className={styles.recapItemQty}>
                                  {item.quantity} &times; {formatCurrency(item.price)}
                                </span>
                              </div>
                              <p className={styles.recapItemTotal}>
                                {formatCurrency(item.price * item.quantity)}
                              </p>
                            </li>
                          ))}
                        </ul>
                      </div>
                    </GlassCard>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Additive (Prompt 29). `createOrder` threw or reported failure —
                  which happens BEFORE anything is charged, so the panel says so
                  rather than leaving the shopper to guess. */}
              {orderFailed && (
                <GlassCard padding="md" className={styles.failure} role="alert">
                  <p className={styles.failureTitle}>
                    <Icon icon="mdi:alert-circle-outline" aria-hidden="true" />
                    We couldn&rsquo;t place your order. Nothing was charged.{" "}
                    {orderFailReason || "Please try again."}
                  </p>
                  <Button
                    variant="secondary"
                    onClick={placeOrder}
                    disabled={isProcessing}
                    className={styles.failureCta}
                  >
                    Try again
                  </Button>
                </GlassCard>
              )}
            </div>

            {/* ── The summary rail ─────────────────────────────────────────
                Sticky beside the content on desktop; a collapsible band sitting
                directly above the CTA on phones. */}
            <aside className={styles.rail} aria-label="Order summary">
              <GlassCard strong padding="lg" className={styles.railCard}>
                <button
                  type="button"
                  className={styles.railToggle}
                  onClick={() => setSummaryOpen((open) => !open)}
                  aria-expanded={summaryOpen}
                  aria-controls="checkout-summary-body"
                >
                  <span className={styles.railToggleLabel}>Order summary</span>
                  <span className={styles.railToggleValue}>
                    {formatCurrency(storeCreditApplied > 0 || codFee > 0 ? amountDue : total)}
                  </span>
                  <Icon
                    icon="mdi:chevron-down"
                    className={`${styles.railChevron} ${summaryOpen ? styles.railChevronOpen : ""}`}
                    aria-hidden="true"
                  />
                </button>

                <h2 className={styles.railTitle}>Order summary</h2>

                <div
                  id="checkout-summary-body"
                  className={`${styles.railBody} ${summaryOpen ? "" : styles.railBodyCollapsed}`}
                >
                  <ul className={styles.railItems}>
                    {cartItems.slice(0, 3).map((item) => (
                      <li key={item.id} className={styles.railItem}>
                        <span className={`sf-plate ${styles.railThumb}`} aria-hidden="true">
                          <img
                            src={lineThumb(item, 96)}
                            alt=""
                            loading="lazy"
                            onError={onImageError}
                          />
                        </span>
                        <span className={styles.railItemName}>
                          {item.name}
                          <span className={styles.railItemQty}> &times;{item.quantity}</span>
                        </span>
                        <span className={styles.railItemValue}>
                          {formatCurrency(item.price * item.quantity)}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {cartItems.length > 3 && (
                    <p className={styles.railMore}>
                      +{cartItems.length - 3} more{" "}
                      {cartItems.length - 3 === 1 ? "item" : "items"}
                    </p>
                  )}

                  <hr className={`sf-hairline ${styles.railRule}`} />

                  <div className={styles.railRow}>
                    <span className={styles.railLabel}>Subtotal</span>
                    <span className={styles.railValue}>{formatCurrency(subtotal)}</span>
                  </div>
                  {couponDiscount > 0 && (
                    <div className={styles.railRow}>
                      <span className={styles.railLabel}>Discount ({couponApplied.code})</span>
                      <span className={`${styles.railValue} ${styles.railDiscount}`}>
                        &minus;{formatCurrency(couponDiscount)}
                      </span>
                    </div>
                  )}
                  <div className={styles.railRow}>
                    <span className={styles.railLabel}>Shipping</span>
                    <span className={`${styles.railValue} ${shippingCost === 0 ? styles.railDiscount : ""}`}>
                      {shippingCost === 0 ? "Complimentary" : formatCurrency(shippingCost)}
                    </span>
                  </div>
                  <div className={styles.railRow}>
                    <span className={styles.railLabel}>Tax</span>
                    <span className={styles.railValue}>{formatCurrency(taxAmount)}</span>
                  </div>

                  {codFee > 0 && (
                    <div className={styles.railRow}>
                      <span className={styles.railLabel}>Cash on delivery fee</span>
                      <span className={styles.railValue}>{formatCurrency(codFee)}</span>
                    </div>
                  )}

                  <hr className={`sf-hairline ${styles.railRule}`} />

                  <div className={styles.railTotalRow}>
                    <span className={styles.railTotalLabel}>Total</span>
                    <span className={styles.railTotalValue}>
                      {formatCurrency(total + codFee)}
                    </span>
                  </div>

                  {taxSentence && <p className={styles.railNote}>{taxSentence}</p>}

                  {storeCreditApplied > 0 && (
                    <>
                      <div className={styles.railRow}>
                        <span className={styles.railLabel}>Store credit</span>
                        <span className={`${styles.railValue} ${styles.railDiscount}`}>
                          &minus;{formatCurrency(storeCreditApplied)}
                        </span>
                      </div>
                      <hr className={`sf-hairline ${styles.railRule}`} />
                      <div className={styles.railTotalRow}>
                        <span className={styles.railTotalLabel}>Amount payable</span>
                        <span className={styles.railTotalValue}>{formatCurrency(amountDue)}</span>
                      </div>
                    </>
                  )}

                  {assurances.length > 0 && (
                    <p className={styles.assurance}>
                      {assurances.map((line, i) => (
                        <React.Fragment key={line}>
                          {i > 0 && <span className={styles.assuranceSep} aria-hidden="true"> · </span>}
                          {line}
                        </React.Fragment>
                      ))}
                    </p>
                  )}
                </div>
              </GlassCard>
            </aside>

            {/* ── The nav row ──────────────────────────────────────────── */}
            <div className={styles.nav}>
              {step > 0 && (
                <Button
                  variant="ghost"
                  icon="mdi:arrow-left"
                  className={styles.backBtn}
                  onClick={goBack}
                  disabled={isProcessing}
                >
                  Back
                </Button>
              )}
              <Button
                variant="primary"
                className={styles.primaryBtn}
                onClick={handleNext}
                disabled={isProcessing || cartItems.length === 0}
                aria-busy={isProcessing || undefined}
              >
                {ctaLabel}
              </Button>
              {/* The button goes disabled while the order is created, which takes
                  it out of the focus order — so the state is also spoken here. */}
              <span role="status" className="sf-visually-hidden">
                {isProcessing ? "Placing your order, please wait." : ""}
              </span>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
};

export default Checkout;
