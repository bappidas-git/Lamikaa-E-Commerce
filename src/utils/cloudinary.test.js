// `cld()` builds every image URL the store serves, so its chain ORDER is load-
// bearing: Cloudinary applies components left to right, and a trim that lands
// after a pad measures the padded frame instead of the artwork. The two options
// added for the brand lockups (`trim`, `background`) are pinned here alongside
// the invariants the rest of the catalogue already depends on.
import {
  arCondition,
  cld,
  cldVideo,
  cldVideoFrame,
  isCloudinary,
  isCloudinaryVideo,
  originalUpload,
  responsiveImage,
  srcSet,
} from "./cloudinary";
import { PLACEHOLDER_IMG, onImageError, retryOriginalUpload } from "./helpers";

const UPLOAD = "https://res.cloudinary.com/v8vrixwq/image/upload";
const LOGO = `${UPLOAD}/v1789379844/new_logo.png`;

// The transformation components only — everything after `/upload/` bar the
// trailing `v<version>/<file>.png` the chain is applied to.
const chain = (url) => url.split("/upload/")[1].split("/").slice(0, -2);

describe("isCloudinary", () => {
  it("matches an upload URL and nothing else", () => {
    expect(isCloudinary(LOGO)).toBe(true);
    expect(isCloudinary("https://example.com/logo.png")).toBe(false);
    expect(isCloudinary("data:image/png;base64,iVBOR")).toBe(false);
    expect(isCloudinary(undefined)).toBe(false);
  });
});

describe("cld", () => {
  it("returns a non-Cloudinary URL exactly as given", () => {
    const raw = "https://example.com/logo.png";
    expect(cld(raw, { trim: true, w: 400 })).toBe(raw);
  });

  it("always emits f_auto and q_auto", () => {
    expect(cld(LOGO)).toContain("f_auto,q_auto");
  });

  it("puts e_trim FIRST, before the pad that would otherwise measure the bleed", () => {
    const url = cld(LOGO, {
      trim: true,
      ar: "1:1",
      pad: true,
      background: "transparent",
      w: 512,
    });

    expect(chain(url)).toEqual([
      "e_trim",
      "c_pad,ar_1:1,b_transparent",
      "f_auto,q_auto,w_512",
    ]);
  });

  it("takes a numeric trim as a tolerance", () => {
    expect(cld(LOGO, { trim: 20 })).toContain("/e_trim:20/");
  });

  it("omits e_trim entirely when trim is not asked for", () => {
    expect(cld(LOGO, { w: 400 })).not.toContain("e_trim");
  });

  it("still pads on b_auto when no background is named", () => {
    expect(cld(LOGO, { ar: "1:1", pad: true })).toContain("c_pad,ar_1:1,b_auto");
  });

  it("keeps the crop before the aspect step", () => {
    const url = cld(LOGO, {
      crop: { x: 700, y: 10, w: 425, h: 750 },
      ar: "1:1",
      pad: true,
      w: 900,
    });

    expect(chain(url)).toEqual([
      "c_crop,x_700,y_10,w_425,h_750",
      "c_pad,ar_1:1,b_auto",
      "f_auto,q_auto,w_900",
    ]);
  });

  it("carries the trim through every rung of a srcSet", () => {
    const set = srcSet(LOGO, [480, 960], { trim: true });

    expect(set).toBe(
      `${UPLOAD}/e_trim/f_auto,q_auto,w_480/v1789379844/new_logo.png 480w, ` +
        `${UPLOAD}/e_trim/f_auto,q_auto,w_960/v1789379844/new_logo.png 960w`
    );
  });
});

// A PHOTOGRAPH's crop is conditional on the source's own shape, decided by
// Cloudinary from the file (hooks/useFocusImage.js): one URL returns either the
// subject-centred crop or the whole picture, sized for the frame it will be
// contained in.
describe("cld — a conditional crop (`when`)", () => {
  const BAND = `${UPLOAD}/v1796652385/slide.webp`;

  it("wraps the fill in the condition, with the whole picture sized to the frame's box", () => {
    const url = cld(BAND, { ar: "4:1", gravity: "auto", when: "ar_gte_1.3", w: 1440, limit: true });
    expect(chain(url)).toEqual([
      "if_ar_gte_1.3",
      "c_fill,g_auto,ar_4:1",
      // 1440 wide at 4:1 is a 360px-tall box: a square arrives at 360, not 1254.
      "if_else",
      "c_limit,w_1440,h_360",
      "if_end",
      "f_auto,q_auto,w_1440,c_limit",
    ]);
  });

  it("sizes the whole picture per srcset rung", () => {
    const set = srcSet(BAND, [480, 960], { ar: "2:1", gravity: "auto", when: "ar_gte_0.9", limit: true });
    expect(set).toContain("c_limit,w_480,h_240/if_end/f_auto,q_auto,w_480,c_limit/");
    expect(set).toContain("c_limit,w_960,h_480/if_end/f_auto,q_auto,w_960,c_limit/");
  });

  it("is the plain fill without a condition", () => {
    expect(chain(cld(BAND, { ar: "16:10", gravity: "auto", w: 480 }))).toEqual([
      "c_fill,g_auto,ar_16:10",
      "f_auto,q_auto,w_480",
    ]);
  });

  it("strips back to the upload like any other chain", () => {
    const url = cld(BAND, { ar: "4:1", gravity: "auto", when: "ar_gte_1.3", w: 1440 });
    expect(originalUpload(url)).toBe(BAND);
  });
});

