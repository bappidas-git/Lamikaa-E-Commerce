import React from "react";
import { fireEvent, render } from "@testing-library/react";
import CloudinaryImage from "./CloudinaryImage";
import FocusImage from "./FocusImage";
import { focusTransform } from "../../hooks/useFocusImage";

// =============================================================================
// CloudinaryImage / FocusImage — the parts of the framing that live in markup
// =============================================================================
// The arithmetic (which fit, which bands) is pinned in utils/imageFrame.test.js
// and the URLs in utils/cloudinary.test.js. What is left to pin here is what a
// page actually renders: that both kinds of picture are framed in the browser
// (bands ready, the decision pending until the picture loads), that the file a
// photograph asks for carries its crop condition, and that a caller's onError
// replaces the fallback chain rather than racing it.
// =============================================================================

const UPLOAD = "https://res.cloudinary.com/v8vrixwq/image/upload";
const COVER = `${UPLOAD}/v1796652380/01-lamikaa-face-mist-hero.webp`;

const parts = (container) => ({
  wrap: container.firstChild,
  img: container.querySelector("img"),
  bands: container.querySelectorAll("span[aria-hidden='true']"),
});

describe("CloudinaryImage — smart framing (products)", () => {
  it("delivers the picture at its own shape and frames it in the browser", () => {
    const { container } = render(<CloudinaryImage src={COVER} alt="Face mist" />);
    const { wrap, img, bands } = parts(container);
    expect(img.getAttribute("src")).toContain("f_auto,q_auto,w_900,c_limit");
    expect(img.getAttribute("src")).not.toMatch(/c_fill|c_pad|ar_/);
    // The decision waits for the picture: no data-fit until it has loaded.
    expect(wrap.hasAttribute("data-fit")).toBe(false);
    expect(bands).toHaveLength(2);
  });
});

describe("FocusImage — photographs", () => {
  it("is framed the same way, with the bands ready for a whole picture", () => {
    const { container } = render(<FocusImage src={COVER} className="frame" />);
    const { wrap, img, bands } = parts(container);
    expect(wrap.className).toContain("frame");
    expect(bands).toHaveLength(2);
    // jsdom lays nothing out, so the frame has no shape: the picture is asked
    // for whole, and re-cropped once it has loaded and been measured.
    expect(img.getAttribute("src")).toContain("f_auto,q_auto,w_900,c_limit");
  });

  it("passes plain links through untouched", () => {
    const { container } = render(<FocusImage src="https://example.com/rice.jpg" />);
    expect(container.querySelector("img").getAttribute("src")).toBe("https://example.com/rice.jpg");
  });
});

describe("focusTransform", () => {
  it("makes the subject crop conditional on the source's shape", () => {
    expect(focusTransform("4:1")).toEqual({
      ar: "4:1",
      gravity: "auto",
      when: "ar_gte_1.3",
      limit: true,
    });
    expect(focusTransform("16:10").when).toBe("ar_gte_0.72");
  });

  it("always crops a backdrop", () => {
    expect(focusTransform("9:16", { whole: false })).toEqual({
      ar: "9:16",
      gravity: "auto",
      limit: true,
    });
  });

  it("delivers whole when there is no crop to ask for", () => {
    expect(focusTransform("")).toEqual({ limit: true });
  });
});

describe("onError", () => {
  it("falls back to the untransformed upload by default", () => {
    const { container } = render(<CloudinaryImage src={COVER} alt="" />);
    const img = container.querySelector("img");
    fireEvent.error(img);
    expect(img.getAttribute("src")).toBe(COVER);
  });

  it("is REPLACED by a caller's own handler", () => {
    const onError = jest.fn();
    const { container } = render(<CloudinaryImage src={COVER} alt="" onError={onError} />);
    const img = container.querySelector("img");
    const before = img.getAttribute("src");
    fireEvent.error(img);
    expect(onError).toHaveBeenCalledTimes(1);
    expect(img.getAttribute("src")).toBe(before);
  });
});
