import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Card,
  CardContent,
  Chip,
  CircularProgress,
  Collapse,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Skeleton,
  Switch,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Tooltip,
  Typography,
} from "@mui/material";
import { Icon } from "@iconify/react";
import Swal from "sweetalert2";
import apiService from "../../../services/api";
import { getErrorMessage } from "../../../utils/errorMessage";
import { useAdmin } from "../../../context/AdminContext";
import { ADMIN_PALETTE } from "../../../theme/adminTheme";
import {
  ADMIN_MODULE_GROUPS,
  ADMIN_ROLES,
  SUPER_ADMIN_ROLE,
  getRole,
  getRoleLabel,
  isSuperAdmin,
  roleHasModule,
} from "../../../utils/adminRoles";
import {
  adminDisplayName,
  adminInitials,
  formatAdminDate,
  formatAdminDateTime,
  generateAdminPassword,
  normalizeAdminEmail,
  validateAdminUserForm,
  validatePasswordPair,
} from "../../../utils/adminUsers";

// =============================================================================
// Settings > Admin Users
// =============================================================================
// Where a Super Admin adds the people who run the store, gives each one a role,
// and takes access away again. Everything on this tab talks to
// `apiService.admin.*AdminUser*` — json-server's `admins` collection on
// localhost, `/admin/admin-users` on the live API (Admin_Users_API_Guideline.md).
//
// Three rules the UI enforces before the server has to:
//   1. You cannot delete, deactivate or change the role of YOUR OWN account —
//      that is how a panel ends up with nobody able to manage it.
//   2. The last active Super Admin cannot be deleted, deactivated or demoted.
//   3. A password is typed (or generated) by the Super Admin and handed over;
//      it is never shown again after the dialog closes.
// =============================================================================

const EMPTY_FORM = {
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  role: "",
  isActive: true,
  password: "",
  confirmPassword: "",
};

const toast = (icon, title, text) =>
  Swal.fire({
    icon,
    title,
    text,
    toast: true,
    position: "bottom-end",
    showConfirmButton: false,
    timer: icon === "error" ? 4500 : 2500,
    timerProgressBar: true,
  });

const isActiveUser = (user) => user?.isActive !== false;

// A disabled button swallows pointer events, so its Tooltip needs a wrapper to
// hang on — otherwise the reason it is disabled can never be read.
const ActionButton = ({ title, icon, onClick, disabled, color, busy }) => (
  <Tooltip title={title}>
    <span>
      <IconButton
        size="small"
        aria-label={title}
        onClick={onClick}
        disabled={disabled || busy}
        color={color}
      >
        {busy ? <CircularProgress size={18} /> : <Icon icon={icon} />}
      </IconButton>
    </span>
  </Tooltip>
);

const RoleChip = ({ value, size = "small" }) => {
  const role = getRole(value || SUPER_ADMIN_ROLE);
  return (
    <Chip
      size={size}
      label={getRoleLabel(value)}
      color={role?.color || "default"}
      variant={role?.value === SUPER_ADMIN_ROLE ? "filled" : "outlined"}
      sx={{ fontWeight: 600 }}
    />
  );
};

