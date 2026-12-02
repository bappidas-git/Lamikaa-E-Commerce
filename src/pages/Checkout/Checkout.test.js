// =============================================================================
// /checkout — which payment methods are offered, and what is sent
// =============================================================================
// Card, UPI, net banking and wallet have no payment gateway behind them, so
// the checkout offers them only when the build switches them on
// (REACT_APP_ENABLE_ONLINE_PAYMENTS=true -> ONLINE_PAYMENTS_ENABLED). These walk
// the real payment and review steps:
//   1. by default the only method is Cash on Delivery, already selected;
//   2. with the switch on, all five are back and card is the default;
//   3. a draft saved while the switch was on cannot smuggle "card" back in;
//   4. the order that is placed is a cash-on-delivery order, and when the
//      server refuses it the panel says why;
//   5. when Cash on Delivery itself is unavailable the shopper is told so and
//      no order is attempted.
//
// The flag is read once, when utils/constants.js is evaluated, so every test
// loads the page fresh (`load`) after setting the environment. The page reads
// its cart, session, settings and records through hooks and `services/api`,
// which are stood in for; none of them is under test here.
// =============================================================================

const mockState = {};

jest.mock("../../services/api", () => ({
  __esModule: true,
  default: {
    shipping: { getMethods: jest.fn() },
    wallet: { getBalance: jest.fn() },
    coupons: { validate: jest.fn() },
  },
}));
jest.mock("../../hooks/useCart", () => ({ useCart: () => mockState.cart }));
jest.mock("../../hooks/useAuth", () => ({ useAuth: () => mockState.auth }));
jest.mock("../../context/OrderContext", () => ({
  useOrder: () => ({ createOrder: mockState.createOrder }),
}));
jest.mock("../../context/StoreSettingsContext", () => ({
  useStoreSettings: () => mockState.settings,
}));
jest.mock("../../hooks/useSeo", () => () => {});
jest.mock("../../utils/alerts", () => ({ fireAlert: jest.fn() }));

const ADDRESS = {
  id: 1,
  label: "Home",
  firstName: "Sample",
  lastName: "Customer",
  phone: "+91 90000 00000",
  addressLine1: "12 Sample Lane",
  addressLine2: "",
  city: "Guwahati",
  state: "Assam",
  postalCode: "781001",
  country: "India",
  isDefault: true,
};

const SHIPPING = {
  id: 1,
  name: "Standard Delivery",
  carrier: "",
  description: "",
  rateType: "flat",
  flatRate: 0,
  freeAbove: null,
  estimatedDays: "",
  isActive: true,
};

const FLAG = "REACT_APP_ENABLE_ONLINE_PAYMENTS";
const flagBefore = process.env[FLAG];

// Testing Library registers its own afterEach/beforeAll hooks the moment it is
// required — which `load` does INSIDE a test, where hooks cannot be declared.
// So its auto-cleanup is switched off and the two things it would have done
// (unmount after each test, flag the act() environment) are done by hand here.
const skipBefore = process.env.RTL_SKIP_AUTO_CLEANUP;
process.env.RTL_SKIP_AUTO_CLEANUP = "true";
global.IS_REACT_ACT_ENVIRONMENT = true;

/** Fresh page, fresh module registry, with the build flag as given. */
const load = async (flag) => {
  jest.resetModules();
  if (flag === undefined) delete process.env[FLAG];
  else process.env[FLAG] = flag;

  require("@testing-library/jest-dom");
  const React = require("react");
  const rtl = require("@testing-library/react");
  const { MemoryRouter } = require("react-router-dom");
  const api = require("../../services/api").default;
  const Checkout = require("./Checkout").default;

  api.shipping.getMethods.mockResolvedValue([SHIPPING]);
  api.wallet.getBalance.mockResolvedValue(0);

  mockState.cleanup = rtl.cleanup;
  const utils = rtl.render(
    React.createElement(
      MemoryRouter,
      { initialEntries: ["/checkout?step=payment"] },
      React.createElement(Checkout)
    )
  );
  // Let the shipping-method and wallet reads the page starts on mount settle.
  await rtl.act(async () => {});
  return { ...rtl, ...utils };
};

const methodNames = (screen) =>
  screen.getAllByRole("radio").map((radio) => radio.value);

beforeEach(() => {
  sessionStorage.clear();
  window.scrollTo = jest.fn();
  mockState.createOrder = jest.fn();
  mockState.cart = {
    cartItems: [
      {
        id: "4-default",
        productId: 4,
        variantId: null,
        variantName: null,
        name: "Black Rice Face Mask",
        image: "",
        price: 200,
        quantity: 2,
      },
    ],
    getCartTotal: () => 400,
    getCartItemCount: () => 2,
    updateQuantity: jest.fn(),
    removeFromCart: jest.fn(),
    clearCart: jest.fn(),
    appliedCoupon: null,
    setAppliedCoupon: jest.fn(),
  };
  mockState.auth = {
    user: {
      id: 1,
      firstName: "Sample",
      lastName: "Customer",
      phone: "+91 90000 00000",
      addresses: [ADDRESS],
    },
    isAuthenticated: true,
    isLoading: false,
    openAuthModal: jest.fn(),
  };
  mockState.settings = {
    payment: { codEnabled: true, codFee: 0, codMinOrder: 0, codMaxOrder: 0 },
    taxRate: 0,
    taxIncluded: true,
    email: "",
    currencySymbol: "₹",
    fillCopy: (text) => text,
  };
});

