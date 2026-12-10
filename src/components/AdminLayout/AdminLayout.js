import React, { useState, useEffect, useRef, useCallback } from "react";
import { useNavigate, useLocation, Outlet, Navigate } from "react-router-dom";
import {
  Box,
  Drawer,
  AppBar,
  Toolbar,
  List,
  Typography,
  Divider,
  IconButton,
  ListItem,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Avatar,
  Menu,
  MenuItem,
  useMediaQuery,
  Tooltip,
  Badge,
  Popover,
  Chip,
  CircularProgress,
  Dialog,
  DialogTitle,
  DialogContent,
  Button,
} from "@mui/material";
import { ThemeProvider, alpha } from "@mui/material/styles";
import { Icon } from "@iconify/react";
import { useAdmin } from "../../context/AdminContext";
import { useStoreSettings } from "../../context/StoreSettingsContext";
import Logo from "../brand/Logo";
import { ADMIN_MAIN_ID, ADMIN_PALETTE } from "../../theme/adminTheme";
import { useAdminTheme } from "../../context/AdminThemeContext";
import {
  releasePageTitle,
  setPageTitle,
  storeDocumentTitle,
} from "../../utils/documentTitle";
import useAdminBodyClass from "../../hooks/useAdminBodyClass";
import apiService from "../../services/api";
import Swal from "sweetalert2";
import { can, canAccessPath, getRoleLabel, moduleForPath, ADMIN_MODULES } from "../../utils/adminRoles";
import ChangePasswordDialog from "./ChangePasswordDialog";

// The same <Logo> the storefront renders, so the drawer paints from cache. The
// wordmark heads the permanent drawer; the temporary (mobile) drawer takes the
// square mark, which reads at a glance in a panel a thumb is about to dismiss.
// 153 is the 40px the inline style pins, at brand.logoAspect — keep the two in
// step so the reserved box and the painted one are the same box. It clears the
// 260px drawer's 236px of usable width with room to spare.
const LOGO_WIDTH = 153;
const MARK_WIDTH = 36;

const drawerWidth = 260;

const menuItems = [
  {
    title: "Dashboard",
    icon: "mdi:view-dashboard",
    path: "/admin/dashboard",
  },
  {
    title: "Catalogue",
    icon: null,
    isSection: true,
  },
  {
    title: "Products",
    icon: "mdi:package-variant",
    path: "/admin/products",
  },
  {
    title: "Categories",
    icon: "mdi:shape",
    path: "/admin/categories",
  },
  {
    // Prompt 34. The "shop by concern" vocabulary — small, flat and ordered,
    // and pointed at by slug from every product.
    title: "Concerns",
    icon: "mdi:leaf-circle-outline",
    path: "/admin/concerns",
  },
  {
    // Prompt 34. Routines built from the catalogue: /rituals and /rituals/:slug.
    title: "Rituals",
    icon: "mdi:spa-outline",
    path: "/admin/rituals",
  },
  {
    title: "Reviews",
    icon: "mdi:star-outline",
    path: "/admin/reviews",
  },
  {
    title: "Sales",
    icon: null,
    isSection: true,
  },
  {
    title: "Orders",
    icon: "mdi:cart-outline",
    path: "/admin/orders",
  },
  {
    title: "Returns",
    // NB: "mdi:package-variant-return" does not exist in the MDI set, which is
    // why this nav item rendered without an icon.
    icon: "mdi:backup-restore",
    path: "/admin/returns",
  },
  {
    title: "Payments",
    icon: "mdi:credit-card-outline",
    path: "/admin/payments",
  },
  {
    title: "Coupons",
    icon: "mdi:tag-outline",
    path: "/admin/coupons",
  },
  {
    title: "Special Offers",
    icon: "mdi:sale",
    path: "/admin/special-offers",
  },
  {
    title: "Storefront",
    icon: null,
    isSection: true,
  },
  {
    // Renamed in Prompt 32 and rebuilt in Prompt 34 (hero product ordering +
    // section settings). The ROUTE keeps its historical `/admin/hero-section`
    // path: it is the one admin screen with links pointing at it from Settings
    // and from bookmarks, and renaming a path buys nothing an admin can see.
    title: "Home & Hero",
    icon: "mdi:view-carousel-outline",
    path: "/admin/hero-section",
  },
  {
    // Prompt 34. The line above the masthead — it used to be edited from a
    // temporary tab on the hero screen.
    title: "Announcements",
    icon: "mdi:bullhorn-outline",
    path: "/admin/announcements",
  },
  {
    // Prompt 34. The editorial copy behind /about, /why-lamikaa, /contact, the
    // policies and the home page's own sections.
    title: "Content",
    icon: "mdi:text-box-edit-outline",
    path: "/admin/content",
  },
  {
    title: "FAQs",
    icon: "mdi:comment-question-outline",
    path: "/admin/faqs",
  },
  {
    title: "Operations",
    icon: null,
    isSection: true,
  },
  {
    title: "Shipping",
    icon: "mdi:truck-outline",
    path: "/admin/shipping",
  },
  {
    title: "Users",
    icon: "mdi:account-multiple-outline",
    path: "/admin/users",
  },
  {
    title: "Leads",
    icon: "mdi:message-text-outline",
    path: "/admin/leads",
  },
  {
    title: "Settings",
    icon: "mdi:cog-outline",
    path: "/admin/settings",
  },
];

