// =============================================================================
// AdminLayout — what a role is shown
// =============================================================================
// The shell applies the role table (utils/adminRoles.js) in three places: the
// sidebar lists only the role's screens, the notification bell only requests
// what the role may read, and a screen opened by URL that the role does not
// include is replaced by a notice. The API enforces the same table; these are
// the UI half of it.
// =============================================================================

jest.mock("../../services/api", () => ({
  __esModule: true,
  default: {
    admin: {
      getOrders: jest.fn(),
      getLeads: jest.fn(),
      changeOwnPassword: jest.fn(),
    },
  },
}));
jest.mock("sweetalert2", () => ({ __esModule: true, default: { fire: jest.fn() } }));

const mockSession = { admin: null, isAuthenticated: true, isLoading: false, logout: jest.fn() };
jest.mock("../../context/AdminContext", () => ({
  __esModule: true,
  useAdmin: () => mockSession,
}));
jest.mock("../../context/StoreSettingsContext", () => ({
  __esModule: true,
  useStoreSettings: () => ({ store: { name: "LAMIKAA NATURALS" }, storeName: "LAMIKAA NATURALS" }),
}));

import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import apiService from "../../services/api";
import AdminShell from "./AdminShell";
import AdminLayout from "./AdminLayout";

const SCREENS = ["dashboard", "products", "orders", "leads", "settings", "users", "hero-section"];

const renderAt = async (path) => {
  render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/admin" element={<AdminShell />}>
          <Route index element={<div>sign-in screen</div>} />
          <Route element={<AdminLayout />}>
            {SCREENS.map((screenPath) => (
              <Route key={screenPath} path={screenPath} element={<div>{`screen:${screenPath}`}</div>} />
            ))}
          </Route>
        </Route>
      </Routes>
    </MemoryRouter>
  );
  // The docked drawer is the navigation landmark's visible list.
  await waitFor(() => expect(screen.getAllByRole("navigation").length).toBeGreaterThan(0));
  // Let the bell's first request settle, so nothing updates after the test ends.
  await act(async () => {
    await Promise.resolve();
  });
};

// Both drawers (the docked one and the phone's) render the list; either will do.
const navLabels = () => {
  const lists = screen.getAllByRole("list");
  const withNav = lists.find((list) => within(list).queryByText("Dashboard"));
  return within(withNav)
    .getAllByRole("listitem")
    .map((item) => item.textContent);
};

beforeEach(() => {
  mockSession.isAuthenticated = true;
  mockSession.isLoading = false;
  mockSession.logout = jest.fn();
  apiService.admin.getOrders.mockResolvedValue([]);
  apiService.admin.getLeads.mockResolvedValue([]);
});

it("shows a Super Admin every screen and asks for both kinds of notification", async () => {
  mockSession.admin = { id: 1, firstName: "Store", lastName: "Owner", email: "owner@example.com", role: "super_admin" };
  await renderAt("/admin/dashboard");
  const labels = navLabels();
  ["Dashboard", "Catalogue", "Products", "Sales", "Orders", "Storefront", "Home & Hero", "Operations", "Users", "Leads", "Settings"].forEach(
    (label) => expect(labels).toContain(label)
  );
  expect(screen.getByText("screen:dashboard")).toBeInTheDocument();
  await waitFor(() => expect(apiService.admin.getOrders).toHaveBeenCalled());
  expect(apiService.admin.getLeads).toHaveBeenCalled();
});

it("lists only an Order Manager's screens, with no empty group headings", async () => {
  mockSession.admin = { id: 2, firstName: "Asha", lastName: "Das", email: "asha@example.com", role: "order_manager" };
  await renderAt("/admin/orders");
  expect(navLabels()).toEqual([
    "Dashboard",
    "Sales",
    "Orders",
    "Returns",
    "Payments",
    "Operations",
    "Shipping",
    "Users",
  ]);
  expect(screen.getByText("screen:orders")).toBeInTheDocument();
  // The bell asks for orders (in the role) and never for leads (not in it).
  await waitFor(() => expect(apiService.admin.getOrders).toHaveBeenCalled());
  expect(apiService.admin.getLeads).not.toHaveBeenCalled();
});

it("replaces a screen the role does not include with a notice", async () => {
  mockSession.admin = { id: 2, firstName: "Asha", lastName: "Das", email: "asha@example.com", role: "order_manager" };
  await renderAt("/admin/settings");
  expect(screen.queryByText("screen:settings")).not.toBeInTheDocument();
  const notice = screen.getByRole("alert");
  expect(within(notice).getByText("You don't have access to Settings")).toBeInTheDocument();
  expect(within(notice).getByText(/Your role \(Order Manager\)/)).toBeInTheDocument();
  fireEvent.click(within(notice).getByRole("button", { name: "Go to Dashboard" }));
  expect(await screen.findByText("screen:dashboard")).toBeInTheDocument();
});

it("requests nothing for a role with neither orders nor leads", async () => {
  mockSession.admin = { id: 3, firstName: "Ravi", lastName: "Nath", email: "ravi@example.com", role: "catalog_manager" };
  await renderAt("/admin/products");
  expect(screen.getByText("screen:products")).toBeInTheDocument();
  expect(navLabels()).toEqual(["Dashboard", "Catalogue", "Products", "Categories", "Concerns", "Rituals", "Reviews"]);
  expect(apiService.admin.getOrders).not.toHaveBeenCalled();
  expect(apiService.admin.getLeads).not.toHaveBeenCalled();
});

it("names the role in the account menu and opens Change Password from it", async () => {
  mockSession.admin = { id: 2, firstName: "Asha", lastName: "Das", email: "asha@example.com", role: "support_agent" };
  await renderAt("/admin/dashboard");
  fireEvent.click(screen.getByRole("button", { name: "Account menu" }));
  const menu = await screen.findByRole("menu");
  expect(within(menu).getByText("Support Agent")).toBeInTheDocument();
  fireEvent.click(within(menu).getByRole("menuitem", { name: "Change Password" }));
  const dialog = await screen.findByRole("dialog");
  expect(within(dialog).getByLabelText("Current Password")).toBeInTheDocument();

  // Wrong current password: the server's sentence goes under the field.
  apiService.admin.changeOwnPassword.mockRejectedValueOnce({
    response: {
      status: 422,
      data: {
        success: false,
        message: "Your current password is not correct.",
        errors: { current_password: ["Your current password is not correct."] },
      },
    },
  });
  fireEvent.change(within(dialog).getByLabelText("Current Password"), { target: { value: "Wrong2026pass" } });
  fireEvent.change(within(dialog).getByLabelText("New Password"), { target: { value: "Fresh2026pass" } });
  fireEvent.change(within(dialog).getByLabelText("Confirm New Password"), { target: { value: "Fresh2026pass" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Change Password" }));
  expect(await within(dialog).findByText("Your current password is not correct.")).toBeInTheDocument();
  expect(apiService.admin.changeOwnPassword).toHaveBeenCalledWith({
    currentPassword: "Wrong2026pass",
    newPassword: "Fresh2026pass",
    confirmPassword: "Fresh2026pass",
  });

  // Right one: the dialog closes.
  apiService.admin.changeOwnPassword.mockResolvedValueOnce({ success: true });
  fireEvent.change(within(dialog).getByLabelText("Current Password"), { target: { value: "Right2026pass" } });
  fireEvent.click(within(dialog).getByRole("button", { name: "Change Password" }));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
});
