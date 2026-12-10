#!/usr/bin/env node
// =============================================================================
// export-backend-seed — the two data files handed to the backend developer
// =============================================================================
//
//   node scripts/export-backend-seed.js
//
// Reads ./db.json and writes, into ./guidelines_to_share/seed/ :
//
//   db.seed.json                 what the Laravel importer loads: the catalogue,
//                                the content and the store configuration, as
//                                they are in db.json today.
//   db.examples_anonymised.json  the transactional collections (customers,
//                                orders, payments, refunds, wallet, returns,
//                                wishlist, leads, admins) with every personal
//                                field replaced — a SHAPE reference, never data
//                                to import.
//
// WHY NOT HAND OVER db.json ITSELF. It holds the people who tested the store:
// their names, e-mail addresses, phone numbers, postal addresses and plain-text
// passwords, plus the mock admin login. None of that may leave the project, and
// none of it belongs in a production database.
//
// Run it again whenever the catalogue or the content changes in db.json and the
// backend developer needs a fresh seed. It never writes to db.json.
// =============================================================================

const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
const SOURCE = path.join(ROOT, "db.json");
const OUT_DIR = path.join(ROOT, "guidelines_to_share", "seed");

// Imported as they are.
const CATALOGUE_AND_CONTENT = [
  "products",
  "categories",
  "concerns",
  "rituals",
  "faqs",
  "siteContent",
  "announcements",
  "heroConfig",
  "settings",
  "dealsConfig",
  "shipping_methods",
];

// The only coupon that goes out: the documented staging sample. Every other
// coupon in db.json is test data (two of them are 100% off) and real coupons
// are created by the owner in Admin → Coupons after go-live.
const STAGING_COUPON_CODES = ["SAMPLE10"];

const clone = (value) => JSON.parse(JSON.stringify(value));

const db = JSON.parse(fs.readFileSync(SOURCE, "utf8"));
const notes = [];

// ---------------------------------------------------------------------------
// 1. db.seed.json
// ---------------------------------------------------------------------------
const seed = {};
CATALOGUE_AND_CONTENT.forEach((key) => {
  if (db[key] === undefined) {
    notes.push(`"${key}" is missing from db.json — not exported`);
    return;
  }
  seed[key] = clone(db[key]);
});

// A category name with stray whitespace is a typing slip, not data.
(seed.categories || []).forEach((category) => {
  if (typeof category.name === "string" && category.name !== category.name.trim()) {
    notes.push(`categories[${category.id}].name trimmed ("${category.name}")`);
    category.name = category.name.trim();
  }
});

if (seed.settings) {
  // A credential never travels in a hand-over file.
  if (seed.settings.shipping && seed.settings.shipping.shiprocketPassword) {
    seed.settings.shipping.shiprocketPassword = "";
    notes.push("settings.shipping.shiprocketPassword blanked");
  }
  // Five identical links are one test value pasted five times, not five social
  // profiles. Blank means "no icon" on the storefront; the owner fills the real
  // ones in Admin → Settings → Social.
  const social = seed.settings.social;
  if (social && typeof social === "object") {
    const values = Object.values(social).filter((v) => typeof v === "string" && v.trim());
    if (values.length > 1 && new Set(values).size === 1) {
      Object.keys(social).forEach((key) => {
        social[key] = "";
      });
      notes.push("settings.social: five identical test links blanked");
    }
  }
}

const allCoupons = Array.isArray(db.coupons) ? db.coupons : [];
seed.coupons = clone(
  allCoupons.filter((c) => STAGING_COUPON_CODES.includes(String(c.code || "").toUpperCase()))
).map((coupon) => ({ ...coupon, usedCount: 0 }));
notes.push(
  `coupons: kept ${seed.coupons.map((c) => c.code).join(", ") || "none"} (staging only); ` +
    `left out ${allCoupons.length - seed.coupons.length} test coupon(s)`
);

