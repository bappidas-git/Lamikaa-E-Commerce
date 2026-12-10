// A wishlist row is a SNAPSHOT of the product, and the wishlist page renders the
// snapshot. It used to copy only two of the merchant's four flags (Trending and
// Hot), so a saved product lost its Featured and New marks on that page. These
// pin down that the snapshot, and an API row read back, carry all four.
//
// The provider itself is not mounted: no HTTP, no SweetAlert, no auth. The
// mocks only keep the imports from building a real axios client or loading the
// alert library.
jest.mock("../utils/alerts", () => ({
  __esModule: true,
  fireAlert: jest.fn(() => Promise.resolve({})),
  closeAlert: jest.fn(),
  default: jest.fn(() => Promise.resolve({})),
}));
jest.mock("../services/api", () => ({ __esModule: true, default: {} }));
jest.mock("./AuthContext", () => ({ useAuth: () => ({ user: null }) }));

// eslint-disable-next-line import/first
import { buildWishlistItem, normalizeWishlistItem } from "./WishlistContext";

const FACE_WASH = {
  id: 1,
  slug: "black-rice-face-wash",
  name: "Black Rice Face Wash",
  price: 390,
  featured: true,
  isNew: true,
  trending: false,
  hot: true,
};

describe("buildWishlistItem", () => {
  it("carries every merchant flag the card prints", () => {
    expect(buildWishlistItem(FACE_WASH)).toMatchObject({
      productId: 1,
      featured: true,
      isNew: true,
      trending: false,
      hot: true,
    });
  });

  it("stores a flag the product does not carry as off, never as undefined", () => {
    const row = buildWishlistItem({ id: 2, name: "Black Rice Goat Milk Soap" });
    expect(row).toMatchObject({ featured: false, isNew: false, trending: false, hot: false });
  });
});

describe("normalizeWishlistItem", () => {
  // The shape a server may answer with: the product nested under `product`.
  it("keeps all four flags of a nested API row", () => {
    expect(normalizeWishlistItem({ id: 77, productId: 1, product: FACE_WASH })).toMatchObject({
      id: 77,
      productId: 1,
      featured: true,
      isNew: true,
      trending: false,
      hot: true,
    });
  });

  // The Laravel row is already flat — it is passed through untouched.
  it("passes a flat row through as it came", () => {
    const flat = { id: 77, productId: 1, featured: true, isNew: true, trending: false, hot: false };
    expect(normalizeWishlistItem(flat)).toBe(flat);
  });
});
