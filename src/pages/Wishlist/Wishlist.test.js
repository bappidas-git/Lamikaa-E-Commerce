// The wishlist page renders SNAPSHOTS — a guest's live in this browser, and in
// mock mode they are rows in db.json — so the merchant's flags on a saved row
// are the ones switched on when it was saved, and a row saved before the
// snapshot carried Featured and New has neither. The page lays the catalogue's
// CURRENT flags over each row; `savedCardProduct` is that one rule.
//
// `services/api` is mocked because importing the page would otherwise build a
// real axios client; nothing in this file calls it.
jest.mock("../../services/api", () => ({ __esModule: true, default: {} }));

// eslint-disable-next-line import/first
import { savedCardProduct } from "./Wishlist";
// eslint-disable-next-line import/first
import { productFlags } from "../../utils/helpers";

// A row saved before Featured and New were copied: Trending and Hot only.
const SAVED = {
  id: 9,
  productId: 1,
  slug: "black-rice-face-wash",
  name: "Black Rice Face Wash",
  price: 390,
  trending: false,
  hot: true,
  addedAt: "2026-11-01T10:00:00.000Z",
};

describe("savedCardProduct", () => {
  it("lays the catalogue's current flags over the ones the row was saved with", () => {
    const live = new Map([
      ["1", productFlags({ featured: true, isNew: true, trending: true, hot: false })],
    ]);
    expect(savedCardProduct(SAVED, live)).toMatchObject({
      featured: true,
      isNew: true,
      trending: true,
      hot: false,
    });
  });

  it("carries nothing but the flags across, and keys the card by product id", () => {
    const live = new Map([["1", productFlags({ featured: true, price: 999, name: "Other" })]]);
    const card = savedCardProduct(SAVED, live);
    expect(card).toMatchObject({ id: 1, productId: 1, price: 390, name: "Black Rice Face Wash" });
  });

  // Until the catalogue answers, if it never does, or for a product it no
  // longer lists, the row keeps the flags it was saved with.
  it("keeps the saved flags when the catalogue has nothing for the product", () => {
    expect(savedCardProduct(SAVED, new Map())).toMatchObject({ id: 1, trending: false, hot: true });
    expect(savedCardProduct(SAVED, undefined)).toMatchObject({ id: 1, hot: true });
  });

  it("matches a numeric id against the catalogue's string key", () => {
    const live = new Map([["1", productFlags({ isNew: true })]]);
    expect(savedCardProduct({ ...SAVED, productId: 1 }, live).isNew).toBe(true);
  });
});
