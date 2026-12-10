import React, { createContext, useState, useContext, useEffect } from "react";
// AdminProvider wraps the whole app in App.js, so this module is EAGER — an
// import of sweetalert2 here lands in the storefront's main bundle for a
// library only the admin ever calls (Prompt 38 — see src/utils/alerts.js).
import { fireAlert } from "../utils/alerts";
import apiService, { getErrorMessage } from "../services/api";
import { ADMIN_SESSION_EXPIRED_EVENT } from "../utils/adminSession";

const clearStoredAdmin = () => {
  sessionStorage.removeItem("admin");
  sessionStorage.removeItem("adminToken");
};

// Ask the server who the stored token belongs to NOW. The session object is a
// copy made at sign-in; a Super Admin may since have changed this user's role
// or name, or switched the account off (Settings > Admin Users).
//   "ok"      -> a fresh record to replace the stored one
//   "gone"    -> the account was deactivated / deleted, or the token refused
//   "unknown" -> could not tell (offline, or a backend without the endpoint):
//                keep the stored session exactly as it is
const loadCurrentAdmin = async () => {
  const fetchCurrent = apiService?.admin?.getCurrentAdmin;
  if (typeof fetchCurrent !== "function") return { state: "unknown" };
  try {
    const fresh = await fetchCurrent();
    return fresh && typeof fresh === "object" && fresh.id !== undefined
      ? { state: "ok", admin: fresh }
      : { state: "unknown" };
  } catch (error) {
    const gone =
      error?.code === "ACCOUNT_DISABLED" ||
      error?.code === "ADMIN_NOT_FOUND" ||
      error?.response?.status === 401;
    return { state: gone ? "gone" : "unknown" };
  }
};

const AdminContext = createContext();

export const useAdmin = () => {
  const context = useContext(AdminContext);
  if (!context) throw new Error("useAdmin must be used within an AdminProvider");
  return context;
};

export const AdminProvider = ({ children }) => {
  const [admin, setAdmin] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const storedAdmin = sessionStorage.getItem("admin");
    const adminToken = sessionStorage.getItem("adminToken");
    let restored = null;
    if (storedAdmin && adminToken) {
      try {
        restored = JSON.parse(storedAdmin);
        setAdmin(restored);
      } catch {
        clearStoredAdmin();
      }
    }
    setIsLoading(false);
    if (!restored) return undefined;

    // Refresh the restored session in the background — the panel is usable
    // straight away and repaints if the role turns out to have changed.
    let cancelled = false;
    loadCurrentAdmin().then((result) => {
      // Signed out (or in as someone else) while the request was in flight.
      if (cancelled || !sessionStorage.getItem("adminToken")) return;
      if (result.state === "ok") {
        const next = { ...restored, ...result.admin };
        sessionStorage.setItem("admin", JSON.stringify(next));
        setAdmin(next);
      } else if (result.state === "gone") {
        clearStoredAdmin();
        setAdmin(null);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // The API client refused this admin's token (401): drop the session, which
  // sends AdminLayout back to the sign-in screen.
  useEffect(() => {
    const onExpired = () => setAdmin(null);
    window.addEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(ADMIN_SESSION_EXPIRED_EVENT, onExpired);
  }, []);

  const login = async (credentials) => {
    try {
      const adminData = await apiService.admin.login(credentials);
      if (adminData) {
        sessionStorage.setItem("admin", JSON.stringify(adminData));
        // For mock API, store a placeholder token so protected routes work
        if (!sessionStorage.getItem("adminToken")) {
          sessionStorage.setItem("adminToken", "mock-admin-token");
        }
        setAdmin(adminData);
        fireAlert({
          icon: "success",
          title: `Welcome ${adminData.firstName || "Admin"}`,
          toast: true,
          position: "bottom-end",
          showConfirmButton: false,
          timer: 3000,
          timerProgressBar: true,
        });
        return { success: true, admin: adminData };
      }
      fireAlert({
        icon: "error",
        title: "Login Failed",
        text: "Invalid admin credentials",
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 3000,
      });
      return { success: false, error: "Invalid credentials" };
    } catch (error) {
      // Same helper AuthContext uses, so an unreachable backend or a timeout
      // reports what actually failed instead of a generic line that reads like
      // the credentials were rejected.
      const msg = getErrorMessage(error) || "An error occurred. Please try again.";
      fireAlert({
        icon: "error",
        title: "Login Error",
        text: msg,
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 3000,
      });
      return { success: false, error: msg };
    }
  };

  const logout = () => {
    apiService.admin.logout();
    setAdmin(null);
    fireAlert({
      icon: "info",
      title: "Logged Out",
      toast: true,
      position: "bottom-end",
      showConfirmButton: false,
      timer: 2000,
      timerProgressBar: true,
    });
  };

  // Merge a change into the signed-in admin's own record (a Super Admin editing
  // their own name or email in Settings > Admin Users) and keep the stored
  // session in step, so the header is right without signing in again.
  const updateAdmin = (patch) => {
    if (!admin || !patch) return;
    const { password, ...safePatch } = patch;
    const next = { ...admin, ...safePatch };
    sessionStorage.setItem("admin", JSON.stringify(next));
    setAdmin(next);
  };

  const value = {
    admin,
    isLoading,
    isAuthenticated: !!admin,
    login,
    logout,
    updateAdmin,
  };

  return <AdminContext.Provider value={value}>{children}</AdminContext.Provider>;
};
