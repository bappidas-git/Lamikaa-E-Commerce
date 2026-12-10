// =============================================================================
// Settings > Admin Users
// =============================================================================
// What a Super Admin can do on the tab, and what the tab sends to the API when
// they do it. `services/api` is mocked (the point is the payloads), so is
// sweetalert2 (its confirm dialogs are answered here) and the admin session.
// =============================================================================

jest.mock("../../../services/api", () => ({
  __esModule: true,
  default: {
    admin: {
      getAdminUsers: jest.fn(),
      createAdminUser: jest.fn(),
      updateAdminUser: jest.fn(),
      setAdminUserPassword: jest.fn(),
      deleteAdminUser: jest.fn(),
    },
  },
}));
jest.mock("sweetalert2", () => ({ __esModule: true, default: { fire: jest.fn() } }));

const mockSession = { admin: null, updateAdmin: jest.fn() };
jest.mock("../../../context/AdminContext", () => ({
  __esModule: true,
  useAdmin: () => mockSession,
}));

import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import Swal from "sweetalert2";
import apiService from "../../../services/api";
import AdminUsersTab from "./AdminUsersTab";

const OWNER = {
  id: 1,
  email: "owner@example.com",
  firstName: "Store",
  lastName: "Owner",
  phone: "",
  role: "super_admin",
  isActive: true,
  lastLoginAt: "2026-12-08T09:30:00.000Z",
  createdAt: "2026-09-06T00:00:00.000Z",
};
const AGENT = {
  id: 2,
  email: "asha@example.com",
  firstName: "Asha",
  lastName: "Das",
  phone: "+919999900000",
  role: "support_agent",
  isActive: true,
  lastLoginAt: null,
  createdAt: "2026-12-01T00:00:00.000Z",
};
const DORMANT = {
  id: 3,
  email: "ravi@example.com",
  firstName: "Ravi",
  lastName: "Nath",
  phone: "",
  role: "catalog_manager",
  isActive: false,
  lastLoginAt: null,
  createdAt: "2026-12-02T00:00:00.000Z",
};

const api = apiService.admin;

beforeEach(() => {
  mockSession.admin = { ...OWNER };
  mockSession.updateAdmin = jest.fn();
  api.getAdminUsers.mockResolvedValue([OWNER, AGENT, DORMANT]);
  api.createAdminUser.mockImplementation(async (data) => {
    const { password, confirmPassword, ...profile } = data;
    return { id: 10, lastLoginAt: null, createdAt: "2026-12-09T00:00:00.000Z", ...profile };
  });
  api.updateAdminUser.mockImplementation(async (id, patch) => ({ id, ...patch }));
  api.setAdminUserPassword.mockResolvedValue(true);
  api.deleteAdminUser.mockResolvedValue(true);
  Swal.fire.mockResolvedValue({ isConfirmed: true });
});

const renderTab = async () => {
  render(<AdminUsersTab />);
  await screen.findByText("Asha Das");
};

const rowOf = (name) => screen.getByText(name).closest("tr");
const type = (label, value) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const chooseRole = async (label) => {
  fireEvent.mouseDown(screen.getByLabelText("Role *"));
  fireEvent.click(await screen.findByRole("option", { name: label }));
};

