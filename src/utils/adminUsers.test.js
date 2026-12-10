import {
  adminDisplayName,
  adminInitials,
  formatAdminDate,
  formatAdminDateTime,
  generateAdminPassword,
  normalizeAdminEmail,
  passwordProblem,
  validateAdminUserForm,
  validatePasswordPair,
} from "./adminUsers";

const VALID = {
  firstName: "Priya",
  lastName: "Sharma",
  email: "priya@example.com",
  phone: "+91 98765 43210",
  role: "order_manager",
  password: "Welcome2026",
  confirmPassword: "Welcome2026",
};

describe("passwordProblem", () => {
  it("accepts 8+ characters with a letter and a number", () => {
    expect(passwordProblem("Welcome2026")).toBe("");
    expect(passwordProblem("abcdefg1")).toBe("");
  });

  it("says what is wrong", () => {
    expect(passwordProblem("")).toMatch(/required/i);
    expect(passwordProblem("abc12")).toMatch(/at least 8/i);
    expect(passwordProblem("abcdefghij")).toMatch(/letter and one number/i);
    expect(passwordProblem("1234567890")).toMatch(/letter and one number/i);
    expect(passwordProblem(`a1${"x".repeat(80)}`)).toMatch(/at most 72/i);
  });
});

describe("validatePasswordPair", () => {
  it("passes a matching pair", () => {
    expect(validatePasswordPair("Welcome2026", "Welcome2026")).toEqual({});
  });

  it("flags a missing or different confirmation", () => {
    expect(validatePasswordPair("Welcome2026", "")).toEqual({
      confirmPassword: "Type the password again",
    });
    expect(validatePasswordPair("Welcome2026", "Welcome2027")).toEqual({
      confirmPassword: "The passwords do not match",
    });
  });
});

describe("validateAdminUserForm", () => {
  it("passes a complete form", () => {
    expect(validateAdminUserForm(VALID, { requirePassword: true })).toEqual({});
  });

  it("requires first name, email and role — last name and phone are optional", () => {
    const errors = validateAdminUserForm(
      { firstName: " ", lastName: "", email: "", phone: "", role: "" },
      { requirePassword: false }
    );
    expect(Object.keys(errors).sort()).toEqual(["email", "firstName", "role"]);
  });

  it("only asks for a password when adding", () => {
    const { password, confirmPassword, ...profile } = VALID;
    expect(validateAdminUserForm(profile, { requirePassword: false })).toEqual({});
    expect(validateAdminUserForm(profile, { requirePassword: true })).toHaveProperty("password");
  });

  it("rejects a malformed email, phone or role", () => {
    expect(validateAdminUserForm({ ...VALID, email: "priya@" })).toHaveProperty("email");
    expect(validateAdminUserForm({ ...VALID, phone: "12ab" })).toHaveProperty("phone");
    expect(validateAdminUserForm({ ...VALID, role: "wizard" })).toHaveProperty("role");
  });

  it("catches a duplicate email whatever its capitalisation, but not the row's own", () => {
    const existing = [
      { id: 1, email: "owner@example.com" },
      { id: 2, email: "Priya@Example.com" },
    ];
    expect(validateAdminUserForm(VALID, { existing }).email).toMatch(/already exists/i);
    expect(validateAdminUserForm(VALID, { existing, currentId: 2 })).toEqual({});
  });
});

describe("generateAdminPassword", () => {
  it("always produces a password the form accepts, with every character class", () => {
    for (let i = 0; i < 50; i += 1) {
      const password = generateAdminPassword();
      expect(password).toHaveLength(14);
      expect(passwordProblem(password)).toBe("");
      expect(password).toMatch(/[A-Z]/);
      expect(password).toMatch(/[a-z]/);
      expect(password).toMatch(/\d/);
      expect(password).toMatch(/[@#$%&*?]/);
      expect(password).not.toMatch(/[0O1lI]/);
    }
  });
});

describe("display helpers", () => {
  it("folds an email", () => {
    expect(normalizeAdminEmail("  Priya@Example.COM ")).toBe("priya@example.com");
  });

  it("names and initials fall back to the email", () => {
    expect(adminDisplayName({ firstName: "Priya", lastName: "Sharma" })).toBe("Priya Sharma");
    expect(adminDisplayName({ firstName: "", lastName: "", email: "p@example.com" })).toBe("p@example.com");
    expect(adminInitials({ firstName: "priya", lastName: "sharma" })).toBe("PS");
    expect(adminInitials({ email: "zed@example.com" })).toBe("Z");
  });

  it("prints a fallback for a missing or unreadable date", () => {
    expect(formatAdminDateTime(null, "Never")).toBe("Never");
    expect(formatAdminDateTime("not a date", "Never")).toBe("Never");
    expect(formatAdminDate("")).toBe("—");
    expect(formatAdminDate("2026-12-05T10:00:00.000Z")).toMatch(/2026/);
  });
});
