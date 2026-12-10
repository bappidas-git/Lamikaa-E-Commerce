// The chapter's two copy decisions are pure functions, so the rules that matter
// — how a chapter numbers itself, and how a BODY step is told apart from a face
// step that shares its number — are pinned down here rather than by scrolling
// eight spreads.
//
// `services/api` is mocked because importing the component would otherwise build
// a real axios client; nothing in this file calls it. The chapter's add button
// reaches the cart through `useCart`, which needs no provider once it is mocked.
// The mocks have to come before the imports they stand in for. The flag tests
// check WHERE the marks sit and the class each wears, which no role or text
// query reaches.
/* eslint-disable import/first, testing-library/no-node-access, testing-library/no-container */
jest.mock("../../services/api", () => ({ __esModule: true, default: {} }));
jest.mock("../../hooks/useCart", () => ({ useCart: () => ({ addToCart: () => {} }) }));

import React from "react";
import { render } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ProductChapter, { chapterNumeral, stepEyebrow } from "./ProductChapter";
import { showcaseProducts } from "../home/ProductShowcase";

describe("chapterNumeral", () => {
  it("is 1-based and padded", () => {
    expect(chapterNumeral(0)).toBe("01");
    expect(chapterNumeral(7)).toBe("08");
  });

  it("keeps two digits past nine", () => {
    expect(chapterNumeral(9)).toBe("10");
  });
});

describe("stepEyebrow", () => {
  it("reads '01 — Cleanse' for a face step", () => {
    expect(stepEyebrow({ ritualStep: { order: 1, label: "Cleanse" } })).toBe(
      "01 — Cleanse"
    );
  });

  // The soap and the body wash are both step one of the BODY routine; without
  // the qualifier they would read as a second "01 — …" beside the face wash's.
  it("qualifies a body step so two ritual ones do not collide", () => {
    expect(stepEyebrow({ ritualStep: { order: 1, label: "Body cleanse" } })).toBe(
      "Body 01 — Body cleanse"
    );
  });

  it("falls back to the label alone when there is no usable order", () => {
    expect(stepEyebrow({ ritualStep: { label: "Treat" } })).toBe("Treat");
    expect(stepEyebrow({ ritualStep: { order: 0, label: "Treat" } })).toBe("Treat");
  });

  it("says nothing at all when the product has no step", () => {
    expect(stepEyebrow({})).toBe("");
    expect(stepEyebrow(null)).toBe("");
  });
});

describe("showcaseProducts", () => {
  const hero = [{ id: 1, heroOrder: 1 }, { id: 2, heroOrder: 2 }];

  it("keeps the hero order exactly as the api handed it back", () => {
    expect(showcaseProducts(hero)).toEqual(hero);
  });

  it("falls back to the catalogue sorted by heroOrder", () => {
    const all = [
      { id: 3, heroOrder: 2 },
      { id: 4 },
      { id: 5, heroOrder: 1 },
    ];
    expect(showcaseProducts([], all).map((p) => p.id)).toEqual([5, 3, 4]);
  });

  it("does not mutate the list it was handed", () => {
    const all = [{ id: 3, heroOrder: 2 }, { id: 5, heroOrder: 1 }];
    showcaseProducts(null, all);
    expect(all.map((p) => p.id)).toEqual([3, 5]);
  });

  it("is empty rather than undefined when there is nothing to show", () => {
    expect(showcaseProducts(null, null)).toEqual([]);
  });
});

// The chapters ARE the home page's product showcase and the shop listing, and
// they used to print none of the merchant's flags at all.
describe("the merchant's flags", () => {
  // jsdom ships neither: matchMedia is read by framer-motion's reduced-motion
  // hook, IntersectionObserver by the in-view reveal and the chapter's own
  // visibility watch. The stub reports "visible" the moment it is asked.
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
  });

  const FACE_WASH = {
    id: 1,
    slug: "black-rice-face-wash",
    name: "Black Rice Face Wash",
    ritualStep: { order: 1, label: "Cleanse" },
    price: 390,
  };

  const renderChapter = (product) =>
    render(
      <MemoryRouter>
        <ProductChapter product={product} index={0} total={8} variant="shop" />
      </MemoryRouter>
    );

  const flagsOn = (container) =>
    Array.from(container.querySelectorAll(".sf-flag")).map((mark) => mark.textContent);

  it("prints every flag the merchant switched on, in the admin's order", () => {
    const { container } = renderChapter({
      ...FACE_WASH,
      featured: true,
      isNew: true,
      trending: true,
      hot: true,
    });
    expect(flagsOn(container)).toEqual(["Featured", "New", "Trending", "Hot"]);
    // One group after the step, beside the chapter's eyebrow.
    expect(container.querySelectorAll(".numeralRow .flags .sf-flag")).toHaveLength(4);
  });

  it("prints only the flags that are on", () => {
    const { container } = renderChapter({ ...FACE_WASH, featured: true, isNew: true });
    expect(flagsOn(container)).toEqual(["Featured", "New"]);
  });

  it("draws no flag group for a product with no flags", () => {
    const { container } = renderChapter(FACE_WASH);
    expect(container.querySelector(".flags")).toBeNull();
  });
});