describe("arCondition()", () => {
  it("writes a range of source shapes as a Cloudinary condition", () => {
    expect(arCondition({ min: 1.3, max: Infinity })).toBe("ar_gte_1.3");
    expect(arCondition({ min: 0, max: 1.25 })).toBe("ar_lte_1.25");
    expect(arCondition({ min: 0.45, max: 1 / 0.45 })).toBe("ar_gte_0.45_and_ar_lte_2.23");
  });

  it("rounds outward, so a bound never shuts out the shape it came from", () => {
    // 2 x 0.45 is 0.8999999999999999 in float.
    expect(arCondition({ min: 2 * (1 - 0.55) })).toBe("ar_gte_0.9");
    expect(arCondition({ min: 0.726 })).toBe("ar_gte_0.72");
    expect(arCondition({ max: 1.251 })).toBe("ar_lte_1.26");
  });

  it("is empty for a range that admits everything", () => {
    expect(arCondition({ min: 0, max: Infinity })).toBe("");
    expect(arCondition()).toBe("");
  });
});

describe("originalUpload()", () => {
  const RAW = `${UPLOAD}/v1789080365/face_scrub_v3.png`;

  it("strips the whole transformation chain back to the upload", () => {
    expect(originalUpload(cld(RAW, { ar: "1:1", pad: true, w: 480 }))).toBe(RAW);
    expect(originalUpload(cld(RAW, { trim: true, gravity: "center", ar: "4:5", w: 900 }))).toBe(RAW);
  });

  it("returns an untransformed or foreign URL unchanged", () => {
    expect(originalUpload(RAW)).toBe(RAW);
    expect(originalUpload(`${UPLOAD}/face_scrub_v3.png`)).toBe(`${UPLOAD}/face_scrub_v3.png`);
    expect(originalUpload("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
  });
});

describe("onImageError()", () => {
  const RAW = `${UPLOAD}/v1789080365/face_scrub_v3.png`;
  const fail = (img) => onImageError({ currentTarget: img });

  it("retries the original upload, then falls back to the placeholder", () => {
    const img = document.createElement("img");
    img.setAttribute("srcset", `${cld(RAW, { w: 480 })} 480w`);
    img.setAttribute("sizes", "50vw");
    img.src = cld(RAW, { ar: "1:1", pad: true, w: 480 });

    fail(img);
    expect(img.src).toBe(RAW);
    // A srcset would keep overriding `src`, so it has to go.
    expect(img.hasAttribute("srcset")).toBe(false);
    expect(img.hasAttribute("sizes")).toBe(false);

    fail(img);
    expect(img.src).toBe(PLACEHOLDER_IMG);
  });

  it("sends a non-Cloudinary failure straight to the placeholder", () => {
    const img = document.createElement("img");
    img.src = "https://example.com/missing.jpg";
    fail(img);
    expect(img.src).toBe(PLACEHOLDER_IMG);
  });
});

describe("retryOriginalUpload()", () => {
  const RAW = `${UPLOAD}/v1789121532/hero_image_desktop.png`;

  it("swaps a failed derived image to its upload once, then reports nothing left", () => {
    const img = document.createElement("img");
    img.setAttribute("srcset", `${cld(RAW, { w: 1440 })} 1440w`);
    img.src = cld(RAW, { w: 900 });

    expect(retryOriginalUpload(img)).toBe(true);
    expect(img.src).toBe(RAW);
    expect(img.hasAttribute("srcset")).toBe(false);

    // The upload itself failing: no further source, and no loop.
    expect(retryOriginalUpload(img)).toBe(false);
    expect(img.src).toBe(RAW);
  });

  it("has nothing to offer a non-Cloudinary image", () => {
    const img = document.createElement("img");
    img.src = "https://example.com/ground.jpg";
    expect(retryOriginalUpload(img)).toBe(false);
  });
});

describe("responsiveImage()", () => {
  const RAW = `${UPLOAD}/v1789121641/why_black_rice.png`;

  it("delivers a Cloudinary upload as a capped srcset instead of the master", () => {
    const props = responsiveImage(RAW, { sizes: "(min-width: 1025px) 530px, 100vw" });
    expect(props.src).toBe(`${UPLOAD}/f_auto,q_auto,w_900,c_limit/v1789121641/why_black_rice.png`);
    expect(props.srcSet.split(", ")).toHaveLength(7);
    expect(props.srcSet).toContain(`${UPLOAD}/f_auto,q_auto,w_480,c_limit/v1789121641/why_black_rice.png 480w`);
    expect(props.srcSet).toContain(`${UPLOAD}/f_auto,q_auto,w_1920,c_limit/v1789121641/why_black_rice.png 1920w`);
    expect(props.sizes).toBe("(min-width: 1025px) 530px, 100vw");
    // Every candidate recovers to the same upload.
    props.srcSet.split(", ").forEach((candidate) => {
      expect(originalUpload(candidate.split(" ")[0])).toBe(RAW);
    });
  });

  it("defaults to a full-bleed frame", () => {
    expect(responsiveImage(RAW).sizes).toBe("100vw");
  });

  it("passes any other URL through as a bare, trimmed src", () => {
    expect(responsiveImage(" https://example.com/a.jpg ")).toEqual({ src: "https://example.com/a.jpg" });
    expect(responsiveImage("")).toEqual({ src: "" });
    expect(responsiveImage(undefined)).toEqual({ src: "" });
  });
});

// =============================================================================
// Video — the hero's background film
// =============================================================================
// The same delivery rule as an image, with a film's own chain: silent, at
// automatic quality, capped on its longer side. Measured on Cloudinary's demo
// clip, that is 27.9 MB as uploaded down to 3.6 MB for a desktop and 1.8 MB for
// a phone — which is why a raw upload must never reach the hero.
const VIDEO = "https://res.cloudinary.com/v8vrixwq/video/upload/v1789/hero/loop.mp4";
const VIDEO_UPLOAD = "https://res.cloudinary.com/v8vrixwq/video/upload";

describe("isCloudinaryVideo", () => {
  it("matches a video upload URL, and the image matcher never takes one", () => {
    expect(isCloudinaryVideo(VIDEO)).toBe(true);
    expect(isCloudinary(VIDEO)).toBe(false);
    expect(isCloudinaryVideo(LOGO)).toBe(false);
    expect(isCloudinaryVideo("https://cdn.example.com/loop.mp4")).toBe(false);
    expect(isCloudinaryVideo(undefined)).toBe(false);
  });
});

describe("cldVideo", () => {
  it("delivers the film silent, at automatic quality, capped on its longer side", () => {
    expect(cldVideo(VIDEO, { size: 1920 })).toBe(
      `${VIDEO_UPLOAD}/ac_none,q_auto,w_1920,h_1920,c_limit/v1789/hero/loop.mp4`
    );
    expect(cldVideo(VIDEO)).toBe(`${VIDEO_UPLOAD}/ac_none,q_auto/v1789/hero/loop.mp4`);
  });

  it("never asks for f_auto — the container stays the one uploaded", () => {
    expect(cldVideo(VIDEO, { size: 1280 })).not.toContain("f_auto");
  });

  it("returns anything that is not a Cloudinary video exactly as given", () => {
    const file = "https://cdn.example.com/loop.mp4";
    expect(cldVideo(file, { size: 1920 })).toBe(file);
    expect(cldVideo(LOGO, { size: 1920 })).toBe(LOGO);
    expect(cldVideo("", { size: 1920 })).toBe("");
  });
});

describe("cldVideoFrame", () => {
  it("names a still of the film as a JPEG, under the same ceiling", () => {
    expect(cldVideoFrame(VIDEO, { size: 1920 })).toBe(
      `${VIDEO_UPLOAD}/q_auto,w_1920,h_1920,c_limit/v1789/hero/loop.jpg`
    );
  });

  it("adds an extension to a public id with none, and keeps a query on the end", () => {
    expect(cldVideoFrame(`${VIDEO_UPLOAD}/v1/loop`)).toBe(`${VIDEO_UPLOAD}/q_auto/v1/loop.jpg`);
    expect(cldVideoFrame(`${VIDEO_UPLOAD}/v1/loop.mov?_a=BAMAJqAA0`)).toBe(
      `${VIDEO_UPLOAD}/q_auto/v1/loop.jpg?_a=BAMAJqAA0`
    );
  });

  it("has no frame to offer for any other link", () => {
    expect(cldVideoFrame("https://cdn.example.com/loop.mp4", { size: 900 })).toBe("");
    expect(cldVideoFrame(LOGO)).toBe("");
    expect(cldVideoFrame(undefined)).toBe("");
  });
});