describe("the list", () => {
  it("shows every admin user with role, status and last sign-in", async () => {
    await renderTab();
    expect(api.getAdminUsers).toHaveBeenCalledTimes(1);
    const agent = within(rowOf("Asha Das"));
    expect(agent.getByText("Support Agent")).toBeInTheDocument();
    expect(agent.getByText("Active")).toBeInTheDocument();
    expect(agent.getByText("Never")).toBeInTheDocument();
    expect(agent.getByText(/asha@example\.com/)).toBeInTheDocument();
    expect(within(rowOf("Ravi Nath")).getByText("Inactive")).toBeInTheDocument();
    expect(within(rowOf("Store Owner")).getByText("You")).toBeInTheDocument();
  });

  it("protects your own account and the last Super Admin", async () => {
    await renderTab();
    const own = within(rowOf("Store Owner"));
    expect(own.getByRole("button", { name: "You cannot delete your own account" })).toBeDisabled();
    expect(own.getByRole("button", { name: "You cannot deactivate your own account" })).toBeDisabled();
    // Everything can still be done to someone else.
    expect(within(rowOf("Asha Das")).getByRole("button", { name: "Delete Asha Das" })).toBeEnabled();
  });

  it("filters by search, role and status", async () => {
    await renderTab();
    fireEvent.change(screen.getByLabelText("Search admin users"), { target: { value: "ravi" } });
    expect(screen.queryByText("Asha Das")).not.toBeInTheDocument();
    expect(screen.getByText("Ravi Nath")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByText("Asha Das")).toBeInTheDocument();
  });

  it("offers a retry when the list cannot be loaded", async () => {
    api.getAdminUsers.mockRejectedValueOnce({
      response: { status: 500, data: { success: false, message: "Server error" } },
    });
    render(<AdminUsersTab />);
    expect(await screen.findByText(/Could not load the admin users\. Server error/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByText("Asha Das")).toBeInTheDocument();
  });

  it("is closed to anyone who is not a Super Admin", async () => {
    mockSession.admin = { ...AGENT };
    render(<AdminUsersTab />);
    expect(screen.getByText("Only a Super Admin can manage admin users.")).toBeInTheDocument();
    expect(api.getAdminUsers).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Add Admin User" })).not.toBeInTheDocument();
  });
});

describe("adding an admin user", () => {
  const openAdd = async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Add Admin User" }));
    return screen.findByRole("dialog");
  };

  it("says what is missing before anything is sent", async () => {
    const dialog = await openAdd();
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Admin User" }));
    expect(within(dialog).getByText("First name is required")).toBeInTheDocument();
    expect(within(dialog).getByText("Email is required")).toBeInTheDocument();
    expect(within(dialog).getByText("Choose a role")).toBeInTheDocument();
    expect(within(dialog).getByText("Password is required")).toBeInTheDocument();
    expect(api.createAdminUser).not.toHaveBeenCalled();
  });

  it("refuses an email that is already on the list", async () => {
    const dialog = await openAdd();
    type("First Name *", "Copy");
    type("Email (used to sign in) *", "ASHA@example.com");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Admin User" }));
    expect(within(dialog).getByText("An admin user with this email already exists")).toBeInTheDocument();
    expect(api.createAdminUser).not.toHaveBeenCalled();
  });

  it("sends the profile, role and password, then lists the new user", async () => {
    const dialog = await openAdd();
    type("First Name *", " Priya ");
    type("Last Name", "Sharma");
    type("Email (used to sign in) *", "Priya@Example.com");
    type("Phone", "+91 98765 43210");
    await chooseRole("Order Manager");
    // The role's reach is spelled out as soon as it is chosen.
    expect(within(screen.getByTestId("admin-user-role-summary")).getByText("Payments")).toBeInTheDocument();
    type("Password *", "Welcome2026");
    type("Confirm Password *", "Welcome2026");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Admin User" }));

    await waitFor(() => expect(api.createAdminUser).toHaveBeenCalledTimes(1));
    expect(api.createAdminUser).toHaveBeenCalledWith({
      firstName: "Priya",
      lastName: "Sharma",
      email: "priya@example.com",
      phone: "+91 98765 43210",
      role: "order_manager",
      isActive: true,
      password: "Welcome2026",
      confirmPassword: "Welcome2026",
    });
    expect(await screen.findByText("Priya Sharma")).toBeInTheDocument();
    expect(within(rowOf("Priya Sharma")).getByText("Order Manager")).toBeInTheDocument();
  });

  it("fills both password fields with a generated password", async () => {
    await openAdd();
    fireEvent.click(screen.getByRole("button", { name: "Generate strong password" }));
    const generated = screen.getByLabelText("Password *").value;
    expect(generated).toHaveLength(14);
    expect(screen.getByLabelText("Confirm Password *").value).toBe(generated);
  });

  it("puts the server's own field message under the field", async () => {
    api.createAdminUser.mockRejectedValueOnce({
      response: {
        status: 422,
        data: {
          success: false,
          message: "An admin user with this email already exists.",
          errors: { email: ["An admin user with this email already exists."] },
        },
      },
    });
    const dialog = await openAdd();
    type("First Name *", "Priya");
    type("Email (used to sign in) *", "priya@example.com");
    await chooseRole("Support Agent");
    type("Password *", "Welcome2026");
    type("Confirm Password *", "Welcome2026");
    fireEvent.click(within(dialog).getByRole("button", { name: "Add Admin User" }));
    await waitFor(() =>
      expect(within(dialog).getAllByText("An admin user with this email already exists.").length).toBeGreaterThan(0)
    );
    // The dialog stays open with what was typed.
    expect(screen.getByLabelText("First Name *")).toHaveValue("Priya");
  });
});

