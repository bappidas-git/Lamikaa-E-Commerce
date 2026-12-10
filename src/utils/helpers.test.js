// The merchant's flags are four switches in Admin → Products → Visibility &
// flags, and the storefront prints a mark for every one that is on. These pin
// down the one reader every surface uses — the card, the chapter and the
// product page — so a switch that is saved, and shown in the admin's Products
// table, can never again be printed nowhere on the store. (Until this was
// fixed the reader knew only Trending and Hot: Featured and New were dropped
// everywhere.)
import { PRODUCT_FLAG_MARKS, productFlagMarks, productFlags } from "./helpers";

const ALL_ON = { featured: true, isNew: true, trending: true, hot: true };
const labels = (marks) => marks.map((mark) => mark.label);

describe("productFlagMarks", () => {
  it("prints a mark for every switch on the admin's Visibility & flags screen", () => {
    expect(labels(productFlagMarks(ALL_ON))).toEqual(["Featured", "New", "Trending", "Hot"]);
  });

  it("prints Featured and New on their own", () => {
    expect(labels(productFlagMarks({ featured: true }))).toEqual(["Featured"]);
    expect(labels(productFlagMarks({ isNew: true }))).toEqual(["New"]);
  });

  it("reads New from the record's own key, `isNew`", () => {
    expect(labels(productFlagMarks({ new: true }))).toEqual([]);
    expect(productFlagMarks({ isNew: true }).map((mark) => mark.key)).toEqual(["isNew"]);
  });

  // The admin's Products table lists them Featured, New, Trending, Hot; the
  // store reads them back in the same order, whatever order the record holds.
  it("keeps the admin's order", () => {
    expect(labels(productFlagMarks({ hot: true, isNew: true, featured: true }))).toEqual([
      "Featured",
      "New",
      "Hot",
    ]);
  });

  it("names a styled primitive for every mark", () => {
    expect(productFlagMarks(ALL_ON).map((mark) => mark.className)).toEqual([
      "sf-flag-featured",
      "sf-flag-new",
      "sf-flag-trending",
      "sf-flag-hot",
    ]);
  });

  // The same honest-data rule as the ribbon: only a real `true` is a mark.
  it("prints nothing for a switch that is off, missing, or merely truthy", () => {
    expect(productFlagMarks({ featured: false, isNew: "true", trending: 1, hot: null })).toEqual(
      []
    );
    expect(productFlagMarks({})).toEqual([]);
    expect(productFlagMarks(null)).toEqual([]);
    expect(productFlagMarks(undefined)).toEqual([]);
  });
});

describe("productFlags", () => {
  it("copies all four switches, and nothing else, as strict booleans", () => {
    expect(
      productFlags({ name: "Black Rice Face Wash", featured: true, isNew: false, trending: "yes" })
    ).toEqual({ featured: true, isNew: false, trending: false, hot: false });
  });

  it("is all off for a product it cannot read", () => {
    expect(productFlags(null)).toEqual({
      featured: false,
      isNew: false,
      trending: false,
      hot: false,
    });
  });

  // A flag added to the marks is copied into every snapshot with no second edit.
  it("covers exactly the flags the marks do", () => {
    expect(Object.keys(productFlags({}))).toEqual(PRODUCT_FLAG_MARKS.map((mark) => mark.key));
  });
});
