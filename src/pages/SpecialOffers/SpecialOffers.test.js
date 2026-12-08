// =============================================================================
// /special-offers — the voucher's Copy control
// =============================================================================
// The button used to call `navigator.clipboard` and nothing else, so on a page
// served over plain HTTP (no Clipboard API) a click changed nothing: no copy,
// no "Copied", the failure spoken only to a screen reader. These click through
// the real page:
//   1. a copy lands, and the button says so with its own label and the polite
//      status line — on HTTPS and on plain HTTP alike;
//   2. the code chip copies too, and "Copied" follows the code last copied;
//   3. a refused copy is never silent: the code is selected and the button
//      says what to do with it;
//   4. the confirmation clears itself.
//
// The page's providers are stood in for: it reads its config, cart and
// wishlist through hooks, and none of them is what is under test here.
// =============================================================================

jest.mock("../../services/api", () => ({
  __esModule: true,
  default: {
    products: { getAll: jest.fn() },
    categories: { getAll: jest.fn() },
    coupons: { getActive: jest.fn() },
  },
}));
// One cart for the file, so a test can say that nothing reached it.
const mockAddToCart = jest.fn();
jest.mock("../../hooks/useCart", () => ({ useCart: () => ({ addToCart: mockAddToCart }) }));
jest.mock("../../context/WishlistContext", () => ({
  useWishlist: () => ({ toggleWishlist: jest.fn(), isInWishlist: () => false }),
}));
// The admin's Deal of the Day picks. Empty means the automatic set (the most
// reduced products); a test that needs a pick of its own sets it.
let mockDealOfTheDayIds = [];
jest.mock("../../context/DealsConfigContext", () => ({
  useDealsConfig: () => ({
    loading: false,
    config: {
      enabled: true,
      hero: { tag: "Offers", title: "Offers", subtitle: "" },
      timer: { enabled: false },
      featuredCouponIds: [],
      dealOfTheDayIds: mockDealOfTheDayIds,
      featuredProductIds: [],
    },
  }),
}));
jest.mock("../../hooks/useSeo", () => () => {});

import React from "react";
import "@testing-library/jest-dom";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import apiService from "../../services/api";
import { setActiveCurrency } from "../../utils/helpers";
import SpecialOffers from "./SpecialOffers";

const coupon = (id, code) => ({
  id,
  code,
  description: `Coupon ${code}`,
  type: "percentage",
  value: 10,
  minOrderAmount: 0,
  isActive: true,
  expiresAt: null,
  usageLimit: null,
  usedCount: 0,
});

// jsdom ships neither: matchMedia is read by framer-motion's reduced-motion
// hook (and by the refusal hint), IntersectionObserver by the in-view reveals.
beforeAll(() => {
  window.matchMedia =
    window.matchMedia ||
    ((query) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    }));
  global.IntersectionObserver =
    global.IntersectionObserver ||
    class {
      constructor(callback) {
        this.callback = callback;
      }
      observe(target) {
        this.callback([{ isIntersecting: true, intersectionRatio: 1, target }], this);
      }
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    };
  // Nor scrollIntoView, which the category strip calls to keep its active word
  // in view.
  Element.prototype.scrollIntoView = Element.prototype.scrollIntoView || (() => {});
});

// What a browser's execCommand("copy") would have put on the clipboard.
let pasted;

const httpsPage = () => {
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: jest.fn((text) => Promise.resolve().then(() => (pasted = text))) },
  });
};

// Plain HTTP: no `navigator.clipboard`; the select-and-copy path still works.
const httpPage = ({ refuses = false } = {}) => {
  document.execCommand = jest.fn((command) => {
    if (command !== "copy" || refuses) return false;
    const event = new Event("copy", { bubbles: true, cancelable: true });
    event.clipboardData = { setData: (type, data) => (pasted = data) };
    document.body.dispatchEvent(event);
    return true;
  });
};

const renderPage = async () => {
  apiService.products.getAll.mockResolvedValue([]);
  apiService.categories.getAll.mockResolvedValue([]);
  apiService.coupons.getActive.mockResolvedValue([coupon(1, "SAMPLE10"), coupon(2, "444")]);
  render(
    <MemoryRouter initialEntries={["/special-offers"]}>
      <SpecialOffers />
    </MemoryRouter>
  );
  return screen.findByRole("button", { name: "Copy coupon code SAMPLE10" });
};

const status = () => screen.getByText(/copied to your clipboard|could not copy/i);

beforeEach(() => {
  pasted = undefined;
  jest.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  delete navigator.clipboard;
  delete document.execCommand;
  document.getSelection().removeAllRanges();
  console.error.mockRestore();
  jest.useRealTimers();
});

