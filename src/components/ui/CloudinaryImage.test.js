import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react";
import CloudinaryImage from "./CloudinaryImage";
import FocusImage from "./FocusImage";
import { focusTransform } from "../../hooks/useFocusImage";
import { PLACEHOLDER_IMG } from "../../utils/helpers";
import { GROUND_WAIT, forgetGrounds } from "../../utils/pictureGround";

// Framing lives on the wrapper's attributes and its aria-hidden bands, which no
// role or text query reaches; the measurements are faked onto the nodes.
/* eslint-disable testing-library/no-node-access, testing-library/no-container */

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

// -----------------------------------------------------------------------------
// The browser side of framing, with the measurements jsdom does not make faked
// onto the nodes: a picture's natural size, whether its file has arrived, the
// frame's box and the frame's `--sf-picture-align`.
// -----------------------------------------------------------------------------

const fake = (node, values) =>
  Object.entries(values).forEach(([key, value]) =>
    Object.defineProperty(node, key, { value, configurable: true })
  );

describe("never leaves a picture invisible", () => {
  it("gives a link holding only spaces the placeholder, like an empty one", () => {
    // A photograph used to ask for no file at all here, and wait for ever for
    // a load or an error, held invisible.
    const { container: photo } = render(<FocusImage src="   " />);
    expect(photo.querySelector("img").getAttribute("src")).toBe(PLACEHOLDER_IMG);
    const { container: product } = render(<CloudinaryImage src="  " alt="" />);
    expect(product.querySelector("img").getAttribute("src")).toBe(PLACEHOLDER_IMG);
  });

  it("trims a typed link before using it", () => {
    const { container } = render(<CloudinaryImage src={`  ${COVER}\n`} alt="" />);
    expect(container.querySelector("img").getAttribute("src")).toMatch(
      /^https:\/\/res\.cloudinary\.com\/.*01-lamikaa-face-mist-hero\.webp$/
    );
  });

  it("shows a loaded picture with no size of its own contained", () => {
    // An SVG drawn only to a viewBox, which some browsers report as 0x0.
    const { container } = render(<CloudinaryImage src={COVER} alt="" plate />);
    const { wrap, img } = parts(container);
    fake(img, { complete: true, naturalWidth: 0, naturalHeight: 0 });
    fireEvent.load(img);
    expect(wrap.getAttribute("data-fit")).toBe("contain");
    expect(wrap.hasAttribute("data-extend")).toBe(false);
  });
});

