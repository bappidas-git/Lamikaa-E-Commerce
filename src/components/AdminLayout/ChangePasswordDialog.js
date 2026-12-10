import React, { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  TextField,
  Typography,
} from "@mui/material";
import { Icon } from "@iconify/react";
import Swal from "sweetalert2";
import apiService from "../../services/api";
import { getErrorMessage } from "../../utils/errorMessage";
import { validatePasswordPair } from "../../utils/adminUsers";

// =============================================================================
// Account menu > Change password
// =============================================================================
// Every admin user — whatever their role — can change their OWN password here.
// It is the other half of Settings > Admin Users: a Super Admin hands over a
// first password, and the person it was made for replaces it with one only they
// know. Wrong current password is a 422 from the API (never a 401, which would
// sign the admin out), and its message is printed under the field.
// =============================================================================

const EMPTY = { currentPassword: "", password: "", confirmPassword: "" };

const ChangePasswordDialog = ({ open, onClose }) => {
  const [form, setForm] = useState(EMPTY);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [visible, setVisible] = useState(false);

  // Never keep a typed password around between two openings of the dialog.
  useEffect(() => {
    if (open) {
      setForm(EMPTY);
      setErrors({});
      setError("");
      setVisible(false);
    }
  }, [open]);

  const setField = (patch) => {
    setForm((prev) => ({ ...prev, ...patch }));
    setErrors({});
  };

  const handleClose = () => {
    if (!saving) onClose();
  };

  const handleSubmit = async (event) => {
    if (event) event.preventDefault();
    const next = validatePasswordPair(form.password, form.confirmPassword);
    if (!form.currentPassword) next.currentPassword = "Enter your current password";
    else if (!next.password && form.password === form.currentPassword) {
      next.password = "Choose a password different from the current one";
    }
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    try {
      setSaving(true);
      setError("");
      await apiService.admin.changeOwnPassword({
        currentPassword: form.currentPassword,
        newPassword: form.password,
        confirmPassword: form.confirmPassword,
      });
      onClose();
      Swal.fire({
        icon: "success",
        title: "Password changed",
        toast: true,
        position: "bottom-end",
        showConfirmButton: false,
        timer: 2500,
        timerProgressBar: true,
      });
    } catch (err) {
      const serverErrors = err?.response?.data?.errors;
      if (err?.code === "WRONG_PASSWORD" || serverErrors?.current_password || serverErrors?.currentPassword) {
        const message = serverErrors?.current_password || serverErrors?.currentPassword;
        setErrors({
          currentPassword: Array.isArray(message) ? message[0] : message || getErrorMessage(err),
        });
      } else {
        setError(getErrorMessage(err));
      }
    } finally {
      setSaving(false);
    }
  };

  const type = visible ? "text" : "password";
  const toggle = (
    <InputAdornment position="end">
      <IconButton
        size="small"
        edge="end"
        aria-label={visible ? "Hide passwords" : "Show passwords"}
        onClick={() => setVisible((v) => !v)}
      >
        <Icon icon={visible ? "mdi:eye-off-outline" : "mdi:eye-outline"} />
      </IconButton>
    </InputAdornment>
  );

  return (
    <Dialog open={open} onClose={handleClose} maxWidth="xs" fullWidth>
      <form onSubmit={handleSubmit} noValidate>
        <DialogTitle sx={{ fontWeight: "bold" }}>Change Password</DialogTitle>
        <DialogContent dividers>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            You stay signed in on this device. Other devices signed in to your account are signed
            out.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mb: 2 }}>
              {error}
            </Alert>
          )}
          <Box sx={{ display: "flex", flexDirection: "column", gap: 2 }}>
            <TextField
              id="admin-change-current-password"
              label="Current Password"
              type={type}
              size="small"
              fullWidth
              autoFocus
              autoComplete="current-password"
              value={form.currentPassword}
              onChange={(e) => setField({ currentPassword: e.target.value })}
              error={Boolean(errors.currentPassword)}
              helperText={errors.currentPassword}
              disabled={saving}
              InputProps={{ endAdornment: toggle }}
            />
            <TextField
              id="admin-change-new-password"
              label="New Password"
              type={type}
              size="small"
              fullWidth
              autoComplete="new-password"
              value={form.password}
              onChange={(e) => setField({ password: e.target.value })}
              error={Boolean(errors.password)}
              helperText={errors.password || "At least 8 characters, with a letter and a number"}
              disabled={saving}
            />
            <TextField
              id="admin-change-confirm-password"
              label="Confirm New Password"
              type={type}
              size="small"
              fullWidth
              autoComplete="new-password"
              value={form.confirmPassword}
              onChange={(e) => setField({ confirmPassword: e.target.value })}
              error={Boolean(errors.confirmPassword)}
              helperText={errors.confirmPassword}
              disabled={saving}
            />
          </Box>
        </DialogContent>
        <DialogActions sx={{ p: 2 }}>
          <Button onClick={handleClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant="contained"
            disabled={saving}
            startIcon={saving ? <CircularProgress size={18} color="inherit" /> : null}
          >
            {saving ? "Saving..." : "Change Password"}
          </Button>
        </DialogActions>
      </form>
    </Dialog>
  );
};

export default ChangePasswordDialog;
