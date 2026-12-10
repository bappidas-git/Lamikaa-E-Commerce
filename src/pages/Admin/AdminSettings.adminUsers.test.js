// =============================================================================
// Settings — who is shown the "Admin Users" tab
// =============================================================================
// The tab is the Super Admin's alone. A Store Manager can open Settings and use
// its other five tabs, but is shown no sign of this one. The tab's own contents
// are tested in components/AdminUsersTab.test.js; here it is a stub.
// =============================================================================

jest.mock("../../services/api", () => ({
  __esModule: true,
  default: {
    admin: {
      getSettings: jest.fn(),
      getCategories: jest.fn(),
      getHeroConfig: jest.fn(),
      getAnnouncements: jest.fn(),
      getFaqs: jest.fn(),
      getSiteContent: jest.fn(),
      updateSettings: jest.fn(),
    },
    products: { getHeroProducts: jest.fn() },
  },
}));
jest.mock("./components/AdminUsersTab", () => ({
  __esModule: true,
  default: () => <div data-testid="admin-users-tab-stub">admin users manager</div>,
}));

const mockSession = { admin: null };
jest.mock("../../context/AdminContext", () => ({
  __esModule: true,
  useAdmin: () => mockSession,
}));

import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import apiService from "../../services/api";
import AdminSettings from "./AdminSettings";

beforeEach(() => {
  apiService.admin.getSettings.mockResolvedValue({ store: {}, payment: {}, social: {} });
  apiService.admin.getCategories.mockResolvedValue([]);
  apiService.admin.getHeroConfig.mockResolvedValue({});
  apiService.admin.getAnnouncements.mockResolvedValue([]);
  apiService.admin.getFaqs.mockResolvedValue([]);
  apiService.admin.getSiteContent.mockResolvedValue({});
  apiService.products.getHeroProducts.mockResolvedValue([]);
});

const renderSettings = async () => {
  render(
    <MemoryRouter>
      <AdminSettings />
    </MemoryRouter>
  );
  // Let the settings request settle so nothing updates after the test ends.
  await screen.findByRole("button", { name: /Save Changes/ });
};

it("gives a Super Admin a sixth tab that opens the admin users manager", async () => {
  mockSession.admin = { id: 1, role: "super_admin" };
  await renderSettings();
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
    "General",
    "Categories",
    "Storefront",
    "FAQs",
    "Social Links",
    "Admin Users",
  ]);
  expect(screen.queryByTestId("admin-users-tab-stub")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("tab", { name: "Admin Users" }));
  expect(screen.getByTestId("admin-users-tab-stub")).toBeInTheDocument();
  expect(screen.getByRole("tabpanel", { name: "Admin Users" })).toBeInTheDocument();
});

it("treats the original owner account (no role on record) as a Super Admin", async () => {
  mockSession.admin = { id: 1 };
  await renderSettings();
  expect(screen.getByRole("tab", { name: "Admin Users" })).toBeInTheDocument();
});

it("shows every other role the five store tabs and nothing else", async () => {
  mockSession.admin = { id: 2, role: "store_manager" };
  await renderSettings();
  expect(screen.getAllByRole("tab").map((tab) => tab.textContent)).toEqual([
    "General",
    "Categories",
    "Storefront",
    "FAQs",
    "Social Links",
  ]);
  expect(screen.queryByTestId("admin-users-tab-stub")).not.toBeInTheDocument();
});