/** Password + confirmation, with show/hide, a generator and copy-to-clipboard. */
const PasswordFields = ({ idPrefix, password, confirmPassword, errors, onChange, disabled }) => {
  const [visible, setVisible] = useState(false);
  const [copied, setCopied] = useState(false);

  const handleGenerate = () => {
    const generated = generateAdminPassword();
    onChange({ password: generated, confirmPassword: generated });
    setVisible(true);
    setCopied(false);
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      // Clipboard access is refused on plain http and in some browsers — the
      // password is visible in the field, so it can still be copied by hand.
      setVisible(true);
    }
  };

  const type = visible ? "text" : "password";
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} sm={6}>
        <TextField
          id={`${idPrefix}-password`}
          fullWidth
          size="small"
          label="Password *"
          type={type}
          value={password}
          autoComplete="new-password"
          disabled={disabled}
          onChange={(e) => {
            setCopied(false);
            onChange({ password: e.target.value });
          }}
          error={Boolean(errors.password)}
          helperText={errors.password || "At least 8 characters, with a letter and a number"}
          InputProps={{
            endAdornment: (
              <InputAdornment position="end">
                <IconButton
                  size="small"
                  edge="end"
                  aria-label={visible ? "Hide password" : "Show password"}
                  onClick={() => setVisible((v) => !v)}
                >
                  <Icon icon={visible ? "mdi:eye-off-outline" : "mdi:eye-outline"} />
                </IconButton>
              </InputAdornment>
            ),
          }}
        />
      </Grid>
      <Grid item xs={12} sm={6}>
        <TextField
          id={`${idPrefix}-confirm-password`}
          fullWidth
          size="small"
          label="Confirm Password *"
          type={type}
          value={confirmPassword}
          autoComplete="new-password"
          disabled={disabled}
          onChange={(e) => onChange({ confirmPassword: e.target.value })}
          error={Boolean(errors.confirmPassword)}
          helperText={errors.confirmPassword || " "}
        />
      </Grid>
      <Grid item xs={12} sx={{ display: "flex", gap: 1, flexWrap: "wrap", pt: "0 !important" }}>
        <Button
          size="small"
          variant="outlined"
          onClick={handleGenerate}
          disabled={disabled}
          startIcon={<Icon icon="mdi:auto-fix" />}
        >
          Generate strong password
        </Button>
        <Button
          size="small"
          onClick={handleCopy}
          disabled={disabled || !password}
          startIcon={<Icon icon={copied ? "mdi:check" : "mdi:content-copy"} />}
        >
          {copied ? "Copied" : "Copy"}
        </Button>
      </Grid>
    </Grid>
  );
};

