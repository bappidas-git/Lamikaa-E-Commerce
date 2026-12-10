// =============================================================================
// Admin users — the json-server (mock) branch of services/api.js
// =============================================================================
// json-server has no rules, so on localhost api.js applies the ones the Laravel
// API will enforce (Admin_Users_API_Guideline.md §6): unique email, no password
// in any answer, nobody reduces their own access, and the last active Super
// Admin always survives. axios is replaced by an in-memory `admins` table, so
// these tests exercise the real functions without a server.
// =============================================================================

const mockDb = { admins: [], nextId: 100 };

jest.mock("axios", () => {
  const notFound = () => {
    const error = new Error("Request failed with status code 404");
    error.response = { status: 404, data: {} };
    return error;
  };
  const idOf = (url) => {
    const match = /^\/admins(?:\/([^/?]+))?$/.exec(url);
    if (!match) throw new Error(`Unexpected request: ${url}`);
    return match[1];
  };
  const find = (id) => mockDb.admins.find((row) => String(row.id) === String(id));
  const instance = {
    defaults: {},
    interceptors: { request: { use: () => {} }, response: { use: () => {} } },
    get: async (url) => {
      const id = idOf(url);
      if (id === undefined) return { data: mockDb.admins.map((row) => ({ ...row })) };
      const row = find(id);
      if (!row) throw notFound();
      return { data: { ...row } };
    },
    post: async (url, body) => {
      idOf(url);
      const row = { id: (mockDb.nextId += 1), ...body };
      mockDb.admins.push(row);
      return { data: { ...row } };
    },
    patch: async (url, body) => {
      const row = find(idOf(url));
      if (!row) throw notFound();
      Object.assign(row, body);
      return { data: { ...row } };
    },
    delete: async (url) => {
      const id = idOf(url);
      if (!find(id)) throw notFound();
      mockDb.admins = mockDb.admins.filter((row) => String(row.id) !== String(id));
      return { data: {} };
    },
  };
  return { __esModule: true, default: { create: () => instance }, create: () => instance };
});

jest.mock("./baseURL", () => ({
  __esModule: true,
  default: "http://localhost:3001",
  IS_MOCK_API: true,
}));

import apiService from "./api";

const OWNER = {
  id: 1,
  email: "owner@example.com",
  password: "Owner2026pass",
  firstName: "Store",
  lastName: "Owner",
  role: "super_admin",
  isActive: true,
  createdAt: "2026-09-06T00:00:00.000Z",
};
const AGENT = {
  id: 2,
  email: "agent@example.com",
  password: "Agent2026pass",
  firstName: "Asha",
  lastName: "Das",
  phone: "+919999900000",
  role: "support_agent",
  isActive: true,
  lastLoginAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};

const signInAs = (row) => {
  const { password, ...safe } = row;
  sessionStorage.setItem("admin", JSON.stringify(safe));
  sessionStorage.setItem("adminToken", "mock-admin-token");
};

const rejection = async (promise) => {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("Expected the call to be refused");
};