const AdminLayout = () => {
  const isMobile = useMediaQuery("(max-width:899.95px)");
  const navigate = useNavigate();
  const location = useLocation();
  const { admin, isAuthenticated, isLoading: adminLoading, logout } = useAdmin();
  // Names the shell after the store the admin configured — and, by subscribing
  // here at the root of the admin tree, makes a currency change repaint every
  // figure on the page under it (the admin screens format with the plain
  // formatCurrency() helper, which cannot ask React for a re-render itself).
  const { store, storeName } = useStoreSettings();
  // Dedicated admin theme — the LAMIKAA palette in the admin's own flat design
  // language, in whichever of its two modes this administrator last chose.
  // `AdminShell` holds the provider above both the sign-in screen and this one,
  // so the mode survives the login → dashboard swap; the ThemeProvider below is
  // kept so the shell still paints if it is ever mounted on its own.
  const { mode, theme: adminTheme, toggleMode } = useAdminTheme();
  useAdminBodyClass(mode);

  // The tab names the screen you are on, so a second admin window is
  // identifiable from the taskbar: "Orders \u00b7 Admin \u00b7 LAMIKAA NATURALS".
  // Written through the same claim/release protocol the storefront uses
  // (utils/documentTitle.js), so the store default cannot overwrite it when the
  // settings request lands, and it is handed back on the way out.
  const screenTitle =
    menuItems.find((item) => item.path === location.pathname)?.title || "Admin";
  useEffect(() => {
    setPageTitle(`${screenTitle} \u00b7 Admin \u00b7 ${storeName}`);
  }, [screenTitle, storeName]);
  // The release runs once, on the way out of the admin — hence the ref: the
  // store title is whatever it is at that moment, and a settings save must not
  // hand the tab back while an admin is still standing on the screen.
  const storeTitleRef = useRef(storeDocumentTitle(store));
  storeTitleRef.current = storeDocumentTitle(store);
  useEffect(() => () => releasePageTitle(storeTitleRef.current), []);

  const [mobileOpen, setMobileOpen] = useState(false);
  const [anchorEl, setAnchorEl] = useState(null);
  const [notificationAnchor, setNotificationAnchor] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationLoading, setNotificationLoading] = useState(false);
  const [clearedNotifications, setClearedNotifications] = useState([]);
  const [notificationsModalOpen, setNotificationsModalOpen] = useState(false);
  const [passwordDialogOpen, setPasswordDialogOpen] = useState(false);

  // ROLES (Settings > Admin Users). The sidebar lists only the screens this
  // admin's role includes, the bell only asks for what the role may read, and a
  // screen opened by URL that the role does not include shows a notice instead
  // of the screen. The API enforces the same table — this is so nobody is shown
  // a door that will not open.
  const canSeeOrders = can(admin, "orders");
  const canSeeLeads = can(admin, "leads");
  const visibleMenuItems = menuItems.filter((item, index) => {
    if (!item.isSection) return canAccessPath(admin, item.path);
    // A group label stays only while something under it is still listed.
    for (let i = index + 1; i < menuItems.length && !menuItems[i].isSection; i += 1) {
      if (canAccessPath(admin, menuItems[i].path)) return true;
    }
    return false;
  });
  const screenAllowed = canAccessPath(admin, location.pathname);
  const blockedModule = ADMIN_MODULES.find((m) => m.key === moduleForPath(location.pathname));

  // Get visible notifications (excluding cleared ones)
  const visibleNotifications = notifications.filter(
    (n) => !clearedNotifications.includes(n.id)
  );
  const panelNotifications = visibleNotifications.slice(0, 5);

  // Track mount state so async notification fetches never setState after the
  // layout unmounts (e.g. logout → redirect mid-poll). Avoids React warnings.
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  // Close the temporary drawer when growing to a desktop width, so a drawer
  // left open on mobile can't leave a stuck backdrop / scroll-lock after resize.
  useEffect(() => {
    if (!isMobile && mobileOpen) setMobileOpen(false);
  }, [isMobile, mobileOpen]);

  // …and close it whenever the route changes, whatever moved us — a nav item,
  // a quick action, the browser's Back button.
  //
  // THIS IS THE ONE THAT MATTERS ON A PHONE. Closing the drawer in the same
  // commit as navigate() interrupts the Modal's exit transition: the paper
  // slides away, but `onExited` never fires, so MUI never puts the modal back
  // to `visibility: hidden` and its backdrop stays at full opacity over the
  // screen. The panel then LOOKS fine and swallows every tap — the admin was
  // unusable on mobile after one nav tap. Running the close from an effect, in
  // the commit AFTER the route has swapped, lets the transition finish and the
  // backdrop lift. (The handlers below no longer close it themselves.)
  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  const loadNotifications = useCallback(async () => {
    try {
      if (isMountedRef.current) setNotificationLoading(true);
      const notificationItems = [];

      // Fetch new/pending orders
      try {
        const orders = canSeeOrders ? await apiService.admin.getOrders() : [];
        // Orders awaiting fulfillment (legacy `status` kept as a fallback).
        const newOrders = orders.filter(
          (order) =>
            order.fulfillmentStatus === "unfulfilled" ||
            order.status === "pending" ||
            order.status === "processing"
        );
        newOrders.forEach((order) => {
          notificationItems.push({
            id: `order-${order.id}`,
            type: "order",
            title: "New Order",
            message: `Order #${order.orderNumber?.slice(-8) || order.id} - ${order.shippingAddress?.firstName || order.contactInfo?.firstName || "Customer"}`,
            time: order.createdAt,
            status: order.fulfillmentStatus || order.status,
            link: "/admin/orders",
          });
        });
      } catch (err) {
        console.error("Error fetching orders for notifications:", err);
      }

      // Fetch new leads
      try {
        const leads = canSeeLeads ? await apiService.admin.getLeads() : [];
        const newLeads = leads.filter((lead) => lead.status === "new");
        newLeads.forEach((lead) => {
          notificationItems.push({
            id: `lead-${lead.id}`,
            type: "lead",
            title: lead.type === "contact" ? "New Contact Request" : "New Newsletter Signup",
            message: lead.name || lead.email,
            time: lead.createdAt,
            status: lead.status,
            link: "/admin/leads",
          });
        });
      } catch (err) {
        console.error("Error fetching leads for notifications:", err);
      }

      // Sort by time (most recent first)
      notificationItems.sort((a, b) => new Date(b.time) - new Date(a.time));
      if (isMountedRef.current) setNotifications(notificationItems);
    } catch (error) {
      console.error("Error loading notifications:", error);
    } finally {
      if (isMountedRef.current) setNotificationLoading(false);
    }
  }, [canSeeOrders, canSeeLeads]);

  // Fetch notifications (new orders + leads), then poll every 30s while authed.
  useEffect(() => {
    if (!isAuthenticated) return;
    loadNotifications();
    const interval = setInterval(loadNotifications, 30000);
    return () => clearInterval(interval);
  }, [isAuthenticated, loadNotifications]);

  const handleNotificationClick = (event) => {
    setNotificationAnchor(event.currentTarget);
  };

  const handleNotificationClose = () => {
    setNotificationAnchor(null);
  };

  const handleNotificationItemClick = (link) => {
    navigate(link);
    handleNotificationClose();
    setNotificationsModalOpen(false);
  };

  const handleClearAllNotifications = () => {
    const allIds = notifications.map((n) => n.id);
    setClearedNotifications(allIds);
  };

  const handleOpenNotificationsModal = () => {
    handleNotificationClose();
    setNotificationsModalOpen(true);
  };

  const handleCloseNotificationsModal = () => {
    setNotificationsModalOpen(false);
  };

  const formatTimeAgo = (dateString) => {
    if (!dateString) return "";
    const date = new Date(dateString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / 60000);
    const diffHours = Math.floor(diffMs / 3600000);
    const diffDays = Math.floor(diffMs / 86400000);

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    return `${diffDays}d ago`;
  };

  // Wait for sessionStorage restore before guarding the route
  if (adminLoading) {
    return (
      <ThemeProvider theme={adminTheme}>
        <Box sx={{ display: "flex", justifyContent: "center", alignItems: "center", minHeight: "100vh", bgcolor: "background.default" }}>
          <CircularProgress />
        </Box>
      </ThemeProvider>
    );
  }

  // Redirect to login if not authenticated
  if (!isAuthenticated) {
    return <Navigate to="/admin" replace />;
  }

  const handleDrawerToggle = () => {
    setMobileOpen(!mobileOpen);
  };

  const handleMenuClick = (event) => {
    setAnchorEl(event.currentTarget);
  };

  const handleMenuClose = () => {
    setAnchorEl(null);
  };

  const handleLogout = async () => {
    handleMenuClose();
    // Confirm first so logging out isn't a one-click accident.
    const result = await Swal.fire({
      title: "Log out?",
      text: "You'll need to sign in again to access the admin panel.",
      icon: "question",
      showCancelButton: true,
      confirmButtonColor: ADMIN_PALETTE.error.main,
      confirmButtonText: "Log Out",
      cancelButtonText: "Stay Signed In",
    });
    if (!result.isConfirmed) return;
    logout();
    navigate("/admin");
  };

  // `compact` heads the drawer with the square mark instead of the wordmark —
  // the temporary (mobile) panel, where the lockup has least room to breathe.
  const renderDrawer = ({ compact = false } = {}) => (
    <Box sx={{ height: "100%", display: "flex", flexDirection: "column" }}>
      {/* Logo Section */}
      <Box
        sx={{
          p: 2,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
        }}
      >
        <Box
          sx={{
            px: 1.5,
            py: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: "100%",
          }}
        >
          {compact ? (
            <Logo
              variant="mark"
              width={MARK_WIDTH}
              alt={`${storeName} Admin`}
              style={{ height: MARK_WIDTH, width: MARK_WIDTH, display: "block" }}
            />
          ) : (
            /* Width drives the size and the height follows, so a drawer that
               ever gets narrower than the lockup shrinks it in proportion
               rather than squashing it against a pinned height. */
            <Logo
              width={LOGO_WIDTH}
              alt={`${storeName} Admin`}
              style={{
                width: LOGO_WIDTH,
                maxWidth: "100%",
                height: "auto",
                display: "block",
              }}
            />
          )}
        </Box>
      </Box>

      <Divider />

      {/* Navigation Menu */}
      <List sx={{ flex: 1, px: 1, py: 1, overflowY: "auto" }}>
        {visibleMenuItems.map((item, index) => {
          if (item.isSection) {
            return (
              /* A DIRECT CHILD OF THE <ul> HAS TO BE AN <li> (Prompt 38).
                 MUI renders `variant="caption"` as a <span>, and these group
                 labels sit straight inside <List> — so the admin's whole
                 navigation was a <ul> with spans in it (axe `list`, serious,
                 on every admin screen at >=1280px, where the docked drawer is
                 shown). `component` changes the element and nothing else: the
                 sx block below still carries every pixel of the styling. */
              <Typography
                key={`section-${index}`}
                variant="caption"
                component="li"
                sx={{
                  display: "block",
                  px: 1.5,
                  pt: index === 0 ? 1 : 2,
                  pb: 0.5,
                  color: "text.disabled",
                  fontWeight: 600,
                  fontSize: "0.7rem",
                  letterSpacing: "0.08em",
                  textTransform: "uppercase",
                }}
              >
                {item.title}
              </Typography>
            );
          }
          const isActive = location.pathname === item.path;
          return (
            <ListItem key={item.path} disablePadding sx={{ mb: 0.25 }}>
              <ListItemButton
                selected={isActive}
                aria-current={isActive ? "page" : undefined}
                onClick={() => navigate(item.path)}
                sx={{
                  mx: 0.5,
                  py: 0.75,
                  position: "relative",
                  overflow: "hidden",
                  bgcolor: isActive ? "action.selected" : "transparent",
                  color: isActive ? "primary.main" : "text.primary",
                  "&:hover": { bgcolor: isActive ? "action.selected" : "action.hover" },
                  // The active item wears the gold gradient as a 3px rule down
                  // its leading edge — the admin's one gradient, and the only
                  // thing on this screen that is not a flat fill or a hairline.
                  "&::before": isActive
                    ? {
                        content: '""',
                        position: "absolute",
                        insetBlock: 0,
                        insetInlineStart: 0,
                        width: 3,
                        backgroundImage: adminTheme.palette.gradient.gold,
                      }
                    : undefined,
                }}
              >
                <ListItemIcon
                  sx={{ minWidth: 38, color: isActive ? "primary.main" : "text.secondary" }}
                >
                  <Icon icon={item.icon} style={{ fontSize: 20 }} />
                </ListItemIcon>
                <ListItemText
                  primary={item.title}
                  primaryTypographyProps={{
                    fontWeight: isActive ? 600 : 400,
                    fontSize: "0.875rem",
                  }}
                />
              </ListItemButton>
            </ListItem>
          );
        })}
      </List>

      <Divider />

      {/* Back to Store Button */}
      <Box sx={{ p: 2 }}>
        <ListItemButton
          onClick={() => navigate("/")}
          sx={{
            border: "1px solid",
            borderColor: "divider",
            "&:hover": { bgcolor: "action.hover" },
          }}
        >
          <ListItemIcon sx={{ minWidth: 40 }}>
            <Icon icon="mdi:store" style={{ fontSize: 22 }} />
          </ListItemIcon>
          <ListItemText
            primary="Back to Store"
            primaryTypographyProps={{ fontSize: "0.9rem" }}
          />
        </ListItemButton>
      </Box>
    </Box>
  );

  return (
    <ThemeProvider theme={adminTheme}>
    <Box sx={{ display: "flex", minHeight: "100vh" }}>
      {/* App Bar */}
      <AppBar
        position="fixed"
        elevation={0}
        sx={{
          width: { md: `calc(100% - ${drawerWidth}px)` },
          ml: { md: `${drawerWidth}px` },
          // Ground and blur come from the theme's MuiAppBar override, so the
          // "glass-like paper" is defined once for the whole admin.
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        <Toolbar>
          <IconButton
            color="inherit"
            aria-label="open drawer"
            edge="start"
            onClick={handleDrawerToggle}
            sx={{ mr: 2, display: { md: "none" }, color: "text.primary" }}
          >
            <Icon icon="mdi:menu" />
          </IconButton>

          <Box sx={{ flexGrow: 1 }} />

          {/* THE LIGHT/DARK SWITCH. A preference of the person at the keyboard,
              not of the shop — so it is stored in this browser and never sent
              to the API, where it would follow one administrator's eyes to
              every machine in the building. `aria-pressed` rather than a second
              label: it is one control with two states, and a screen reader
              should hear which one it is in. */}
          <Tooltip title={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
            <IconButton
              aria-label={
                mode === "dark" ? "Switch to light mode" : "Switch to dark mode"
              }
              aria-pressed={mode === "light"}
              sx={{ color: "text.primary" }}
              onClick={toggleMode}
            >
              <Icon
                icon={mode === "dark" ? "mdi:weather-sunny" : "mdi:weather-night"}
              />
            </IconButton>
          </Tooltip>

          {/* Notifications */}
          <Tooltip title="Notifications">
            <IconButton
              aria-label="Notifications"
              sx={{ color: "text.primary", ml: 1 }}
              onClick={handleNotificationClick}
            >
              <Badge badgeContent={visibleNotifications.length} color="error">
                <Icon icon="mdi:bell-outline" />
              </Badge>
            </IconButton>
          </Tooltip>

          {/* Notification Popover */}
          <Popover
            open={Boolean(notificationAnchor)}
            anchorEl={notificationAnchor}
            onClose={handleNotificationClose}
            anchorOrigin={{
              vertical: "bottom",
              horizontal: "right",
            }}
            transformOrigin={{
              vertical: "top",
              horizontal: "right",
            }}
            PaperProps={{
              sx: {
                mt: 1,
                width: 360,
                maxHeight: 480,
                overflow: "hidden",
              },
            }}
          >
            {/* Header */}
            <Box
              sx={{
                p: 2,
                borderBottom: "1px solid",
                borderColor: "divider",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                <Typography variant="subtitle1" fontWeight="bold">
                  Notifications
                </Typography>
                <Chip
                  label={visibleNotifications.length}
                  size="small"
                  color="primary"
                  sx={{ height: 22, fontSize: "0.75rem" }}
                />
              </Box>
              {visibleNotifications.length > 0 && (
                <Button
                  size="small"
                  onClick={handleClearAllNotifications}
                  sx={{
                    fontSize: "0.75rem",
                    textTransform: "none",
                    color: "error.main",
                    minWidth: "auto",
                    p: 0.5,
                  }}
                  startIcon={<Icon icon="mdi:notification-clear-all" style={{ fontSize: 16 }} />}
                >
                  Clear All
                </Button>
              )}
            </Box>

            {/* Notification List */}
            <Box sx={{ maxHeight: 320, overflow: "auto" }}>
              {notificationLoading ? (
                <Box sx={{ display: "flex", justifyContent: "center", p: 4 }}>
                  <CircularProgress size={24} />
                </Box>
              ) : visibleNotifications.length === 0 ? (
                <Box sx={{ textAlign: "center", py: 4 }}>
                  <Box
                    component={Icon}
                    icon="mdi:bell-check-outline"
                    sx={{ fontSize: 48, color: "text.disabled" }}
                  />
                  <Typography color="text.secondary" sx={{ mt: 1 }}>
                    No new notifications
                  </Typography>
                </Box>
              ) : (
                panelNotifications.map((notification) => (
                  <Box
                    key={notification.id}
                    onClick={() => handleNotificationItemClick(notification.link)}
                    sx={{
                      p: 2,
                      borderBottom: "1px solid",
                      borderColor: "divider",
                      cursor: "pointer",
                      "&:hover": { bgcolor: "action.hover" },
                    }}
                  >
                    <Box sx={{ display: "flex", gap: 1.5 }}>
                      <Avatar
                        variant="rounded"
                        sx={(theme) => ({
                          width: 40,
                          height: 40,
                          bgcolor: alpha(
                            theme.palette[notification.type === "order" ? "success" : "info"].main,
                            0.15
                          ),
                          color: notification.type === "order" ? "success.main" : "info.main",
                        })}
                      >
                        <Icon
                          icon={
                            notification.type === "order"
                              ? "mdi:cart-outline"
                              : "mdi:account-plus"
                          }
                          style={{ fontSize: 20 }}
                        />
                      </Avatar>
                      <Box sx={{ flex: 1, minWidth: 0 }}>
                        <Box
                          sx={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            mb: 0.25,
                          }}
                        >
                          <Typography variant="body2" fontWeight={600}>
                            {notification.title}
                          </Typography>
                          <Chip
                            label={notification.status}
                            size="small"
                            color={
                              notification.status === "pending"
                                ? "warning"
                                : notification.status === "new"
                                ? "info"
                                : "primary"
                            }
                            sx={{
                              height: 20,
                              fontSize: "0.65rem",
                              textTransform: "capitalize",
                            }}
                          />
                        </Box>
                        <Typography
                          variant="caption"
                          color="text.secondary"
                          sx={{
                            display: "block",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {notification.message}
                        </Typography>
                        <Typography
                          variant="caption"
                          color="text.disabled"
                          sx={{ fontSize: "0.7rem" }}
                        >
                          {formatTimeAgo(notification.time)}
                        </Typography>
                      </Box>
                    </Box>
                  </Box>
                ))
              )}
            </Box>

            {/* Footer */}
            {visibleNotifications.length > 0 && (
              <Box
                sx={{
                  p: 1.5,
                  borderTop: "1px solid",
                  borderColor: "divider",
                }}
              >
                {visibleNotifications.length > 5 && (
                  <Button
                    fullWidth
                    variant="outlined"
                    size="small"
                    onClick={handleOpenNotificationsModal}
                    sx={{ mb: 1 }}
                    startIcon={<Icon icon="mdi:bell-ring-outline" style={{ fontSize: 16 }} />}
                  >
                    Show All Notifications ({visibleNotifications.length})
                  </Button>
                )}
                <Box sx={{ textAlign: "center" }}>
                  <Typography
                    variant="caption"
                    color="primary"
                    sx={{
                      cursor: "pointer",
                      fontWeight: 500,
                      "&:hover": { textDecoration: "underline" },
                    }}
                    onClick={() => {
                      navigate("/admin/orders");
                      handleNotificationClose();
                    }}
                  >
                    View All Orders
                  </Typography>
                  <Typography variant="caption" color="text.disabled" sx={{ mx: 1 }}>
                    |
                  </Typography>
                  <Typography
                    variant="caption"
                    color="primary"
                    sx={{
                      cursor: "pointer",
                      fontWeight: 500,
                      "&:hover": { textDecoration: "underline" },
                    }}
                    onClick={() => {
                      navigate("/admin/leads");
                      handleNotificationClose();
                    }}
                  >
                    View All Leads
                  </Typography>
                </Box>
              </Box>
            )}
          </Popover>

          {/* Full Notifications Modal */}
          <Dialog
            open={notificationsModalOpen}
            onClose={handleCloseNotificationsModal}
            maxWidth="md"
            fullWidth
            PaperProps={{
              sx: { maxHeight: "85vh" },
            }}
          >
            <DialogTitle
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                borderBottom: "1px solid",
                borderColor: "divider",
                pb: 2,
              }}
            >
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                <Icon icon="mdi:bell-outline" style={{ fontSize: 24 }} />
                <Typography variant="h6" fontWeight="bold">
                  All Notifications
                </Typography>
                <Chip
                  label={visibleNotifications.length}
                  size="small"
                  color="primary"
                  sx={{ height: 24, fontSize: "0.8rem" }}
                />
              </Box>
              <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                {visibleNotifications.length > 0 && (
                  <Button
                    size="small"
                    onClick={handleClearAllNotifications}
                    sx={{
                      textTransform: "none",
                      color: "error.main",
                    }}
                    startIcon={<Icon icon="mdi:notification-clear-all" style={{ fontSize: 18 }} />}
                  >
                    Clear All
                  </Button>
                )}
                <IconButton onClick={handleCloseNotificationsModal} size="small">
                  <Icon icon="mdi:close" />
                </IconButton>
              </Box>
            </DialogTitle>
            <DialogContent sx={{ p: 0 }}>
              {visibleNotifications.length === 0 ? (
                <Box sx={{ textAlign: "center", py: 8 }}>
                  <Box
                    component={Icon}
                    icon="mdi:bell-check-outline"
                    sx={{ fontSize: 64, color: "text.disabled" }}
                  />
                  <Typography color="text.secondary" sx={{ mt: 2 }} variant="h6">
                    No notifications
                  </Typography>
                  <Typography color="text.disabled" sx={{ mt: 0.5 }}>
                    You're all caught up!
                  </Typography>
                </Box>
              ) : (
                <Box sx={{ maxHeight: "calc(85vh - 140px)", overflow: "auto" }}>
                  {visibleNotifications.map((notification, index) => (
                    <Box
                      key={notification.id}
                      onClick={() => handleNotificationItemClick(notification.link)}
                      sx={{
                        p: 2.5,
                        borderBottom: index < visibleNotifications.length - 1 ? "1px solid" : "none",
                        borderColor: "divider",
                        cursor: "pointer",
                        "&:hover": { bgcolor: "action.hover" },
                      }}
                    >
                      <Box sx={{ display: "flex", gap: 2 }}>
                        <Avatar
                          variant="rounded"
                          sx={(theme) => ({
                            width: 48,
                            height: 48,
                            bgcolor: alpha(
                              theme.palette[notification.type === "order" ? "success" : "info"].main,
                              0.15
                            ),
                            color: notification.type === "order" ? "success.main" : "info.main",
                          })}
                        >
                          <Icon
                            icon={
                              notification.type === "order"
                                ? "mdi:cart-outline"
                                : "mdi:account-plus"
                            }
                            style={{ fontSize: 24 }}
                          />
                        </Avatar>
                        <Box sx={{ flex: 1, minWidth: 0 }}>
                          <Box
                            sx={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              mb: 0.5,
                            }}
                          >
                            <Typography variant="body1" fontWeight={600}>
                              {notification.title}
                            </Typography>
                            <Box sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                              <Chip
                                label={notification.status}
                                size="small"
                                color={
                                  notification.status === "pending"
                                    ? "warning"
                                    : notification.status === "new"
                                    ? "info"
                                    : "primary"
                                }
                                sx={{
                                  height: 22,
                                  fontSize: "0.7rem",
                                  textTransform: "capitalize",
                                }}
                              />
                              <Typography
                                variant="caption"
                                color="text.disabled"
                              >
                                {formatTimeAgo(notification.time)}
                              </Typography>
                            </Box>
                          </Box>
                          <Typography variant="body2" color="text.secondary">
                            {notification.message}
                          </Typography>
                        </Box>
                      </Box>
                    </Box>
                  ))}
                </Box>
              )}
            </DialogContent>
          </Dialog>

          {/* User Menu */}
          <IconButton onClick={handleMenuClick} aria-label="Account menu" sx={{ ml: 2 }}>
            <Avatar
              sx={{
                width: 36,
                height: 36,
                bgcolor: "primary.main",
                fontSize: "0.9rem",
                fontWeight: 600,
              }}
            >
              {admin?.firstName?.[0] || "A"}
            </Avatar>
          </IconButton>

          <Menu
            anchorEl={anchorEl}
            open={Boolean(anchorEl)}
            onClose={handleMenuClose}
            transformOrigin={{ horizontal: "right", vertical: "top" }}
            anchorOrigin={{ horizontal: "right", vertical: "bottom" }}
            PaperProps={{
              sx: { mt: 1, minWidth: 180 },
            }}
          >
            <Box sx={{ px: 2, py: 1.5 }}>
              <Typography variant="subtitle2" fontWeight="bold">
                {admin?.firstName} {admin?.lastName}
              </Typography>
              <Typography variant="caption" color="text.secondary" display="block">
                {admin?.email}
              </Typography>
              <Chip
                label={getRoleLabel(admin?.role)}
                size="small"
                variant="outlined"
                sx={{ mt: 1, height: 22, fontSize: "0.7rem", fontWeight: 600 }}
              />
            </Box>
            <Divider />
            <MenuItem
              onClick={() => {
                handleMenuClose();
                setPasswordDialogOpen(true);
              }}
            >
              <ListItemIcon>
                <Icon icon="mdi:lock-reset" style={{ fontSize: 20 }} />
              </ListItemIcon>
              Change Password
            </MenuItem>
            <MenuItem onClick={handleLogout}>
              <ListItemIcon>
                <Icon icon="mdi:logout" style={{ fontSize: 20 }} />
              </ListItemIcon>
              Logout
            </MenuItem>
          </Menu>
          <ChangePasswordDialog
            open={passwordDialogOpen}
            onClose={() => setPasswordDialogOpen(false)}
          />
        </Toolbar>
      </AppBar>

      {/* Sidebar Drawer */}
      <Box
        component="nav"
        sx={{ width: { md: drawerWidth }, flexShrink: { md: 0 } }}
      >
        {/* Mobile Drawer */}
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={handleDrawerToggle}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: "block", md: "none" },
            "& .MuiDrawer-paper": {
              boxSizing: "border-box",
              width: drawerWidth,
              bgcolor: "background.default",
              borderRight: "1px solid",
              borderColor: "divider",
            },
          }}
        >
          {renderDrawer({ compact: true })}
        </Drawer>

        {/* Desktop Drawer */}
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: "none", md: "block" },
            "& .MuiDrawer-paper": {
              boxSizing: "border-box",
              width: drawerWidth,
              bgcolor: "background.default",
              borderRight: "1px solid",
              borderColor: "divider",
            },
          }}
          open
        >
          {renderDrawer()}
        </Drawer>
      </Box>

      {/* Main Content */}
      <Box
        component="main"
        /* The tooltips' portal home (Prompt 38 — see `MuiTooltip` in
           theme/adminTheme.js). MUI renders a popper into document.body, which
           put an open tooltip outside every landmark on the page (axe
           `region`); the theme points it here instead, which is both inside
           `main` and free of the `overflow` that would clip an inline popper. */
        id={ADMIN_MAIN_ID}
        sx={{
          flexGrow: 1,
          // Without minWidth:0 a flex item defaults to min-width:auto, so wide
          // content (dashboard cards, tables) blows the item past the viewport
          // and creates page-wide horizontal scroll. Pin it to the available
          // track and let inner content wrap/scroll within instead.
          minWidth: 0,
          width: { xs: "100%", md: `calc(100% - ${drawerWidth}px)` },
          maxWidth: "100%",
          overflowX: "hidden",
          minHeight: "100vh",
          // THE GROUND AND ITS INK, TOGETHER. <body> is painted in the
          // storefront's espresso — by the base layer (src/index.css) and by
          // the app-wide CssBaseline, which runs under the STOREFRONT theme —
          // so any text here that names no colour of its own and is not inside
          // a Paper (which sets one) inherited #1B1714. On the dark ground that
          // is 1.1:1: every screen's page title was all but invisible. Light
          // mode hid the bug only because its ink is the same espresso.
          bgcolor: "background.default",
          color: "text.primary",
        }}
      >
        <Toolbar />
        <Box sx={{ p: { xs: 2, md: 3 } }}>
          {screenAllowed ? (
            <Outlet />
          ) : (
            /* Reached by URL or an old bookmark: the role does not include this
               screen, so its requests would all be refused. Say so plainly. */
            <Box
              role="alert"
              sx={{
                maxWidth: 520,
                mx: "auto",
                mt: { xs: 4, md: 8 },
                p: 4,
                textAlign: "center",
                border: "1px solid",
                borderColor: "divider",
                borderRadius: 1,
                bgcolor: "background.paper",
              }}
            >
              <Box sx={{ color: "text.disabled", mb: 1 }}>
                <Icon icon="mdi:shield-lock-outline" style={{ fontSize: 48 }} />
              </Box>
              <Typography variant="h6" component="h1" fontWeight="bold" gutterBottom>
                You don't have access to {blockedModule?.label || "this screen"}
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mb: 3 }}>
                Your role ({getRoleLabel(admin?.role)}) does not include this part of the admin
                panel. Ask a Super Admin if you need it.
              </Typography>
              <Button variant="contained" onClick={() => navigate("/admin/dashboard")}>
                Go to Dashboard
              </Button>
            </Box>
          )}
        </Box>
      </Box>
    </Box>
    </ThemeProvider>
  );
};

export default AdminLayout;