describe("the voucher Copy control", () => {
  it("copies the code and says so, where the page has the Clipboard API", async () => {
    httpsPage();
    const button = await renderPage();

    fireEvent.click(button);

    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(pasted).toBe("SAMPLE10");
    expect(button).toHaveTextContent("Copied");
    expect(status()).toHaveTextContent("Code SAMPLE10 copied to your clipboard.");
  });

  it("copies on a plain-HTTP page too, where there is no Clipboard API", async () => {
    httpPage();
    const button = await renderPage();
    expect(navigator.clipboard).toBeUndefined();

    fireEvent.click(button);

    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(pasted).toBe("SAMPLE10");
    expect(button).toHaveTextContent("Copied");
  });

  it("copies from the chip as well, and 'Copied' follows the last code copied", async () => {
    httpPage();
    const first = await renderPage();
    const second = screen.getByRole("button", { name: "Copy coupon code 444" });

    fireEvent.click(first);
    expect(await screen.findByText("Copied")).toBeInTheDocument();
    expect(first).toHaveTextContent("Copied");

    fireEvent.click(screen.getByText("444"));
    await screen.findByText("Code 444 copied to your clipboard.");
    expect(pasted).toBe("444");
    expect(second).toHaveTextContent("Copied");
    expect(first).toHaveTextContent("Copy");
    expect(first).not.toHaveTextContent("Copied");
  });

  it("never goes quiet on a refusal: the code is selected and the button says what to do", async () => {
    httpPage({ refuses: true });
    const button = await renderPage();

    fireEvent.click(button);

    expect(await screen.findByText(/press (ctrl\+c|⌘c)/i)).toBeInTheDocument();
    expect(button).not.toHaveTextContent("Copied");
    expect(pasted).toBeUndefined();
    expect(document.getSelection().toString()).toBe("SAMPLE10");
    expect(status()).toHaveTextContent(
      "Could not copy SAMPLE10 automatically. The code is selected, ready for you to copy."
    );
  });

  it("returns to Copy once the confirmation has been seen", async () => {
    // Before the render, so the countdown's interval is a fake one too.
    jest.useFakeTimers();
    httpsPage();
    const button = await renderPage();

    await act(async () => {
      fireEvent.click(button);
    });
    expect(button).toHaveTextContent("Copied");

    act(() => {
      jest.advanceTimersByTime(2400);
    });
    expect(button).toHaveTextContent("Copy");
    expect(button).not.toHaveTextContent("Copied");
    expect(screen.queryByText(/copied to your clipboard/i)).not.toBeInTheDocument();
  });
});

// =============================================================================
// The Deal of the Day — the store's currency, and picks with no price yet
// =============================================================================
// Every product record carries a legacy `currency: "INR"` (the seed and the
// Laravel API both default it). The feature used to hand that to
// formatCurrency, so after the admin picked another currency in Settings >
// General its figures stayed in rupees while the markdown wall repainted.
// StoreSettingsProvider mirrors the setting with setActiveCurrency; the page is
// rendered here with the store already switched.
//
// The admin can also pick a product whose price is not set yet. The feature
// used to print 0.00 for it over an Add to Cart that threw PRICE_TBA in
// buildCartItem and added nothing.
describe("the Deal of the Day", () => {
  afterEach(() => {
    setActiveCurrency("INR", "₹");
    mockDealOfTheDayIds = [];
  });

  it("prints its prices in the store's currency, not the product record's", async () => {
    setActiveCurrency("USD", "$");
    apiService.products.getAll.mockResolvedValue([
      {
        id: 1,
        slug: "black-rice-face-wash",
        name: "Black Rice Face Wash",
        categoryId: 1,
        price: 390,
        comparePrice: 500,
        currency: "INR",
        stock: 10,
        images: [],
      },
    ]);
    apiService.categories.getAll.mockResolvedValue([{ id: 1, name: "Face Care" }]);
    apiService.coupons.getActive.mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={["/special-offers"]}>
        <SpecialOffers />
      </MemoryRouter>
    );

    const deal = await screen.findByRole("region", { name: "Deal of the Day" });
    expect(within(deal).getByText("$390.00")).toBeInTheDocument();
    expect(within(deal).getByText("$500.00")).toBeInTheDocument();
    expect(within(deal).getByText("You save $110.00")).toBeInTheDocument();
    expect(deal).not.toHaveTextContent("₹");
  });

  it("shows a pick with no price as 'Price on launch', with nothing to add", async () => {
    mockDealOfTheDayIds = [5];
    apiService.products.getAll.mockResolvedValue([
      {
        id: 5,
        slug: "black-rice-face-mist",
        name: "Black Rice Face Mist",
        categoryId: 1,
        price: null,
        priceTBA: true,
        comparePrice: 0,
        currency: "INR",
        stock: 100,
        images: [],
      },
    ]);
    apiService.categories.getAll.mockResolvedValue([{ id: 1, name: "Face Care" }]);
    apiService.coupons.getActive.mockResolvedValue([]);
    render(
      <MemoryRouter initialEntries={["/special-offers"]}>
        <SpecialOffers />
      </MemoryRouter>
    );

    const deal = await screen.findByRole("region", { name: "Deal of the Day" });
    expect(within(deal).getByText("Black Rice Face Mist")).toBeInTheDocument();
    expect(within(deal).getByText("Price on launch")).toBeInTheDocument();
    expect(deal).not.toHaveTextContent(/0\.00|% off|You save/);

    const button = within(deal).getByRole("button", { name: "Coming soon" });
    expect(button).toBeDisabled();
    fireEvent.click(button);
    expect(mockAddToCart).not.toHaveBeenCalled();
  });
});
