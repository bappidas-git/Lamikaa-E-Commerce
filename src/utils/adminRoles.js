// =============================================================================
// Admin roles & permissions — ONE table, read by the whole admin panel
// =============================================================================
//
// An admin user has exactly one `role`. A role is a fixed list of MODULES (the
// screens in the sidebar). There are no per-user permission overrides: to give
// someone different access, give them a different role.
//
// The backend keeps the SAME table (see Admin_Users_API_Guideline.md §4) and is
// the one that actually enforces it — it answers 403 to a request the role does
// not cover. Everything in this file is the UI half of that rule: it hides the
// screens, buttons and background requests a role cannot use, so nobody is shown
// a door that will not open.
//
// IF YOU CHANGE A ROLE HERE, CHANGE IT ON THE BACKEND TOO (and the other way
// round). The two lists must be identical.
// =============================================================================

/**
 * Every module of the admin panel. `path` is the screen's route; a module with
 * no path of its own (`admin_users`) lives inside another screen.
 */
export const ADMIN_MODULES = [
  { key: "dashboard", label: "Dashboard", group: "General", path: "/admin/dashboard" },

  { key: "products", label: "Products", group: "Catalogue", path: "/admin/products" },
  { key: "categories", label: "Categories", group: "Catalogue", path: "/admin/categories" },
  { key: "concerns", label: "Concerns", group: "Catalogue", path: "/admin/concerns" },
  { key: "rituals", label: "Rituals", group: "Catalogue", path: "/admin/rituals" },
  { key: "reviews", label: "Reviews", group: "Catalogue", path: "/admin/reviews" },

  { key: "orders", label: "Orders", group: "Sales", path: "/admin/orders" },
  { key: "returns", label: "Returns", group: "Sales", path: "/admin/returns" },
  { key: "payments", label: "Payments", group: "Sales", path: "/admin/payments" },
  { key: "coupons", label: "Coupons", group: "Sales", path: "/admin/coupons" },
  { key: "special_offers", label: "Special Offers", group: "Sales", path: "/admin/special-offers" },

  { key: "hero", label: "Home & Hero", group: "Storefront", path: "/admin/hero-section" },
  { key: "announcements", label: "Announcements", group: "Storefront", path: "/admin/announcements" },
  { key: "content", label: "Content", group: "Storefront", path: "/admin/content" },
  { key: "faqs", label: "FAQs", group: "Storefront", path: "/admin/faqs" },

  { key: "shipping", label: "Shipping", group: "Operations", path: "/admin/shipping" },
  { key: "customers", label: "Users (customers)", group: "Operations", path: "/admin/users" },
  { key: "leads", label: "Leads", group: "Operations", path: "/admin/leads" },
  { key: "settings", label: "Settings", group: "Operations", path: "/admin/settings" },

  { key: "admin_users", label: "Admin Users", group: "Administration", path: null },
];

const ALL_MODULE_KEYS = ADMIN_MODULES.map((m) => m.key);

/** The role that owns the panel. Only this role can manage admin users. */
export const SUPER_ADMIN_ROLE = "super_admin";

/**
 * The roles, in the order the UI lists them (most access first).
 * `color` is an MUI Chip colour.
 */
