// The card's copy decisions are pure functions, so the rules that matter — what
// a ritual step reads as, how a concern SLUG becomes a label — are pinned down
// here rather than by clicking through eight grids, and the plate's picture is
// checked on a rendered card: delivered whole, and offered a srcset only where
// one is honest.
//
// `services/api` is mocked because importing the component would otherwise build
// a real axios client; nothing in this file calls it. The mock has to come
// before the imports it stands in for. The flag tests check WHICH ROW a mark
// sits in and the class it wears, which no role or text query reaches.
/* eslint-disable import/first, testing-library/no-node-access, testing-library/no-container */
jest.mock("../../services/api", () => ({ __esModule: true, default: {} }));

import React from "react";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProductCard, { concernLabel, stepLabel } from "./ProductCard";
import { normalizeProduct } from "../../utils/product";
import brand from "../../config/brand";

const COVER =
  "https://res.cloudinary.com/v8vrixwq/image/upload/v1788670695/Black-Rice-Face-Wash-Cover.jpg";

const catalogueProduct = () =>
  normalizeProduct({
    id: 1,
    name: "Black Rice Face Wash",
    ritualStep: { order: 1, label: "Cleanse" },
    concerns: ["cleansing", "even-tone"],
    price: 390,
    media: [
      {
        type: "image",
        url: COVER,
        alt: "label",
        primary: true,
        crop: { x: 1050, y: 100, w: 1500, h: 3200 },
      },
    ],
  });

// What the wishlist stores: a flat snapshot with one plain `image` and none of
// the editorial fields.
const wishlistSnapshot = () =>
  normalizeProduct({
    id: 1,
    productId: 1,
    name: "Black Rice Face Wash",
    image: "https://picsum.photos/seed/x/1200/1500",
    price: 390,
  });

describe("stepLabel", () => {
  it("pads the order and keeps the merchant's own label", () => {
    expect(stepLabel(catalogueProduct())).toEqual({ numeral: "01", label: "Cleanse" });
  });

  it("keeps a label that has no order, and pads nothing", () => {
    expect(stepLabel({ ritualStep: { label: "Polish" } })).toEqual({
      numeral: null,
      label: "Polish",
    });
  });

  it("is null for a product with no step, so the eyebrow row is not drawn", () => {
    expect(stepLabel({ ritualStep: null })).toBeNull();
    expect(stepLabel({ ritualStep: { order: 2 } })).toBeNull();
    expect(stepLabel(undefined)).toBeNull();
  });
});

describe("concernLabel", () => {
  it("matches the seeded concern names exactly", () => {
    expect(concernLabel("cleansing")).toBe("Cleansing");
    expect(concernLabel("even-tone")).toBe("Even tone");
    expect(concernLabel("nourishing")).toBe("Nourishing");
  });

  it("returns an empty string rather than printing a slug it cannot read", () => {
    expect(concernLabel("")).toBe("");
    expect(concernLabel(null)).toBe("");
  });
});

const renderCard = (product) =>
  render(
    <MemoryRouter>
      <ProductCard product={product} />
    </MemoryRouter>
  );

describe("the plate's picture", () => {
  // The fixture's cover still carries a legacy source-pixel crop; the card must
  // deliver the WHOLE picture regardless, at its own shape — the plate frames
  // it (ui/CloudinaryImage), the URL never reshapes it.
  it("delivers the whole cover, unreshaped, at the card's four widths", () => {
    renderCard(catalogueProduct());
    const img = screen.getByRole("img", { name: "label" });
    const src = img.getAttribute("src");
    const srcSet = img.getAttribute("srcset");
    expect(src).not.toMatch(/c_crop|c_pad|c_fill|ar_|b_auto/);
    expect(src).toContain("c_limit");
    expect(srcSet).not.toMatch(/c_crop|c_pad|c_fill/);
    expect(srcSet.split(", ")).toHaveLength(4);
    expect(srcSet).toContain(" 320w");
    expect(srcSet).toContain(" 900w");
  });

  it("offers NO srcset for a non-Cloudinary URL — four identical candidates is a lie", () => {
    renderCard(wishlistSnapshot());
    const img = screen.getByRole("img", { name: "Black Rice Face Wash" });
    expect(img.getAttribute("src")).toBe("https://picsum.photos/seed/x/1200/1500");
    expect(img.getAttribute("srcset")).toBeNull();
  });

  it("falls back to the inline placeholder when a product has no media at all", () => {
    renderCard(normalizeProduct({ id: 9, name: "Unphotographed" }));
    const img = screen.getByRole("img", { name: "Unphotographed" });
    expect(img.getAttribute("src").startsWith("data:image/svg+xml")).toBe(true);
    expect(img.getAttribute("srcset")).toBeNull();
  });
});

describe("badges are the owner's, never the component's", () => {
  it("defaults a record with no badges to brand.trustBadges", () => {
    expect(normalizeProduct({ id: 1, name: "X" }).badges).toEqual(brand.trustBadges);
  });

  it("keeps a product's own badges when it carries them", () => {
    expect(normalizeProduct({ id: 1, name: "X", badges: ["Only this"] }).badges).toEqual([
      "Only this",
    ]);
  });
});

// The merchant's four switches in Admin → Products → Visibility & flags. The
// card used to print only Trending and Hot, on the end of the step row — a row
// that is one line and clips, so even those two could be cut off.
describe("the merchant's flags", () => {
  const flagsOn = (product) =>
    Array.from(product.querySelectorAll(".sf-flag")).map((mark) => mark.textContent);

  it("prints every flag the merchant switched on, in the admin's order", () => {
    const { container } = renderCard({
      ...catalogueProduct(),
      hot: true,
      trending: true,
      isNew: true,
      featured: true,
    });
    expect(flagsOn(container)).toEqual(["Featured", "New", "Trending", "Hot"]);
  });

  it("prints Featured and New, the two that used to go missing", () => {
    const { container } = renderCard({ ...catalogueProduct(), featured: true, isNew: true });
    expect(flagsOn(container)).toEqual(["Featured", "New"]);
  });

  // Four marks are wider than any card's text column, so they need a row that
  // wraps. The step row is one line with `overflow: hidden`.
  it("sets the flags in a row of their own, never in the step row that clips", () => {
    const { container } = renderCard({
      ...catalogueProduct(),
      featured: true,
      isNew: true,
      trending: true,
      hot: true,
    });
    expect(container.querySelector(".stepRow .sf-flag")).toBeNull();
    expect(container.querySelectorAll(".flagRow .sf-flag")).toHaveLength(4);
    // The step still reads as it did.
    expect(container.querySelector(".stepRow").textContent).toBe("01 · Cleanse");
  });

  it("draws no flag row at all for a product with no flags", () => {
    const { container } = renderCard({ ...catalogueProduct(), featured: false, isNew: false });
    expect(container.querySelector(".flagRow")).toBeNull();
    expect(container.querySelector(".sf-flag")).toBeNull();
  });

  // A wishlist row is a flat snapshot; its flags print like a catalogue row's.
  it("prints a wishlist snapshot's flags too", () => {
    const { container } = renderCard({ ...wishlistSnapshot(), featured: true, isNew: true });
    expect(flagsOn(container)).toEqual(["Featured", "New"]);
  });
});