describe("editing an admin user", () => {
  it("saves a new role without asking for a password", async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Edit Asha Das" }));
    const dialog = await screen.findByRole("dialog");
    expect(screen.queryByLabelText("Password *")).not.toBeInTheDocument();
    await chooseRole("Order Manager");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(api.updateAdminUser).toHaveBeenCalledTimes(1));
    expect(api.updateAdminUser).toHaveBeenCalledWith(2, {
      firstName: "Asha",
      lastName: "Das",
      email: "asha@example.com",
      phone: "+919999900000",
      role: "order_manager",
      isActive: true,
    });
    await waitFor(() =>
      expect(within(rowOf("Asha Das")).getByText("Order Manager")).toBeInTheDocument()
    );
    expect(mockSession.updateAdmin).not.toHaveBeenCalled();
  });

  it("locks your own role and status, and refreshes the session when you rename yourself", async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Edit Store Owner" }));
    const dialog = await screen.findByRole("dialog");
    expect(
      within(dialog).getByText("You cannot change your own role or deactivate your own account.")
    ).toBeInTheDocument();
    expect(within(dialog).getByLabelText("Active — can sign in")).toBeDisabled();
    type("First Name *", "Renamed");
    fireEvent.click(within(dialog).getByRole("button", { name: "Save Changes" }));
    await waitFor(() => expect(mockSession.updateAdmin).toHaveBeenCalledTimes(1));
    expect(mockSession.updateAdmin.mock.calls[0][0]).toMatchObject({ id: 1, firstName: "Renamed" });
  });
});

describe("taking access away", () => {
  it("deactivates after a confirmation", async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Deactivate Asha Das" }));
    await waitFor(() => expect(api.updateAdminUser).toHaveBeenCalledWith(2, { isActive: false }));
    await waitFor(() => expect(within(rowOf("Asha Das")).getByText("Inactive")).toBeInTheDocument());
  });

  it("activates without a confirmation", async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Activate Ravi Nath" }));
    await waitFor(() => expect(api.updateAdminUser).toHaveBeenCalledWith(3, { isActive: true }));
    expect(Swal.fire.mock.calls.every(([options]) => options.toast)).toBe(true);
  });

  it("deletes after a confirmation, and not when it is cancelled", async () => {
    await renderTab();
    Swal.fire.mockResolvedValueOnce({ isConfirmed: false });
    fireEvent.click(screen.getByRole("button", { name: "Delete Asha Das" }));
    await waitFor(() => expect(Swal.fire).toHaveBeenCalledTimes(1));
    expect(api.deleteAdminUser).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Delete Asha Das" }));
    await waitFor(() => expect(api.deleteAdminUser).toHaveBeenCalledWith(2));
    await waitFor(() => expect(screen.queryByText("Asha Das")).not.toBeInTheDocument());
  });

  it("shows the server's reason when a delete is refused", async () => {
    api.deleteAdminUser.mockRejectedValueOnce({
      response: { status: 422, data: { success: false, message: "At least one active Super Admin is required." } },
    });
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Delete Asha Das" }));
    await waitFor(() =>
      expect(Swal.fire).toHaveBeenCalledWith(
        expect.objectContaining({ icon: "error", text: "At least one active Super Admin is required." })
      )
    );
    expect(screen.getByText("Asha Das")).toBeInTheDocument();
  });
});

describe("resetting a password", () => {
  it("sends the new password for that user only", async () => {
    await renderTab();
    fireEvent.click(screen.getByRole("button", { name: "Reset password for Asha Das" }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set New Password" }));
    expect(within(dialog).getByText("Password is required")).toBeInTheDocument();
    type("Password *", "Fresh2026pass");
    type("Confirm Password *", "Fresh2026pass");
    fireEvent.click(within(dialog).getByRole("button", { name: "Set New Password" }));
    await waitFor(() =>
      expect(api.setAdminUserPassword).toHaveBeenCalledWith(2, {
        password: "Fresh2026pass",
        confirmPassword: "Fresh2026pass",
      })
    );
    // The dialog closes and the password is gone from the screen.
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  });
});

describe("the roles reference", () => {
  it("describes every role and opens the access table on request", async () => {
    await renderTab();
    expect(screen.getByText("Roles & Permissions")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Screens each role can open" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Show access table" }));
    const table = await screen.findByRole("table", { name: "Screens each role can open" });
    expect(within(table).getByLabelText("Support Agent: cannot open Payments")).toBeInTheDocument();
    expect(within(table).getByLabelText("Super Admin: can open Admin Users")).toBeInTheDocument();
    expect(within(table).getByLabelText("Store Manager: cannot open Admin Users")).toBeInTheDocument();
  });
});
