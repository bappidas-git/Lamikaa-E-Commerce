import BASE_URL, { IS_MOCK_API } from "../services/baseURL";

// =============================================================================
// errorMessage — the sentence to show a person when a request fails
// =============================================================================
//
// WHY THIS IS ITS OWN MODULE. An HTTP failure reaches a `catch` as an axios
// error whose own `.message` is "Request failed with status code 422" — true,
// and useless to the person looking at it. The sentence worth printing is the
// one the SERVER sent (`response.data.message`), and digging it out is the same
// three lines everywhere. They used to live in services/api.js and only the
// login, registration and profile screens called them; every other screen
// printed `error.message` and so showed the axios line the moment the app
// talked to the live API (mock mode hid it, because the mock branches throw
// plain `Error("Coupon has expired")` objects whose `.message` IS the sentence).
//
// It lives here, away from the API client, so any screen can import it without
// importing — or, in a unit test, mocking — the whole of services/api.js.
// services/api.js re-exports `getErrorMessage`, so existing imports still work.
// =============================================================================

/** The first validation message of a Laravel-style `errors` bag, or null. */
const firstFieldError = (errors) => {
  if (!errors || typeof errors !== "object") return null;
  const first = Object.values(errors)[0];
  const message = Array.isArray(first) ? first[0] : first;
  return typeof message === "string" && message ? message : null;
};

/**
 * A human-readable message for ANY failed request — never empty.
 *
 * Order of preference: the server's own `message`, the first field error, a
 * plain-language line for a request that never reached a server, then whatever
 * the error object says about itself.
 */
export const getErrorMessage = (error) => {
  if (error?.response?.data) {
    const { data } = error.response;
    if (data.message) return data.message;
    if (data.errors) {
      const first = Object.values(data.errors)[0];
      return Array.isArray(first) ? first[0] : first;
    }
  }
  // No response at all — the request never reached a server, so this is a
  // transport failure, not a rejected request. Say that plainly: a generic
  // "an error occurred" on a login form reads as "wrong password" and sends
  // people off checking credentials that were fine all along. In mock mode
  // it's almost always json-server being down, so name the fix.
  if (!error?.response) {
    if (error?.code === "ECONNABORTED") {
      return "The server took too long to respond. Please try again.";
    }
    if (error?.code === "ERR_NETWORK" || error?.message === "Network Error") {
      return IS_MOCK_API
        ? `Cannot reach the mock API at ${BASE_URL}. Start it with "npm run dev" (or "npm run server" in a second terminal), then try again.`
        : "Cannot reach the server. Check your connection and try again.";
    }
  }
  return error?.message || "An error occurred";
};

/**
 * The server's own reason for REFUSING a request, or null.
 *
 * For the screens that already have a good sentence of their own ("We couldn't
 * place your order…") and only want to replace it when the server has said
 * something more specific — "Only 2 left of Black Rice Face Mask", "This order
 * has already shipped". That is a 4xx with a message. A 5xx, a timeout or a
 * dropped connection returns null, so the caller's own wording stands instead
 * of a status line. 401 is left out: an expired session is handled by the API
 * client (it signs the visitor out), not explained in a toast.
 */
export const getRejectionMessage = (error) => {
  const status = error?.response?.status;
  if (!status || status < 400 || status >= 500 || status === 401) return null;
  const data = error.response.data;
  if (!data || typeof data !== "object") return null;
  if (typeof data.message === "string" && data.message.trim()) return data.message;
  return firstFieldError(data.errors);
};

const errorMessage = { getErrorMessage, getRejectionMessage };
export default errorMessage;
