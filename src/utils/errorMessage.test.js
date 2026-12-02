// =============================================================================
// utils/errorMessage — the sentence a person is shown when a request fails
// =============================================================================
// Against the live API a refusal reaches a `catch` as an axios error whose own
// `.message` is "Request failed with status code 422". These pin the two
// helpers that turn it back into the sentence the server sent.
// =============================================================================

import { getErrorMessage, getRejectionMessage } from "./errorMessage";

// What axios hands a `catch` for an HTTP error.
const httpError = (status, data) => {
  const error = new Error(`Request failed with status code ${status}`);
  error.response = { status, data };
  return error;
};

describe("getErrorMessage", () => {
  test("prefers the server's own message over the axios status line", () => {
    const error = httpError(422, { success: false, message: "Coupon has expired" });
    expect(getErrorMessage(error)).toBe("Coupon has expired");
  });

  test("falls back to the first field error of a validation bag", () => {
    const error = httpError(422, { errors: { email: ["The email has already been taken."] } });
    expect(getErrorMessage(error)).toBe("The email has already been taken.");
  });

  test("returns a thrown Error's own message (the mock branch's refusals)", () => {
    expect(getErrorMessage(new Error("Invalid coupon code"))).toBe("Invalid coupon code");
  });

  test("names a request that never reached a server, and a timeout", () => {
    const offline = new Error("Network Error");
    offline.code = "ERR_NETWORK";
    expect(getErrorMessage(offline)).toMatch(/cannot reach/i);

    const slow = new Error("timeout of 30000ms exceeded");
    slow.code = "ECONNABORTED";
    expect(getErrorMessage(slow)).toMatch(/too long to respond/i);
  });

  test("is never empty and never throws, whatever it is handed", () => {
    expect(getErrorMessage(undefined)).toBe("An error occurred");
    expect(getErrorMessage(null)).toBe("An error occurred");
    expect(getErrorMessage({})).toBe("An error occurred");
    expect(getErrorMessage(httpError(500, "<html>Server Error</html>"))).toBe(
      "Request failed with status code 500"
    );
  });
});

describe("getRejectionMessage", () => {
  test("returns the server's reason for a refused request", () => {
    expect(
      getRejectionMessage(httpError(422, { message: "Only 2 left of Black Rice Face Mask." }))
    ).toBe("Only 2 left of Black Rice Face Mask.");
    expect(
      getRejectionMessage(httpError(409, { message: "This order has already shipped." }))
    ).toBe("This order has already shipped.");
    expect(getRejectionMessage(httpError(422, { errors: { rating: ["Pick a rating."] } }))).toBe(
      "Pick a rating."
    );
  });

  test("is null when there is nothing specific to say, so the caller's wording stands", () => {
    // A server fault is not a reason.
    expect(getRejectionMessage(httpError(500, { message: "Server error" }))).toBeNull();
    // An expired session is handled by the API client, not explained in a toast.
    expect(getRejectionMessage(httpError(401, { message: "Unauthenticated." }))).toBeNull();
    // A refusal with no message.
    expect(getRejectionMessage(httpError(422, {}))).toBeNull();
    expect(getRejectionMessage(httpError(422, { message: "   " }))).toBeNull();
    // Never reached a server / not an HTTP error at all.
    expect(getRejectionMessage(new Error("Network Error"))).toBeNull();
    expect(getRejectionMessage(undefined)).toBeNull();
  });
});