// Only the rows flagged as samples: they are placeholders with no real person
// behind them, useful on staging and hidden from the storefront by default.
const allReviews = Array.isArray(db.reviews) ? db.reviews : [];
seed.reviews = clone(allReviews.filter((r) => r.isSample === true && r.userId == null));
notes.push(
  `reviews: kept ${seed.reviews.length} sample row(s) (staging only); left out ${
    allReviews.length - seed.reviews.length
  } customer review(s)`
);

// ---------------------------------------------------------------------------
// 2. db.examples_anonymised.json
// ---------------------------------------------------------------------------
const personAddress = (address, n) => ({
  ...address,
  firstName: "Sample",
  lastName: `Customer${n}`,
  phone: "+910000000000",
  addressLine1: "12 Sample Lane",
  addressLine2: "",
  city: "Guwahati",
  state: "Assam",
  postalCode: "781001",
  country: "India",
});

const userNumber = new Map();
(db.users || []).forEach((user, index) => userNumber.set(String(user.id), index + 1));
const numberFor = (userId) => userNumber.get(String(userId)) || 0;

const examples = {
  _readme:
    "SHAPE REFERENCE ONLY — never import this file. Every name, e-mail address, phone number, " +
    "postal address, password and free-text note has been replaced. Ids, amounts, statuses, " +
    "timestamps and the links between records are real, so the cascades described in " +
    "06_BUSINESS_RULES.md can be followed from one record to the next.",

  admins: (db.admins || []).map((admin, index) => ({
    ...admin,
    email: `admin${index + 1}@example.com`,
    password: "<never stored in plain text — hash on the server>",
    firstName: "Store",
    lastName: "Admin",
  })),

  users: (db.users || []).map((user, index) => ({
    ...user,
    email: `customer${index + 1}@example.com`,
    password: "<never stored in plain text — hash on the server>",
    firstName: "Sample",
    lastName: `Customer${index + 1}`,
    phone: "+910000000000",
    avatar: null,
    addresses: (user.addresses || []).map((address) => personAddress(address, index + 1)),
  })),

  orders: (db.orders || []).map((order) => {
    const n = numberFor(order.userId);
    const copy = clone(order);
    if (copy.shippingAddress) copy.shippingAddress = personAddress(copy.shippingAddress, n);
    if (copy.billingAddress) copy.billingAddress = personAddress(copy.billingAddress, n);
    if (copy.notes) copy.notes = "Sample note";
    if (copy.cancelReason) copy.cancelReason = "Sample cancellation reason";
    if (copy.pendingRefund && copy.pendingRefund.reason) copy.pendingRefund.reason = "Sample refund reason";
    return copy;
  }),

  payments: (db.payments || []).map((payment) => {
    const copy = clone(payment);
    if (copy.refundReason && !/^Return RET-/.test(copy.refundReason)) copy.refundReason = "Sample refund reason";
    (copy.refunds || []).forEach((refund) => {
      if (refund.reason && !/^Return RET-/.test(refund.reason)) refund.reason = "Sample refund reason";
    });
    return copy;
  }),

  refunds: (db.refunds || []).map((refund) => {
    const copy = clone(refund);
    if (copy.reason && !/^Return RET-/.test(copy.reason)) copy.reason = "Sample refund reason";
    return copy;
  }),

  walletTransactions: clone(db.walletTransactions || []),

  returns: (db.returns || []).map((ret) => {
    const copy = clone(ret);
    if (copy.reasonDetails) copy.reasonDetails = "Sample details";
    if (copy.notes) copy.notes = "Sample note";
    if (copy.rejectReason) copy.rejectReason = "Sample rejection reason";
    return copy;
  }),

  reviews: allReviews.map((review) => {
    const copy = clone(review);
    if (copy.userId != null) {
      copy.userName = `Sample C.`;
      copy.title = copy.title ? "Sample title" : "";
      copy.body = copy.body ? "Sample review text." : "";
      if (copy.avatar) copy.avatar = "https://example.com/avatar.jpg";
      if (Array.isArray(copy.photos)) copy.photos = copy.photos.map(() => "https://example.com/photo.jpg");
    }
    return copy;
  }),

  wishlist: clone(db.wishlist || []),
  cart: clone(db.cart || []),

  leads: (db.leads || []).map((lead, index) => ({
    ...lead,
    name: lead.name == null ? null : "Sample Enquirer",
    email: `lead${index + 1}@example.com`,
    phone: lead.phone == null ? null : "",
    subject: lead.subject == null ? null : "Sample subject",
    message: lead.message == null ? null : "Sample message.",
    notes: lead.notes ? "Sample note" : "",
  })),
};

