// The browser event the API client fires when the server refuses the admin's
// token (HTTP 401): the token expired, the account was deactivated, or a Super
// Admin changed this user's role or password. AdminContext listens for it and
// drops the session, which sends the admin back to the sign-in screen.
//
// It lives in its own tiny module because AdminContext is part of the
// storefront's main bundle — it must not pull the admin's role tables in with it.
export const ADMIN_SESSION_EXPIRED_EVENT = "lamikaa:admin-session-expired";

export default ADMIN_SESSION_EXPIRED_EVENT;