afterEach(() => {
  if (mockState.cleanup) mockState.cleanup();
  mockState.cleanup = null;
});

afterAll(() => {
  if (flagBefore === undefined) delete process.env[FLAG];
  else process.env[FLAG] = flagBefore;
  if (skipBefore === undefined) delete process.env.RTL_SKIP_AUTO_CLEANUP;
  else process.env.RTL_SKIP_AUTO_CLEANUP = skipBefore;
});

describe("Checkout payment methods", () => {
  test("offers Cash on Delivery alone by default, already selected", async () => {
    const { screen } = await load(undefined);

    const cod = await screen.findByRole("radio", { name: /cash on delivery/i });
    expect(cod).toBeChecked();
    expect(cod).toBeEnabled();
    expect(methodNames(screen)).toEqual(["cod"]);
    expect(screen.queryByText(/credit \/ debit card/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/net banking/i)).not.toBeInTheDocument();
  });

  test('anything but the string "true" leaves the online methods off', async () => {
    const { screen } = await load("false");
    await screen.findByRole("radio", { name: /cash on delivery/i });
    expect(methodNames(screen)).toEqual(["cod"]);
  });

  test("offers all five methods when the build switches online payments on", async () => {
    const { screen } = await load("true");

    const card = await screen.findByRole("radio", { name: /credit \/ debit card/i });
    expect(card).toBeChecked();
    expect(methodNames(screen)).toEqual(["card", "upi", "net_banking", "wallet", "cod"]);
  });

  test("a draft saved while online methods were on falls back to Cash on Delivery", async () => {
    sessionStorage.setItem(
      "checkoutDraft",
      JSON.stringify({
        userId: 1,
        addressMode: "saved",
        savedAddressId: 1,
        shippingId: 1,
        paymentMethod: "card",
      })
    );
    const { screen } = await load(undefined);

    const cod = await screen.findByRole("radio", { name: /cash on delivery/i });
    expect(cod).toBeChecked();
  });

  test("places a cash-on-delivery order, and says why when the server refuses it", async () => {
    mockState.createOrder.mockResolvedValue({
      success: false,
      error: "Request failed with status code 422",
      reason: "Only 1 left of Black Rice Face Mask.",
    });
    const { screen, fireEvent, waitFor, act } = await load(undefined);

    await screen.findByRole("radio", { name: /cash on delivery/i });
    fireEvent.click(screen.getByRole("button", { name: "Review order" }));
    fireEvent.click(await screen.findByRole("button", { name: "Place order" }));
    await act(async () => {});

    await waitFor(() => expect(mockState.createOrder).toHaveBeenCalledTimes(1));
    expect(mockState.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({
        paymentMethod: "cod",
        paymentStatus: "pending",
        subtotal: 400,
        total: 400,
        amountPayable: 400,
        storeCreditUsed: 0,
      })
    );

    const panel = await screen.findByRole("alert");
    expect(panel).toHaveTextContent(/nothing was charged/i);
    expect(panel).toHaveTextContent("Only 1 left of Black Rice Face Mask.");
  });

  test("keeps the plain line when the failure carries no reason", async () => {
    mockState.createOrder.mockResolvedValue({ success: false, error: "Network Error", reason: null });
    const { screen, fireEvent, act } = await load(undefined);

    await screen.findByRole("radio", { name: /cash on delivery/i });
    fireEvent.click(screen.getByRole("button", { name: "Review order" }));
    fireEvent.click(await screen.findByRole("button", { name: "Place order" }));
    await act(async () => {});

    const panel = await screen.findByRole("alert");
    expect(panel).toHaveTextContent(/nothing was charged\. please try again\./i);
  });

  test("with Cash on Delivery switched off there is no way to pay, and it says so", async () => {
    mockState.settings.payment = { codEnabled: false, codFee: 0, codMinOrder: 0, codMaxOrder: 0 };
    const { screen, fireEvent } = await load(undefined);

    const cod = await screen.findByRole("radio", { name: /cash on delivery/i });
    expect(cod).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Review order" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      /cash on delivery is not available for this order/i
    );
    // Still on the payment step, and nothing was sent.
    expect(screen.getByRole("heading", { name: "Payment" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Place order" })).not.toBeInTheDocument();
    expect(mockState.createOrder).not.toHaveBeenCalled();
  });

  test("an order that comes to zero needs no method and is sent as paid", async () => {
    // A coupon for the full amount: nothing is left for Cash on Delivery to collect.
    mockState.cart.appliedCoupon = {
      code: "FULL100",
      type: "percentage",
      value: 100,
      minOrderAmount: 0,
      maxDiscount: null,
    };
    mockState.createOrder.mockResolvedValue({ success: false, error: "x", reason: null });
    const { screen, fireEvent, waitFor, act } = await load(undefined);

    expect(await screen.findByText("Nothing to pay.")).toBeInTheDocument();
    expect(screen.queryByRole("radio")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Review order" }));
    fireEvent.click(await screen.findByRole("button", { name: "Place order" }));
    await act(async () => {});

    await waitFor(() => expect(mockState.createOrder).toHaveBeenCalledTimes(1));
    expect(mockState.createOrder).toHaveBeenCalledWith(
      expect.objectContaining({ total: 0, amountPayable: 0, discountAmount: 400, paymentStatus: "paid" })
    );
  });
});