const AdminUsersTab = () => {
  const { admin: currentAdmin, updateAdmin } = useAdmin();
  const currentId = currentAdmin?.id ?? null;
  const allowed = isSuperAdmin(currentAdmin);

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [search, setSearch] = useState("");
  const [roleFilter, setRoleFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [matrixOpen, setMatrixOpen] = useState(false);

  // Add / Edit dialog. `editing` is the row being edited, or null when adding.
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formErrors, setFormErrors] = useState({});
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);

  // Reset-password dialog.
  const [passwordTarget, setPasswordTarget] = useState(null);
  const [passwordForm, setPasswordForm] = useState({ password: "", confirmPassword: "" });
  const [passwordErrors, setPasswordErrors] = useState({});
  const [passwordError, setPasswordError] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);

  // The row whose activate / delete request is in flight.
  const [busyId, setBusyId] = useState(null);

  const loadUsers = useCallback(async () => {
    try {
      setLoading(true);
      setLoadError("");
      const rows = await apiService.admin.getAdminUsers();
      setUsers(Array.isArray(rows) ? rows : []);
    } catch (error) {
      setLoadError(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) loadUsers();
    else setLoading(false);
  }, [allowed, loadUsers]);

  const activeSuperAdmins = useMemo(
    () =>
      users.filter(
        (u) => isActiveUser(u) && (u.role || SUPER_ADMIN_ROLE) === SUPER_ADMIN_ROLE
      ).length,
    [users]
  );

  const isSelf = (user) => currentId !== null && user?.id === currentId;
  const isLastSuperAdmin = (user) =>
    isActiveUser(user) &&
    (user?.role || SUPER_ADMIN_ROLE) === SUPER_ADMIN_ROLE &&
    activeSuperAdmins <= 1;

  /** Why this row's access cannot be reduced — "" when it can. */
  const protectedReason = (user, action) => {
    if (isSelf(user)) return `You cannot ${action} your own account`;
    if (isLastSuperAdmin(user)) return `The last active Super Admin cannot be ${action}d`;
    return "";
  };

  const summary = useMemo(
    () => ({
      total: users.length,
      active: users.filter(isActiveUser).length,
      inactive: users.filter((u) => !isActiveUser(u)).length,
      superAdmins: users.filter((u) => (u.role || SUPER_ADMIN_ROLE) === SUPER_ADMIN_ROLE).length,
    }),
    [users]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return users.filter((u) => {
      if (roleFilter !== "all" && (u.role || SUPER_ADMIN_ROLE) !== roleFilter) return false;
      if (statusFilter === "active" && !isActiveUser(u)) return false;
      if (statusFilter === "inactive" && isActiveUser(u)) return false;
      if (!q) return true;
      return [u.firstName, u.lastName, `${u.firstName || ""} ${u.lastName || ""}`, u.email, u.phone]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [users, search, roleFilter, statusFilter]);

  const filtersActive = Boolean(search.trim()) || roleFilter !== "all" || statusFilter !== "all";

  // ---------------------------------------------------------------- add / edit
  const openAdd = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormErrors({});
    setFormError("");
    setFormOpen(true);
  };

  const openEdit = (user) => {
    setEditing(user);
    setForm({
      ...EMPTY_FORM,
      firstName: user.firstName || "",
      lastName: user.lastName || "",
      email: user.email || "",
      phone: user.phone || "",
      role: user.role || SUPER_ADMIN_ROLE,
      isActive: isActiveUser(user),
    });
    setFormErrors({});
    setFormError("");
    setFormOpen(true);
  };

  const closeForm = () => {
    if (saving) return;
    setFormOpen(false);
  };

  const setField = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    // Clear the message under a field as soon as it is touched again.
    setFormErrors((prev) => {
      const next = { ...prev };
      Object.keys(patch).forEach((key) => delete next[key]);
      return next;
    });
  };

  // In the edit dialog, the two controls that would reduce the row's own access.
  const editingSelf = Boolean(editing) && isSelf(editing);
  const editingLastSuper = Boolean(editing) && isLastSuperAdmin(editing);
  const roleLocked = editingSelf || editingLastSuper;
  const statusLocked = editingSelf || editingLastSuper;
  const lockReason = editingSelf
    ? "You cannot change your own role or deactivate your own account."
    : editingLastSuper
    ? "This is the only active Super Admin, so the role and status are locked."
    : "";

  const handleSave = async () => {
    const errors = validateAdminUserForm(form, {
      requirePassword: !editing,
      existing: users,
      currentId: editing?.id ?? null,
    });
    setFormErrors(errors);
    if (Object.keys(errors).length > 0) return;

    const profile = {
      firstName: form.firstName.trim(),
      lastName: form.lastName.trim(),
      email: normalizeAdminEmail(form.email),
      phone: form.phone.trim(),
      role: form.role,
      isActive: Boolean(form.isActive),
    };

    try {
      setSaving(true);
      setFormError("");
      if (editing) {
        const saved = await apiService.admin.updateAdminUser(editing.id, profile);
        const merged = { ...editing, ...profile, ...(saved || {}) };
        setUsers((prev) => prev.map((u) => (u.id === editing.id ? merged : u)));
        // Your own name / email changed: the header and the stored session
        // should say so without a fresh sign-in.
        if (isSelf(editing) && typeof updateAdmin === "function") updateAdmin(merged);
        setFormOpen(false);
        toast("success", "Admin user updated");
      } else {
        const created = await apiService.admin.createAdminUser({
          ...profile,
          password: form.password,
          confirmPassword: form.confirmPassword,
        });
        setUsers((prev) => [...prev, { ...profile, ...(created || {}) }]);
        setFormOpen(false);
        toast("success", "Admin user added", `${profile.email} can now sign in.`);
      }
    } catch (error) {
      // A field-level refusal from the server (422 with `errors`) goes back
      // under the field; anything else is shown above the form.
      const serverErrors = error?.response?.data?.errors;
      if (serverErrors && typeof serverErrors === "object") {
        const mapped = {};
        Object.entries(serverErrors).forEach(([field, messages]) => {
          const key = field === "password_confirmation" ? "confirmPassword" : field;
          mapped[key] = Array.isArray(messages) ? messages[0] : String(messages);
        });
        setFormErrors(mapped);
      } else if (error?.field) {
        setFormErrors({ [error.field]: error.message });
      }
      setFormError(getErrorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  // ------------------------------------------------------------ reset password
  const openPassword = (user) => {
    setPasswordTarget(user);
    setPasswordForm({ password: "", confirmPassword: "" });
    setPasswordErrors({});
    setPasswordError("");
  };

  const closePassword = () => {
    if (savingPassword) return;
    setPasswordTarget(null);
  };

  const handleSavePassword = async () => {
    const errors = validatePasswordPair(passwordForm.password, passwordForm.confirmPassword);
    setPasswordErrors(errors);
    if (Object.keys(errors).length > 0) return;
    try {
      setSavingPassword(true);
      setPasswordError("");
      await apiService.admin.setAdminUserPassword(passwordTarget.id, {
        password: passwordForm.password,
        confirmPassword: passwordForm.confirmPassword,
      });
      const name = adminDisplayName(passwordTarget);
      setPasswordTarget(null);
      toast("success", "Password changed", `${name} must sign in with the new password.`);
    } catch (error) {
      setPasswordError(getErrorMessage(error));
    } finally {
      setSavingPassword(false);
    }
  };

  // ------------------------------------------------------ activate / deactivate
  const handleToggleActive = async (user) => {
    const activating = !isActiveUser(user);
    if (!activating) {
      const result = await Swal.fire({
        title: `Deactivate ${adminDisplayName(user)}?`,
        text: "They will be signed out and will not be able to sign in until the account is activated again.",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: ADMIN_PALETTE.error.main,
        confirmButtonText: "Deactivate",
        cancelButtonText: "Cancel",
      });
      if (!result.isConfirmed) return;
    }
    try {
      setBusyId(user.id);
      const saved = await apiService.admin.updateAdminUser(user.id, { isActive: activating });
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, ...(saved || {}), isActive: activating } : u))
      );
      toast("success", activating ? "Account activated" : "Account deactivated");
    } catch (error) {
      toast("error", "Could not update the account", getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  // -------------------------------------------------------------------- delete
  const handleDelete = async (user) => {
    const result = await Swal.fire({
      title: `Delete ${adminDisplayName(user)}?`,
      html:
        `<b>${user.email}</b> will lose access to the admin panel immediately.<br/>` +
        "This cannot be undone. To take access away for a while, deactivate the account instead.",
      icon: "warning",
      showCancelButton: true,
      confirmButtonColor: ADMIN_PALETTE.error.main,
      confirmButtonText: "Delete",
      cancelButtonText: "Cancel",
    });
    if (!result.isConfirmed) return;
    try {
      setBusyId(user.id);
      await apiService.admin.deleteAdminUser(user.id);
      setUsers((prev) => prev.filter((u) => u.id !== user.id));
      toast("success", "Admin user deleted");
    } catch (error) {
      toast("error", "Could not delete the admin user", getErrorMessage(error));
    } finally {
      setBusyId(null);
    }
  };

  // --------------------------------------------------------------------- render
  if (!allowed) {
    return (
      <Alert severity="info" icon={<Icon icon="mdi:shield-lock-outline" />}>
        Only a Super Admin can manage admin users.
      </Alert>
    );
  }

  const selectedRole = getRole(form.role);
  const selectedRoleModules = selectedRole
    ? ADMIN_MODULE_GROUPS.flatMap((g) => g.modules).filter((m) => selectedRole.modules.includes(m.key))
    : [];

  const summaryTiles = [
    { label: "Admin users", value: summary.total, icon: "mdi:account-multiple-outline" },
    { label: "Active", value: summary.active, icon: "mdi:account-check-outline" },
    { label: "Inactive", value: summary.inactive, icon: "mdi:account-off-outline" },
    { label: "Super Admins", value: summary.superAdmins, icon: "mdi:shield-crown-outline" },
  ];

  return (
    <Box>
      {/* Heading + primary action */}
      <Box
        sx={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 2,
          mb: 3,
        }}
      >
        <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 640 }}>
          The people who can sign in to this admin panel. Give each person their own account and
          the role that matches their job — a role decides which screens they can open.
        </Typography>
        <Button variant="contained" onClick={openAdd} startIcon={<Icon icon="mdi:account-plus" />}>
          Add Admin User
        </Button>
      </Box>

      {/* Summary */}
      <Grid container spacing={2} sx={{ mb: 3 }}>
        {summaryTiles.map((tile) => (
          <Grid item xs={6} md={3} key={tile.label}>
            <Paper elevation={0} sx={{ p: 2, border: "1px solid", borderColor: "divider" }}>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Box sx={{ display: "flex", color: "primary.main" }}>
                  <Icon icon={tile.icon} style={{ fontSize: 24 }} />
                </Box>
                <Box>
                  <Typography variant="caption" color="text.secondary">
                    {tile.label}
                  </Typography>
                  <Typography variant="h6" component="p" fontWeight="bold">
                    {loading ? "—" : tile.value}
                  </Typography>
                </Box>
              </Box>
            </Paper>
          </Grid>
        ))}
      </Grid>

      {loadError && (
        <Alert
          severity="error"
          sx={{ mb: 3 }}
          action={
            <Button color="inherit" size="small" onClick={loadUsers}>
              Retry
            </Button>
          }
        >
          Could not load the admin users. {loadError}
        </Alert>
      )}

      {/* List */}
      <Paper elevation={0} sx={{ border: "1px solid", borderColor: "divider", overflow: "hidden" }}>
        <Box
          sx={{
            p: 2,
            display: "flex",
            gap: 2,
            flexWrap: "wrap",
            alignItems: "center",
            borderBottom: "1px solid",
            borderColor: "divider",
          }}
        >
          <TextField
            placeholder="Search by name, email or phone..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            size="small"
            sx={{ flex: "1 1 260px", maxWidth: 360 }}
            inputProps={{ "aria-label": "Search admin users" }}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <Icon icon="mdi:magnify" />
                </InputAdornment>
              ),
            }}
          />
          <TextField
            select
            size="small"
            label="Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            sx={{ minWidth: 200 }}
          >
            <MenuItem value="all">All roles</MenuItem>
            {ADMIN_ROLES.map((role) => (
              <MenuItem key={role.value} value={role.value}>
                {role.label}
              </MenuItem>
            ))}
          </TextField>
          <TextField
            select
            size="small"
            label="Status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            sx={{ minWidth: 140 }}
          >
            <MenuItem value="all">All</MenuItem>
            <MenuItem value="active">Active</MenuItem>
            <MenuItem value="inactive">Inactive</MenuItem>
          </TextField>
          {filtersActive && (
            <Button
              size="small"
              onClick={() => {
                setSearch("");
                setRoleFilter("all");
                setStatusFilter("all");
              }}
            >
              Clear filters
            </Button>
          )}
        </Box>

        <TableContainer>
          <Table sx={{ minWidth: 860 }} aria-label="Admin users">
            <TableHead>
              <TableRow>
                <TableCell>Admin user</TableCell>
                <TableCell>Role</TableCell>
                <TableCell>Status</TableCell>
                <TableCell>Last sign-in</TableCell>
                <TableCell>Added</TableCell>
                <TableCell align="right">Actions</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {loading ? (
                [...Array(3)].map((_, i) => (
                  <TableRow key={i}>
                    <TableCell colSpan={6}>
                      <Skeleton height={52} />
                    </TableCell>
                  </TableRow>
                ))
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} align="center" sx={{ py: 6 }}>
                    <Typography color="text.secondary">
                      {users.length === 0 && !loadError
                        ? "No admin users yet"
                        : "No admin users match these filters"}
                    </Typography>
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((user) => {
                  const active = isActiveUser(user);
                  const self = isSelf(user);
                  const deactivateBlocked = active ? protectedReason(user, "deactivate") : "";
                  const deleteBlocked = self
                    ? "You cannot delete your own account"
                    : isLastSuperAdmin(user)
                    ? "The last active Super Admin cannot be deleted"
                    : "";
                  return (
                    <TableRow key={user.id} hover>
                      <TableCell>
                        <Box sx={{ display: "flex", alignItems: "center", gap: 2 }}>
                          <Avatar
                            alt=""
                            sx={{
                              width: 40,
                              height: 40,
                              bgcolor: active ? "primary.main" : "action.disabled",
                              fontSize: "0.9rem",
                              fontWeight: 600,
                            }}
                          >
                            {adminInitials(user)}
                          </Avatar>
                          <Box sx={{ minWidth: 0 }}>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                              <Typography variant="body2" fontWeight={500}>
                                {adminDisplayName(user)}
                              </Typography>
                              {self && <Chip label="You" size="small" sx={{ height: 20, fontSize: "0.7rem" }} />}
                            </Box>
                            <Typography variant="caption" color="text.secondary" display="block">
                              {user.email}
                              {user.phone ? ` · ${user.phone}` : ""}
                            </Typography>
                          </Box>
                        </Box>
                      </TableCell>
                      <TableCell>
                        <Tooltip title={getRole(user.role || SUPER_ADMIN_ROLE)?.description || ""}>
                          <span>
                            <RoleChip value={user.role} />
                          </span>
                        </Tooltip>
                      </TableCell>
                      <TableCell>
                        <Chip
                          label={active ? "Active" : "Inactive"}
                          size="small"
                          color={active ? "success" : "default"}
                        />
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">
                          {formatAdminDateTime(user.lastLoginAt, "Never")}
                        </Typography>
                      </TableCell>
                      <TableCell>
                        <Typography variant="body2">{formatAdminDate(user.createdAt)}</Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
                        <ActionButton
                          title={`Edit ${adminDisplayName(user)}`}
                          icon="mdi:pencil-outline"
                          onClick={() => openEdit(user)}
                        />
                        <ActionButton
                          title={`Reset password for ${adminDisplayName(user)}`}
                          icon="mdi:key-variant"
                          onClick={() => openPassword(user)}
                        />
                        <ActionButton
                          title={
                            deactivateBlocked ||
                            `${active ? "Deactivate" : "Activate"} ${adminDisplayName(user)}`
                          }
                          icon={active ? "mdi:account-off-outline" : "mdi:account-check-outline"}
                          onClick={() => handleToggleActive(user)}
                          disabled={Boolean(deactivateBlocked)}
                          busy={busyId === user.id}
                        />
                        <ActionButton
                          title={deleteBlocked || `Delete ${adminDisplayName(user)}`}
                          icon="mdi:trash-can-outline"
                          onClick={() => handleDelete(user)}
                          disabled={Boolean(deleteBlocked) || busyId === user.id}
                          color="error"
                        />
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Paper>

      {/* Roles & permissions reference */}
      <Card sx={{ mt: 3 }}>
        <CardContent>
          <Box
            sx={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              gap: 2,
              flexWrap: "wrap",
            }}
          >
            <Box sx={{ display: "flex", alignItems: "center" }}>
              <Icon icon="mdi:shield-account-outline" style={{ fontSize: 24, marginRight: 8 }} />
              <Typography variant="h6" component="h2">
                Roles &amp; Permissions
              </Typography>
            </Box>
            <Button
              size="small"
              onClick={() => setMatrixOpen((open) => !open)}
              aria-expanded={matrixOpen}
              endIcon={<Icon icon={matrixOpen ? "mdi:chevron-up" : "mdi:chevron-down"} />}
            >
              {matrixOpen ? "Hide access table" : "Show access table"}
            </Button>
          </Box>
          <Divider sx={{ my: 2 }} />
          <Grid container spacing={2}>
            {ADMIN_ROLES.map((role) => (
              <Grid item xs={12} md={6} key={role.value}>
                <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 0.5 }}>
                  <RoleChip value={role.value} />
                  <Typography variant="caption" color="text.secondary">
                    {users.filter((u) => (u.role || SUPER_ADMIN_ROLE) === role.value).length} user(s)
                  </Typography>
                </Box>
                <Typography variant="body2" color="text.secondary">
                  {role.description}
                </Typography>
              </Grid>
            ))}
          </Grid>

          <Collapse in={matrixOpen} unmountOnExit>
            <TableContainer sx={{ mt: 3, border: "1px solid", borderColor: "divider", borderRadius: 1 }}>
              <Table size="small" sx={{ minWidth: 820 }} aria-label="Screens each role can open">
                <TableHead>
                  <TableRow>
                    <TableCell>Screen</TableCell>
                    {ADMIN_ROLES.map((role) => (
                      <TableCell key={role.value} align="center" sx={{ fontWeight: 600 }}>
                        {role.label}
                      </TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {ADMIN_MODULE_GROUPS.map((group) => (
                    <React.Fragment key={group.name}>
                      <TableRow>
                        <TableCell
                          colSpan={ADMIN_ROLES.length + 1}
                          sx={{
                            bgcolor: "action.hover",
                            fontWeight: 600,
                            fontSize: "0.7rem",
                            letterSpacing: "0.08em",
                            textTransform: "uppercase",
                            color: "text.secondary",
                          }}
                        >
                          {group.name}
                        </TableCell>
                      </TableRow>
                      {group.modules.map((module) => (
                        <TableRow key={module.key}>
                          <TableCell>{module.label}</TableCell>
                          {ADMIN_ROLES.map((role) => {
                            const has = roleHasModule(role.value, module.key);
                            return (
                              <TableCell key={role.value} align="center">
                                <Box
                                  component="span"
                                  role="img"
                                  aria-label={`${role.label}: ${has ? "can" : "cannot"} open ${module.label}`}
                                  sx={{
                                    display: "inline-flex",
                                    color: has ? "success.main" : "text.disabled",
                                  }}
                                >
                                  <Icon icon={has ? "mdi:check-circle" : "mdi:minus"} style={{ fontSize: 18 }} />
                                </Box>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      ))}
                    </React.Fragment>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
            <Typography variant="caption" color="text.secondary" display="block" sx={{ mt: 1.5 }}>
              Roles are fixed. To change what someone can do, edit the user and choose a different role.
            </Typography>
          </Collapse>
        </CardContent>
      </Card>

      {/* Add / Edit dialog */}
      <Dialog open={formOpen} onClose={closeForm} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: "bold" }}>
          {editing ? "Edit Admin User" : "Add Admin User"}
        </DialogTitle>
        <DialogContent dividers>
          {formError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {formError}
            </Alert>
          )}
          <Grid container spacing={2} sx={{ pt: 0.5 }}>
            <Grid item xs={12} sm={6}>
              <TextField
                id="admin-user-first-name"
                fullWidth
                size="small"
                label="First Name *"
                value={form.firstName}
                onChange={(e) => setField({ firstName: e.target.value })}
                error={Boolean(formErrors.firstName)}
                helperText={formErrors.firstName}
                disabled={saving}
                autoFocus
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                id="admin-user-last-name"
                fullWidth
                size="small"
                label="Last Name"
                value={form.lastName}
                onChange={(e) => setField({ lastName: e.target.value })}
                error={Boolean(formErrors.lastName)}
                helperText={formErrors.lastName}
                disabled={saving}
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                id="admin-user-email"
                fullWidth
                size="small"
                label="Email (used to sign in) *"
                type="email"
                value={form.email}
                onChange={(e) => setField({ email: e.target.value })}
                error={Boolean(formErrors.email)}
                helperText={formErrors.email}
                disabled={saving}
                autoComplete="off"
              />
            </Grid>
            <Grid item xs={12} sm={6}>
              <TextField
                id="admin-user-phone"
                fullWidth
                size="small"
                label="Phone"
                value={form.phone}
                onChange={(e) => setField({ phone: e.target.value })}
                error={Boolean(formErrors.phone)}
                helperText={formErrors.phone}
                disabled={saving}
                placeholder="+91 98765 43210"
              />
            </Grid>
            <Grid item xs={12}>
              <TextField
                id="admin-user-role"
                select
                fullWidth
                size="small"
                label="Role *"
                value={form.role}
                onChange={(e) => setField({ role: e.target.value })}
                error={Boolean(formErrors.role)}
                helperText={formErrors.role}
                disabled={saving || roleLocked}
              >
                {ADMIN_ROLES.map((role) => (
                  <MenuItem key={role.value} value={role.value}>
                    {role.label}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            {selectedRole && (
              <Grid item xs={12}>
                <Paper
                  variant="outlined"
                  sx={{ p: 1.5, bgcolor: "action.hover" }}
                  data-testid="admin-user-role-summary"
                >
                  <Typography variant="body2" sx={{ mb: 1 }}>
                    {selectedRole.description}
                  </Typography>
                  <Box sx={{ display: "flex", gap: 0.5, flexWrap: "wrap" }}>
                    {selectedRoleModules.map((module) => (
                      <Chip key={module.key} label={module.label} size="small" variant="outlined" />
                    ))}
                  </Box>
                </Paper>
              </Grid>
            )}
            <Grid item xs={12}>
              <FormControlLabel
                control={
                  <Switch
                    checked={Boolean(form.isActive)}
                    onChange={(e) => setField({ isActive: e.target.checked })}
                    disabled={saving || statusLocked}
                  />
                }
                label={form.isActive ? "Active — can sign in" : "Inactive — cannot sign in"}
              />
              {lockReason && (
                <Typography variant="caption" color="text.secondary" display="block">
                  {lockReason}
                </Typography>
              )}
            </Grid>
            {!editing && (
              <Grid item xs={12}>
                <Divider sx={{ mb: 2 }} />
                <PasswordFields
                  idPrefix="admin-user"
                  password={form.password}
                  confirmPassword={form.confirmPassword}
                  errors={formErrors}
                  onChange={setField}
                  disabled={saving}
                />
                <Alert severity="info" sx={{ mt: 2 }}>
                  Share the password with this person privately. It is not shown again after you
                  save, and they can change it from the account menu once they have signed in.
                </Alert>
              </Grid>
            )}
          </Grid>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={closeForm} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSave}
            disabled={saving}
            startIcon={saving ? <CircularProgress size={18} color="inherit" /> : null}
          >
            {saving ? "Saving..." : editing ? "Save Changes" : "Add Admin User"}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Reset password dialog */}
      <Dialog open={Boolean(passwordTarget)} onClose={closePassword} maxWidth="sm" fullWidth>
        <DialogTitle sx={{ fontWeight: "bold" }}>Reset Password</DialogTitle>
        <DialogContent dividers>
          {passwordTarget && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Set a new password for <strong>{adminDisplayName(passwordTarget)}</strong> (
              {passwordTarget.email}). They will be signed out everywhere and must sign in with
              the new password.
            </Typography>
          )}
          {passwordError && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {passwordError}
            </Alert>
          )}
          <PasswordFields
            idPrefix="admin-user-reset"
            password={passwordForm.password}
            confirmPassword={passwordForm.confirmPassword}
            errors={passwordErrors}
            onChange={(patch) => {
              setPasswordForm((prev) => ({ ...prev, ...patch }));
              setPasswordErrors({});
            }}
            disabled={savingPassword}
          />
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={closePassword} disabled={savingPassword}>
            Cancel
          </Button>
          <Button
            variant="contained"
            onClick={handleSavePassword}
            disabled={savingPassword}
            startIcon={savingPassword ? <CircularProgress size={18} color="inherit" /> : null}
          >
            {savingPassword ? "Saving..." : "Set New Password"}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
};

export default AdminUsersTab;