describe("keeps a whole picture's placement and bands current", () => {
  let align;
  const realStyle = window.getComputedStyle;
  beforeEach(() => {
    align = "0.5";
    jest.spyOn(window, "getComputedStyle").mockImplementation((node) => {
      const style = realStyle(node);
      return {
        ...style,
        getPropertyValue: (name) =>
          name === "--sf-picture-align" ? align : style.getPropertyValue(name),
      };
    });
  });
  afterEach(() => jest.restoreAllMocks());

  // A square picture in a 400x100 band: shown whole, its edges continued.
  const loadSquareInBand = () => {
    const view = render(<CloudinaryImage src={COVER} alt="" fill />);
    const { wrap, img, bands } = parts(view.container);
    fake(wrap, { clientWidth: 400, clientHeight: 100 });
    fake(img, { complete: true, naturalWidth: 1000, naturalHeight: 1000, currentSrc: COVER });
    fireEvent.load(img);
    return { wrap, img, bands };
  };

  it("moves it when --sf-picture-align changes and the frame does not", () => {
    const { wrap, img } = loadSquareInBand();
    expect(wrap.getAttribute("data-fit")).toBe("contain");
    expect(img.style.objectPosition).toBe(""); // centred, the default
    // A media query sends it to the end; the window resizes, the band does not.
    align = "1";
    fireEvent(window, new Event("resize"));
    expect(img.style.objectPosition).toBe("100% 50%");
    // Nothing changed: nothing is re-framed.
    img.style.objectPosition = "untouched";
    fireEvent(window, new Event("resize"));
    expect(img.style.objectPosition).toBe("untouched");
  });

  it("re-frames the picture still on screen while a new file loads", () => {
    const { wrap, img, bands } = loadSquareInBand();
    const before = bands[1].style.width;
    expect(before).not.toBe("");
    // The frame widens and a new file is asked for: the browser keeps painting
    // the last one, but reports no size for it meanwhile.
    fake(wrap, { clientWidth: 600, clientHeight: 100 });
    fake(img, { complete: false, naturalWidth: 0, naturalHeight: 0, currentSrc: "" });
    align = "0";
    fireEvent(window, new Event("resize"));
    expect(wrap.getAttribute("data-fit")).toBe("contain");
    expect(img.style.objectPosition).toBe("0% 50%");
    // The last file's edges, laid out for the wider frame: all the room is
    // after the picture now, so the first band is gone and the second wider.
    expect(bands[0].style.width).toBe("");
    expect(bands[1].style.filter).toMatch(/^blur\(/);
    expect(parseFloat(bands[1].style.width)).toBeGreaterThan(parseFloat(before));
  });
});

describe("fits a product picture to its frame by the trim it would take", () => {
  // The ground probe (utils/pictureGround.js), answered the way Cloudinary
  // would: at the size the trimmed 64px probe arrives at — or not yet, until a
  // test calls `arrive`.
  const RealImage = global.Image;
  let probes;
  let answer;
  let waiting;
  class ProbeImage {
    set src(url) {
      probes.push(url);
      this.arrive = (size) => {
        [this.naturalWidth, this.naturalHeight] = size;
        this.onload?.();
      };
      if (answer) Promise.resolve().then(() => this.arrive(answer));
      else waiting.push(this);
    }
  }
  beforeEach(() => {
    forgetGrounds();
    probes = [];
    waiting = [];
    answer = null;
    global.Image = ProbeImage;
  });
  afterEach(() => {
    global.Image = RealImage;
    jest.useRealTimers();
  });

  const load = (element, frame, picture) => {
    const { container } = render(element);
    const { wrap, img } = parts(container);
    fake(wrap, { clientWidth: frame[0], clientHeight: frame[1] });
    fake(img, {
      complete: true,
      naturalWidth: picture[0],
      naturalHeight: picture[1],
      currentSrc: COVER,
    });
    fireEvent.load(img);
    return wrap;
  };

  it("fills the product page stage with a square photograph: a tenth off each side, no bands", async () => {
    // The stage measures a hair under 4:5 inside its keyline. A square used to
    // be shown whole here, its top and foot stretched into bands above and
    // below it. A full-bleed photograph has nothing for the probe to trim.
    answer = [64, 64];
    const wrap = load(<CloudinaryImage src={COVER} alt="" fill />, [587, 734], [900, 900]);
    // Held, invisible, until the picture's ground is known.
    expect(wrap.hasAttribute("data-fit")).toBe(false);
    expect(probes).toEqual([expect.stringContaining("/upload/w_64,h_64,c_scale/e_trim/")]);
    await waitFor(() => expect(wrap.getAttribute("data-fit")).toBe("cover"));
    expect(wrap.hasAttribute("data-extend")).toBe(false);
  });

  it("keeps a square on a plain ground whole there, its ground continued above and below", async () => {
    answer = [53, 39]; // the soap bar, lying across white
    const wrap = load(<CloudinaryImage src={COVER} alt="" fill />, [587, 734], [1254, 1254]);
    await waitFor(() => expect(wrap.getAttribute("data-fit")).toBe("contain"));
    expect(wrap.getAttribute("data-extend")).toBe("y");
  });

  it("asks nothing when the shapes settle the fit", () => {
    const fills = load(<CloudinaryImage src={COVER} alt="" fill />, [400, 500], [1086, 1448]);
    expect(fills.getAttribute("data-fit")).toBe("cover");
    // Still whole in a square thumbnail, its sides continued.
    const whole = load(<CloudinaryImage src={COVER} alt="" fill />, [54, 54], [640, 853]);
    expect(whole.getAttribute("data-fit")).toBe("contain");
    expect(whole.getAttribute("data-extend")).toBe("x");
    expect(probes).toEqual([]);
  });

  it("fills a plain link's square at once: there is no probe to ask for", () => {
    const wrap = load(
      <CloudinaryImage src="https://example.com/soap.jpg" alt="" fill />,
      [587, 734],
      [900, 900]
    );
    expect(wrap.getAttribute("data-fit")).toBe("cover");
    expect(probes).toEqual([]);
  });

  it("fills when the answer is slow, and re-frames when it lands", async () => {
    jest.useFakeTimers();
    const wrap = load(<CloudinaryImage src={COVER} alt="" fill />, [587, 734], [1254, 1254]);
    expect(wrap.hasAttribute("data-fit")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(GROUND_WAIT - 1);
    });
    expect(wrap.hasAttribute("data-fit")).toBe(false);
    act(() => {
      jest.advanceTimersByTime(1);
    });
    expect(wrap.getAttribute("data-fit")).toBe("cover");
    // Late, a plain ground after all: the picture is shown whole.
    jest.useRealTimers();
    waiting[0].arrive([53, 39]);
    await waitFor(() => expect(wrap.getAttribute("data-fit")).toBe("contain"));
    expect(probes).toHaveLength(1);
  });

  it("takes a caller's side tolerance", () => {
    const wrap = load(
      <CloudinaryImage src={COVER} alt="" fill sideTolerance={0.1} />,
      [587, 734],
      [900, 900]
    );
    expect(wrap.getAttribute("data-fit")).toBe("contain");
    expect(wrap.getAttribute("data-extend")).toBe("y");
    expect(probes).toEqual([]);
  });
});