export const ADMIN_ROLES = [
  {
    value: "super_admin",
    label: "Super Admin",
    color: "primary",
    description:
      "Full access to every screen, including Settings and Admin Users. Only a Super Admin can add, edit or remove admin users.",
    modules: ALL_MODULE_KEYS,
  },
  {
    value: "store_manager",
    label: "Store Manager",
    color: "secondary",
    description:
      "Runs the whole store: catalogue, sales, storefront content, shipping, customers, leads and Settings. Cannot manage admin users.",
    modules: ALL_MODULE_KEYS.filter((key) => key !== "admin_users"),
  },
  {
    value: "catalog_manager",
    label: "Catalogue Manager",
    color: "info",
    description:
      "Looks after what is for sale: products, categories, concerns, rituals and product reviews.",
    modules: ["dashboard", "products", "categories", "concerns", "rituals", "reviews"],
  },
  {
    value: "order_manager",
    label: "Order Manager",
    color: "success",
    description:
      "Handles fulfilment and money: orders, returns, payments and refunds, shipping and customer accounts.",
    modules: ["dashboard", "orders", "returns", "payments", "shipping", "customers"],
  },
  {
    value: "marketing_manager",
    label: "Marketing & Content Manager",
    color: "warning",
    description:
      "Owns what shoppers see and the offers they get: home & hero, announcements, content pages, FAQs, coupons, special offers, reviews and leads.",
    modules: [
      "dashboard",
      "coupons",
      "special_offers",
      "hero",
      "announcements",
      "content",
      "faqs",
      "reviews",
      "leads",
    ],
  },
  {
    value: "support_agent",
    label: "Support Agent",
    color: "default",
    description:
      "Answers customers: can look up and update orders, handle returns, see customer accounts and work through leads.",
    modules: ["dashboard", "orders", "returns", "customers", "leads"],
  },
];

/** The role definition for a stored value, or null when the value is unknown. */
export const getRole = (value) =>
  ADMIN_ROLES.find((role) => role.value === value) || null;

/**
 * The role an admin record acts under.
 *
 * A record with NO role is one created before roles existed — the single owner
 * account — so it is treated as a Super Admin (the backend does the same). A
 * role this build does not know is treated as no role at all: such an account
 * sees the dashboard and nothing else, rather than being guessed upwards.
 */
export const resolveRoleValue = (admin) => {
  if (!admin) return null;
  const raw = admin.role;
  if (raw === undefined || raw === null || raw === "") return SUPER_ADMIN_ROLE;
  return getRole(raw) ? raw : null;
};

/** "Super Admin", "Order Manager"… — or the raw value for an unknown role. */
export const getRoleLabel = (value) => {
  if (value === undefined || value === null || value === "") {
    return getRole(SUPER_ADMIN_ROLE).label;
  }
  return getRole(value)?.label || String(value);
};

export const isSuperAdmin = (admin) => resolveRoleValue(admin) === SUPER_ADMIN_ROLE;

/** The module keys an admin may open. Always includes the dashboard. */
export const getPermissions = (admin) => {
  if (!admin) return [];
  const role = getRole(resolveRoleValue(admin));
  return role ? role.modules : ["dashboard"];
};

/** May this admin use this module? */
export const can = (admin, moduleKey) => getPermissions(admin).includes(moduleKey);

/** Does this ROLE include this module? (For the permissions table.) */
export const roleHasModule = (roleValue, moduleKey) =>
  Boolean(getRole(roleValue)?.modules.includes(moduleKey));

/**
 * The module that owns an admin route, or null for a route no module claims
 * (the sign-in screen, an unknown path).
 */
export const moduleForPath = (pathname) => {
  const path = String(pathname || "").replace(/\/+$/, "");
  const match = ADMIN_MODULES.find(
    (m) => m.path && (path === m.path || path.startsWith(`${m.path}/`))
  );
  return match ? match.key : null;
};

/** May this admin open this route? Routes no module claims are open. */
export const canAccessPath = (admin, pathname) => {
  const moduleKey = moduleForPath(pathname);
  return moduleKey ? can(admin, moduleKey) : true;
};

/** Modules grouped the way the sidebar groups them — for the permissions table. */
export const ADMIN_MODULE_GROUPS = ADMIN_MODULES.reduce((groups, module) => {
  const group = groups.find((g) => g.name === module.group);
  if (group) group.modules.push(module);
  else groups.push({ name: module.group, modules: [module] });
  return groups;
}, []);

const adminRoles = {
  ADMIN_MODULES,
  ADMIN_MODULE_GROUPS,
  ADMIN_ROLES,
  SUPER_ADMIN_ROLE,
  getRole,
  getRoleLabel,
  resolveRoleValue,
  isSuperAdmin,
  getPermissions,
  can,
  roleHasModule,
  moduleForPath,
  canAccessPath,
};

export default adminRoles;
