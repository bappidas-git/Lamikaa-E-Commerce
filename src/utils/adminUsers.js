// =============================================================================
// Admin users — form rules shared by Settings > Admin Users and the account
// menu's "Change password" dialog
// =============================================================================
//
// The same rules are enforced by the backend (Admin_Users_API_Guideline.md §6).
// Checking them here first means the person filling in the form is told what is
// wrong next to the field, before a request is made.
// =============================================================================

import { getRole } from "./adminRoles";

export const ADMIN_NAME_MAX = 100;
export const ADMIN_EMAIL_MAX = 191;
export const ADMIN_PASSWORD_MIN = 8;
export const ADMIN_PASSWORD_MAX = 72; // bcrypt reads no further than this

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// Optional "+", then 7-15 digits once spaces, dashes and brackets are removed.
const PHONE_PATTERN = /^\+?\d{7,15}$/;

export const normalizeAdminEmail = (email) => String(email || "").trim().toLowerCase();

/** "+91 98765-43210" → "+919876543210" (what is compared against the pattern). */
const phoneDigits = (phone) => String(phone || "").replace(/[\s\-().]/g, "");

/** Why this password is not acceptable — "" when it is. */
export const passwordProblem = (password) => {
  const value = String(password || "");
  if (!value) return "Password is required";
  if (value.length < ADMIN_PASSWORD_MIN) {
    return `Use at least ${ADMIN_PASSWORD_MIN} characters`;
  }
  if (value.length > ADMIN_PASSWORD_MAX) {
    return `Use at most ${ADMIN_PASSWORD_MAX} characters`;
  }
  if (!/[A-Za-z]/.test(value) || !/\d/.test(value)) {
    return "Use at least one letter and one number";
  }
  return "";
};

/** Field errors for a password + its confirmation: {} when both are fine. */
export const validatePasswordPair = (password, confirmPassword) => {
  const errors = {};
  const problem = passwordProblem(password);
  if (problem) errors.password = problem;
  if (!confirmPassword) errors.confirmPassword = "Type the password again";
  else if (password !== confirmPassword) errors.confirmPassword = "The passwords do not match";
  return errors;
};

/**
 * Field errors for the Add / Edit form: {} when it can be saved.
 *
 * @param form        { firstName, lastName, email, phone, role, password, confirmPassword }
 * @param options     { requirePassword, existing, currentId }
 *                    `existing` is the loaded list, used to catch a duplicate
 *                    email before the server has to; `currentId` is the row
 *                    being edited (so it does not collide with itself).
 */
export const validateAdminUserForm = (form, options = {}) => {
  const { requirePassword = false, existing = [], currentId = null } = options;
  const errors = {};

  const firstName = String(form.firstName || "").trim();
  const lastName = String(form.lastName || "").trim();
  if (!firstName) errors.firstName = "First name is required";
  else if (firstName.length > ADMIN_NAME_MAX) errors.firstName = `Keep it under ${ADMIN_NAME_MAX} characters`;
  if (lastName.length > ADMIN_NAME_MAX) errors.lastName = `Keep it under ${ADMIN_NAME_MAX} characters`;

  const email = normalizeAdminEmail(form.email);
  if (!email) errors.email = "Email is required";
  else if (!EMAIL_PATTERN.test(email) || email.length > ADMIN_EMAIL_MAX) {
    errors.email = "Enter a valid email address";
  } else if (
    existing.some(
      (row) => row.id !== currentId && normalizeAdminEmail(row.email) === email
    )
  ) {
    errors.email = "An admin user with this email already exists";
  }

  const phone = String(form.phone || "").trim();
  if (phone && !PHONE_PATTERN.test(phoneDigits(phone))) {
    errors.phone = "Enter a valid phone number (7 to 15 digits)";
  }

  if (!form.role) errors.role = "Choose a role";
  else if (!getRole(form.role)) errors.role = "Choose a role from the list";

  if (requirePassword) {
    Object.assign(errors, validatePasswordPair(form.password, form.confirmPassword));
  }
  return errors;
};

const randomIndex = (max) => {
  const source = typeof window !== "undefined" ? window.crypto : undefined;
  if (source && typeof source.getRandomValues === "function") {
    const buffer = new Uint32Array(1);
    source.getRandomValues(buffer);
    return buffer[0] % max;
  }
  return Math.floor(Math.random() * max);
};

/**
 * A strong password to hand to a new admin user: 14 characters with at least
 * one capital, one small letter, one digit and one symbol. Look-alike
 * characters (0/O, 1/l/I) are left out so it can be read out over the phone.
 */
export const generateAdminPassword = (length = 14) => {
  const sets = [
    "ABCDEFGHJKLMNPQRSTUVWXYZ",
    "abcdefghijkmnpqrstuvwxyz",
    "23456789",
    "@#$%&*?",
  ];
  const all = sets.join("");
  const chars = sets.map((set) => set[randomIndex(set.length)]);
  while (chars.length < length) chars.push(all[randomIndex(all.length)]);
  // Shuffle, so the four guaranteed characters are not always at the front.
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
};

/** "First Last", or the email when no name is on record. */
export const adminDisplayName = (admin) => {
  const name = `${admin?.firstName || ""} ${admin?.lastName || ""}`.trim();
  return name || admin?.email || "Admin";
};

/** One or two capitals for the avatar. */
export const adminInitials = (admin) => {
  const first = String(admin?.firstName || "").trim()[0] || "";
  const last = String(admin?.lastName || "").trim()[0] || "";
  const initials = `${first}${last}` || String(admin?.email || "A")[0];
  return initials.toUpperCase();
};

/** "12 Dec 2026, 4:05 pm" — or the fallback for a missing / unreadable date. */
export const formatAdminDateTime = (value, fallback = "—") => {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
};

/** "12 Dec 2026". */
export const formatAdminDate = (value, fallback = "—") => {
  if (!value) return fallback;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
};
