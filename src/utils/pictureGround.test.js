import {
  PLAIN_GROUND,
  PROBE,
  askGround,
  forgetGrounds,
  groundOf,
  groundProbe,
  knownGround,
} from "./pictureGround";

// =============================================================================
// pictureGround — does a picture stand on a plain ground, or run to its edges?
// =============================================================================
// The sizes below are the ones Cloudinary's trimmed 64px probe arrived at for
// the catalogue's real pictures (December 2026): the live gallery's squares,
// every one on a white sweep or a cream card margin, and db.json's full-bleed
// photographs.
// =============================================================================

const UPLOAD = "https://res.cloudinary.com/v8vrixwq/image/upload";
const SOAP = `${UPLOAD}/v1796652217/02-lamikaa-goat-milk-soap-bar-only.webp`;

describe("groundProbe", () => {
  it("squeezes the upload to PROBE px square, then trims its plain border", () => {
    expect(PROBE).toBe(64);
    expect(groundProbe(SOAP)).toBe(
      `${UPLOAD}/w_64,h_64,c_scale/e_trim/f_auto,q_auto/v1796652217/02-lamikaa-goat-milk-soap-bar-only.webp`
    );
  });

  it("has nothing to ask about a link Cloudinary does not serve", () => {
    expect(groundProbe("https://example.com/soap.jpg")).toBe("");
    expect(groundProbe("")).toBe("");
    expect(groundProbe(undefined)).toBe("");
  });

  it("leaves a picture shown with a source crop to the shapes", () => {
    expect(groundProbe(SOAP, { x: 10, y: 0, w: 900, h: 900 })).toBe("");
    // A crop with no size is no crop.
    expect(groundProbe(SOAP, {})).toBe(groundProbe(SOAP));
  });
});

describe("groundOf", () => {
  it.each([
    ["the soap bar lying across white", 53, 39],
    ["a bottle standing on white", 16, 54],
    ["the largest card left on its cream margin", 54, 52],
  ])("calls %s a plain ground", (_, width, height) => {
    expect(groundOf(width, height)).toBe("plain");
  });

  it.each([
    ["a full-bleed photograph", 64, 64],
    ["one with a dark corner's rows trimmed", 64, 60],
    ["one with a column trimmed", 62, 64],
  ])("calls %s busy", (_, width, height) => {
    expect(groundOf(width, height)).toBe("busy");
  });

  it("draws the line at PLAIN_GROUND of the probe", () => {
    expect(PLAIN_GROUND).toBe(0.85);
    expect(groundOf(PROBE, 54)).toBe("plain"); // 84.4% left
    expect(groundOf(PROBE, 55)).toBe("busy"); // 85.9% left
  });

  it("knows nothing from a probe with no size", () => {
    expect(groundOf(0, 0)).toBe("unknown");
    expect(groundOf(undefined, 40)).toBe("unknown");
  });
});

describe("askGround", () => {
  const RealImage = global.Image;
  let made;
  let answer;
  // A probe that loads at the size `answer` says, or fails for "error".
  class ProbeImage {
    constructor() {
      made.push(this);
    }

    set src(url) {
      this.url = url;
      Promise.resolve().then(() => {
        if (answer === "error") {
          this.onerror?.();
          return;
        }
        [this.naturalWidth, this.naturalHeight] = answer;
        this.onload?.();
      });
    }
  }

  beforeEach(() => {
    forgetGrounds();
    made = [];
    answer = [53, 39];
    global.Image = ProbeImage;
  });
  afterEach(() => {
    global.Image = RealImage;
  });

  it("asks once however many frames ask, and remembers the answer", async () => {
    const probe = groundProbe(SOAP);
    expect(knownGround(probe)).toBeUndefined();
    await expect(Promise.all([askGround(probe), askGround(probe)])).resolves.toEqual([
      "plain",
      "plain",
    ]);
    expect(made).toHaveLength(1);
    expect(made[0].url).toBe(probe);
    expect(knownGround(probe)).toBe("plain");
    await expect(askGround(probe)).resolves.toBe("plain");
    expect(made).toHaveLength(1);
  });

  it("answers unknown when the probe cannot be had, and does not ask again", async () => {
    answer = "error";
    const probe = groundProbe(SOAP);
    await expect(askGround(probe)).resolves.toBe("unknown");
    expect(knownGround(probe)).toBe("unknown");
    await askGround(probe);
    expect(made).toHaveLength(1);
  });

  it("asks nothing without a probe", async () => {
    await expect(askGround("")).resolves.toBe("unknown");
    expect(made).toHaveLength(0);
  });
});