let errorSpy;
beforeEach(() => {
  mockDb.admins = [{ ...OWNER }, { ...AGENT }];
  mockDb.nextId = 100;
  sessionStorage.clear();
  signInAs(OWNER);
  errorSpy = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => errorSpy.mockRestore());

describe("admin.getAdminUsers", () => {
  it("lists every admin user and never the password", async () => {
    const rows = await apiService.admin.getAdminUsers();
    expect(rows.map((r) => r.email)).toEqual(["owner@example.com", "agent@example.com"]);
    rows.forEach((row) => expect(row).not.toHaveProperty("password"));
    // A row written before the new fields existed still has the full shape.
    expect(rows[0]).toMatchObject({ phone: "", lastLoginAt: null, role: "super_admin", isActive: true });
  });
});

describe("admin.login", () => {
  it("stamps the sign-in time and returns the account without its password", async () => {
    const admin = await apiService.admin.login({ email: "Agent@Example.com", password: "Agent2026pass" });
    expect(admin).toMatchObject({ id: 2, role: "support_agent" });
    expect(admin).not.toHaveProperty("password");
    expect(admin.lastLoginAt).toEqual(expect.any(String));
    expect(mockDb.admins[1].lastLoginAt).toBe(admin.lastLoginAt);
  });

  it("refuses a deactivated admin user", async () => {
    mockDb.admins[1].isActive = false;
    const error = await rejection(
      apiService.admin.login({ email: "agent@example.com", password: "Agent2026pass" })
    );
    expect(error.code).toBe("ACCOUNT_DISABLED");
  });
});

describe("admin.createAdminUser", () => {
  const NEW = {
    firstName: "Priya",
    lastName: "Sharma",
    email: "  Priya@Example.com ",
    phone: "+919876543210",
    role: "order_manager",
    isActive: true,
    password: "Welcome2026",
    confirmPassword: "Welcome2026",
  };

  it("stores the user with a folded email and answers without the password", async () => {
    const created = await apiService.admin.createAdminUser(NEW);
    expect(created).toMatchObject({
      id: 101,
      email: "priya@example.com",
      firstName: "Priya",
      role: "order_manager",
      isActive: true,
      lastLoginAt: null,
    });
    expect(created).not.toHaveProperty("password");
    expect(created).not.toHaveProperty("confirmPassword");
    // …and the new person can sign in with what was typed.
    const signedIn = await apiService.admin.login({ email: "priya@example.com", password: "Welcome2026" });
    expect(signedIn.id).toBe(101);
  });

  it("refuses an email that is already an admin user, whatever its capitalisation", async () => {
    const error = await rejection(
      apiService.admin.createAdminUser({ ...NEW, email: "AGENT@example.com" })
    );
    expect(error.code).toBe("ADMIN_EMAIL_TAKEN");
    expect(error.field).toBe("email");
    expect(error.message).toBe("An admin user with this email already exists.");
    expect(mockDb.admins).toHaveLength(2);
  });
});

describe("admin.updateAdminUser", () => {
  it("changes only what was sent and never touches the password", async () => {
    const saved = await apiService.admin.updateAdminUser(2, { role: "order_manager", password: "hacked" });
    expect(saved).toMatchObject({ id: 2, role: "order_manager", firstName: "Asha" });
    expect(saved).not.toHaveProperty("password");
    expect(mockDb.admins[1].password).toBe("Agent2026pass");
  });

  it("refuses to move a user onto another user's email", async () => {
    const error = await rejection(apiService.admin.updateAdminUser(2, { email: "Owner@example.com" }));
    expect(error.code).toBe("ADMIN_EMAIL_TAKEN");
  });

  it("lets you edit your own name but not your own role or status", async () => {
    expect(await apiService.admin.updateAdminUser(1, { firstName: "Renamed" })).toMatchObject({
      firstName: "Renamed",
    });
    expect((await rejection(apiService.admin.updateAdminUser(1, { role: "store_manager" }))).code).toBe(
      "ADMIN_SELF_ROLE"
    );
    expect((await rejection(apiService.admin.updateAdminUser(1, { isActive: false }))).code).toBe(
      "ADMIN_SELF_DEACTIVATE"
    );
    // Re-sending the role you already have (the edit form does) is not a change.
    expect(await apiService.admin.updateAdminUser(1, { role: "super_admin", isActive: true })).toMatchObject({
      role: "super_admin",
    });
  });

  it("never lets the last active Super Admin be demoted or deactivated", async () => {
    // Two super admins on record, but only one is active — and it is not "me".
    mockDb.admins.push({ ...OWNER, id: 3, email: "second@example.com", isActive: false });
    signInAs(mockDb.admins[2]);
    expect((await rejection(apiService.admin.updateAdminUser(1, { role: "store_manager" }))).code).toBe(
      "LAST_SUPER_ADMIN"
    );
    expect((await rejection(apiService.admin.updateAdminUser(1, { isActive: false }))).code).toBe(
      "LAST_SUPER_ADMIN"
    );
    // With a second ACTIVE super admin, the same change is allowed.
    mockDb.admins[2].isActive = true;
    expect(await apiService.admin.updateAdminUser(1, { role: "store_manager" })).toMatchObject({
      role: "store_manager",
    });
  });

  it("answers 'not found' for an unknown id", async () => {
    expect((await rejection(apiService.admin.updateAdminUser(999, { firstName: "x" }))).code).toBe(
      "ADMIN_NOT_FOUND"
    );
  });
});

describe("admin.setAdminUserPassword", () => {
  it("replaces the password", async () => {
    await apiService.admin.setAdminUserPassword(2, { password: "Fresh2026pass", confirmPassword: "Fresh2026pass" });
    expect(await apiService.admin.login({ email: "agent@example.com", password: "Agent2026pass" })).toBeNull();
    expect(await apiService.admin.login({ email: "agent@example.com", password: "Fresh2026pass" })).toMatchObject({
      id: 2,
    });
  });
});

describe("admin.deleteAdminUser", () => {
  it("removes another admin user", async () => {
    expect(await apiService.admin.deleteAdminUser(2)).toBe(true);
    expect(mockDb.admins.map((r) => r.id)).toEqual([1]);
  });

  it("refuses to delete yourself or the last active Super Admin", async () => {
    expect((await rejection(apiService.admin.deleteAdminUser(1))).code).toBe("ADMIN_SELF_DELETE");
    mockDb.admins.push({ ...OWNER, id: 3, email: "second@example.com", isActive: false });
    signInAs(mockDb.admins[2]);
    expect((await rejection(apiService.admin.deleteAdminUser(1))).code).toBe("LAST_SUPER_ADMIN");
    expect(mockDb.admins).toHaveLength(3);
  });
});

describe("admin.getCurrentAdmin", () => {
  it("returns the signed-in admin as the table has it now", async () => {
    mockDb.admins[0].role = "store_manager";
    expect(await apiService.admin.getCurrentAdmin()).toMatchObject({ id: 1, role: "store_manager" });
  });

  it("reports a deactivated or deleted account", async () => {
    mockDb.admins[0].isActive = false;
    expect((await rejection(apiService.admin.getCurrentAdmin())).code).toBe("ACCOUNT_DISABLED");
    mockDb.admins = [];
    expect((await rejection(apiService.admin.getCurrentAdmin())).code).toBe("ADMIN_NOT_FOUND");
  });
});

describe("admin.changeOwnPassword", () => {
  it("checks the current password before writing the new one", async () => {
    const wrong = await rejection(
      apiService.admin.changeOwnPassword({
        currentPassword: "nope",
        newPassword: "Fresh2026pass",
        confirmPassword: "Fresh2026pass",
      })
    );
    expect(wrong.code).toBe("WRONG_PASSWORD");
    expect(mockDb.admins[0].password).toBe("Owner2026pass");

    await apiService.admin.changeOwnPassword({
      currentPassword: "Owner2026pass",
      newPassword: "Fresh2026pass",
      confirmPassword: "Fresh2026pass",
    });
    expect(mockDb.admins[0].password).toBe("Fresh2026pass");
  });
});