// ---------------------------------------------------------------------------
// 3. Safety net — nothing personal may be left in either file
// ---------------------------------------------------------------------------
const personalStrings = new Set();
const collect = (value) => {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed.length >= 5) personalStrings.add(trimmed.toLowerCase());
  }
};
(db.users || []).forEach((user) => {
  [user.email, user.password, user.phone].forEach(collect);
  (user.addresses || []).forEach((a) => [a.phone, a.addressLine1].forEach(collect));
});
(db.admins || []).forEach((admin) => [admin.email, admin.password].forEach(collect));
(db.orders || []).forEach((order) => {
  [order.shippingAddress, order.billingAddress].forEach((a) => {
    if (a) [a.phone, a.addressLine1].forEach(collect);
  });
});
(db.leads || []).forEach((lead) => [lead.email, lead.phone].forEach(collect));
// The placeholders this script writes itself are, by definition, not personal.
["12 sample lane", "+910000000000", "+91 90000 00000"].forEach((s) => personalStrings.delete(s));
(db.users || [])
  .filter((u) => /@example\.(com|org)$/i.test(u.email || ""))
  .forEach((u) => personalStrings.delete(String(u.email).trim().toLowerCase()));
(db.leads || [])
  .filter((l) => /@example\.(com|org)$/i.test(l.email || ""))
  .forEach((l) => personalStrings.delete(String(l.email).trim().toLowerCase()));

const leaks = [];
[
  ["db.seed.json", seed],
  ["db.examples_anonymised.json", examples],
].forEach(([name, data]) => {
  const haystack = JSON.stringify(data).toLowerCase();
  personalStrings.forEach((needle) => {
    if (haystack.includes(JSON.stringify(needle).slice(1, -1))) leaks.push(`${name}: "${needle.slice(0, 4)}…"`);
  });
});
if (leaks.length) {
  console.error("Refusing to write: personal data from db.json is still present —");
  leaks.forEach((leak) => console.error("  " + leak));
  process.exit(1);
}

// ---------------------------------------------------------------------------
// 4. Write
// ---------------------------------------------------------------------------
fs.mkdirSync(OUT_DIR, { recursive: true });
const write = (name, data) => {
  const file = path.join(OUT_DIR, name);
  fs.writeFileSync(file, JSON.stringify(data, null, 2) + "\n", "utf8");
  return file;
};
const seedFile = write("db.seed.json", seed);
const examplesFile = write("db.examples_anonymised.json", examples);

const count = (value) => (Array.isArray(value) ? `${value.length} rows` : "1 document");
console.log(`\n${path.relative(ROOT, seedFile)}`);
Object.keys(seed).forEach((key) => console.log(`  ${key.padEnd(18)} ${count(seed[key])}`));
console.log(`\n${path.relative(ROOT, examplesFile)}`);
Object.keys(examples)
  .filter((key) => key !== "_readme")
  .forEach((key) => console.log(`  ${key.padEnd(18)} ${count(examples[key])}`));
console.log("\nChanges applied to the exported copy (db.json itself is untouched):");
notes.forEach((note) => console.log(`  - ${note}`));
console.log("");
