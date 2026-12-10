import {
  ADMIN_MODULES,
  ADMIN_MODULE_GROUPS,
  ADMIN_ROLES,
  SUPER_ADMIN_ROLE,
  can,
  canAccessPath,
  getPermissions,
  getRole,
  getRoleLabel,
  isSuperAdmin,
  moduleForPath,
  resolveRoleValue,
  roleHasModule,
} from "./adminRoles";

// The role table is a contract with the backend (Admin_Users_API_Guideline.md
// §4). These tests pin it, so a change here is a deliberate one that is made on
// both sides.

const moduleKeys = ADMIN_MODULES.map((m) => m.key);

describe("the role table", () => {
  it("lists the six roles, Super Admin first", () => {
    expect(ADMIN_ROLES.map((r) => r.value)).toEqual([
      "super_admin",
      "store_manager",
      "catalog_manager",
      "order_manager",
      "marketing_manager",
      "support_agent",
    ]);
  });

  it("gives every role a label, a description and the dashboard", () => {
    ADMIN_ROLES.forEach((role) => {
      expect(role.label).toBeTruthy();
      expect(role.description).toBeTruthy();
      expect(role.modules).toContain("dashboard");
    });
  });

  it("only uses module keys that exist", () => {
    ADMIN_ROLES.forEach((role) => {
      role.modules.forEach((key) => expect(moduleKeys).toContain(key));
    });
  });

  it("gives Super Admin every module and Admin Users to nobody else", () => {
    expect([...getRole("super_admin").modules].sort()).toEqual([...moduleKeys].sort());
    ADMIN_ROLES.filter((r) => r.value !== SUPER_ADMIN_ROLE).forEach((role) => {
      expect(role.modules).not.toContain("admin_users");
    });
  });

  it("gives Store Manager everything except Admin Users", () => {
    expect([...getRole("store_manager").modules].sort()).toEqual(
      moduleKeys.filter((k) => k !== "admin_users").sort()
    );
  });

  it("pins the four specialist roles", () => {
    expect(getRole("catalog_manager").modules).toEqual([
      "dashboard", "products", "categories", "concerns", "rituals", "reviews",
    ]);
    expect(getRole("order_manager").modules).toEqual([
      "dashboard", "orders", "returns", "payments", "shipping", "customers",
    ]);
    expect(getRole("marketing_manager").modules).toEqual([
      "dashboard", "coupons", "special_offers", "hero", "announcements", "content", "faqs", "reviews", "leads",
    ]);
    expect(getRole("support_agent").modules).toEqual([
      "dashboard", "orders", "returns", "customers", "leads",
    ]);
  });

  it("groups every module exactly once for the access table", () => {
    const grouped = ADMIN_MODULE_GROUPS.flatMap((g) => g.modules.map((m) => m.key));
    expect(grouped).toEqual(moduleKeys);
    expect(ADMIN_MODULE_GROUPS.map((g) => g.name)).toEqual([
      "General", "Catalogue", "Sales", "Storefront", "Operations", "Administration",
    ]);
  });
});

describe("resolving an admin's role", () => {
  it("treats a record with no role as the owner account", () => {
    expect(resolveRoleValue({ id: 1 })).toBe("super_admin");
    expect(resolveRoleValue({ id: 1, role: "" })).toBe("super_admin");
    expect(resolveRoleValue({ id: 1, role: null })).toBe("super_admin");
    expect(isSuperAdmin({ id: 1 })).toBe(true);
  });

  it("never guesses an unknown role upwards", () => {
    const stranger = { id: 9, role: "wizard" };
    expect(resolveRoleValue(stranger)).toBeNull();
    expect(isSuperAdmin(stranger)).toBe(false);
    expect(getPermissions(stranger)).toEqual(["dashboard"]);
  });

  it("gives nobody anything when nobody is signed in", () => {
    expect(resolveRoleValue(null)).toBeNull();
    expect(getPermissions(null)).toEqual([]);
    expect(can(null, "dashboard")).toBe(false);
  });

  it("labels roles for people", () => {
    expect(getRoleLabel("order_manager")).toBe("Order Manager");
    expect(getRoleLabel(undefined)).toBe("Super Admin");
    expect(getRoleLabel("wizard")).toBe("wizard");
  });
});

describe("permission checks", () => {
  const orderManager = { id: 2, role: "order_manager" };
  const marketing = { id: 3, role: "marketing_manager" };

  it("answers per module", () => {
    expect(can(orderManager, "orders")).toBe(true);
    expect(can(orderManager, "products")).toBe(false);
    expect(can(orderManager, "admin_users")).toBe(false);
    expect(can({ id: 1, role: "super_admin" }, "admin_users")).toBe(true);
    expect(roleHasModule("support_agent", "leads")).toBe(true);
    expect(roleHasModule("support_agent", "payments")).toBe(false);
    expect(roleHasModule("nope", "dashboard")).toBe(false);
  });

  it("maps every sidebar route to its module", () => {
    expect(moduleForPath("/admin/dashboard")).toBe("dashboard");
    expect(moduleForPath("/admin/hero-section")).toBe("hero");
    expect(moduleForPath("/admin/special-offers")).toBe("special_offers");
    expect(moduleForPath("/admin/users")).toBe("customers");
    expect(moduleForPath("/admin/settings/")).toBe("settings");
    expect(moduleForPath("/admin/orders/42")).toBe("orders");
    expect(moduleForPath("/admin")).toBeNull();
    expect(moduleForPath("/admin/productsX")).toBeNull();
  });

  it("opens only the routes a role includes", () => {
    expect(canAccessPath(orderManager, "/admin/orders")).toBe(true);
    expect(canAccessPath(orderManager, "/admin/users")).toBe(true);
    expect(canAccessPath(orderManager, "/admin/settings")).toBe(false);
    expect(canAccessPath(marketing, "/admin/hero-section")).toBe(true);
    expect(canAccessPath(marketing, "/admin/orders")).toBe(false);
    // A route no module claims (the sign-in screen) is not the role table's to close.
    expect(canAccessPath(marketing, "/admin")).toBe(true);
  });
});
