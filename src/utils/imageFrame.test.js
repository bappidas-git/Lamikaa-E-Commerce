import {
  FRAME_TOLERANCE,
  SIDE_TOLERANCE,
  PRODUCT_FRAME,
  EDGE,
  ratioOf,
  coverLoss,
  chooseFit,
  groundMatters,
  extensionBands,
  objectPosition,
  frameLayout,
  FOCUS_MAX_LOSS,
  COMPOSED,
  parseRatio,
  cropRange,
  canCrop,
  focusLayout,
  snapRatio,
} from "./imageFrame";

// =============================================================================
// imageFrame — the one rule for how any picture meets any frame
// =============================================================================
// The shapes below are the catalogue's real ones, measured on the live media:
// every product cover is 1086x1448 (3:4), the bottle-only shots 1254x1254, the
// gallery squares 2000x2000, the ritual photographs 1122x1402 (4:5), the about
// banners 16:9. The bug this rule ends is one cover looking right in the hero
// (a 4:5 frame), zoomed on its own page and banded in every menu — so the cases
// that matter most are a 3:4 cover in a 4:5 frame and in a square one, and a
// square picture (a gallery shot, every cover in db.json) in a 4:5 frame — which
// fills when it runs to its edges and stays whole on a plain ground.
// =============================================================================

const COVER = 1086 / 1448; // 3:4
const SQUARE = 1;
const RITUAL = 1122 / 1402; // ~4:5
const BANNER = 16 / 9;
const FOUR_FIVE = 4 / 5;

describe("ratioOf", () => {
  it("is width over height", () => {
    expect(ratioOf(1086, 1448)).toBeCloseTo(0.75);
    expect(ratioOf("1600", "900")).toBeCloseTo(16 / 9);
  });

  it("is 0 for anything that is not two positive sizes", () => {
    expect(ratioOf(0, 100)).toBe(0);
    expect(ratioOf(100, 0)).toBe(0);
    expect(ratioOf(undefined, 100)).toBe(0);
    expect(ratioOf(NaN, 1)).toBe(0);
    expect(ratioOf(-4, 5)).toBe(0);
  });
});

describe("coverLoss", () => {
  it("is nothing when the shapes match", () => {
    expect(coverLoss(FOUR_FIVE, FOUR_FIVE)).toBe(0);
  });

  it("is 6.25% for a 3:4 cover in a 4:5 frame — the hero's card", () => {
    expect(coverLoss(COVER, FOUR_FIVE)).toBeCloseTo(0.0625);
  });

  it("is 25% for the same cover in a square — the sliced pump", () => {
    expect(coverLoss(COVER, SQUARE)).toBeCloseTo(0.25);
  });

  it("is symmetric: wide in tall costs what tall in wide does", () => {
    expect(coverLoss(BANNER, SQUARE)).toBeCloseTo(coverLoss(SQUARE, BANNER));
  });

  it("is 0 when a shape is unknown", () => {
    expect(coverLoss(0, 1)).toBe(0);
    expect(coverLoss(1, undefined)).toBe(0);
  });
});

describe("chooseFit", () => {
  it("fills a 4:5 frame with a 3:4 cover — edge to edge, 3% off top and foot", () => {
    expect(chooseFit(COVER, FOUR_FIVE)).toBe("cover");
  });

  it("fills a 4:5 frame with a 4:5 ritual photograph", () => {
    expect(chooseFit(RITUAL, FOUR_FIVE)).toBe("cover");
  });

  it("shows a 3:4 cover WHOLE in a square, rather than cutting an eighth off each end", () => {
    expect(chooseFit(COVER, SQUARE)).toBe("contain");
  });

  it("fills a 4:5 frame with a square shot — a tenth off each side, no banded smear", () => {
    expect(chooseFit(SQUARE, FOUR_FIVE)).toBe("cover");
  });

  it("fills the 4:5 plates as the browser measures them, a hair narrow inside their keyline", () => {
    // Measured on the storefront: a product card in the offers grid on a phone,
    // a related card, a shop card, the hero's card and the product page stage.
    [
      [137, 172],
      [212, 266],
      [444, 556],
      [558, 698],
      [587, 734],
    ].forEach(([w, h]) => {
      expect(w / h).toBeLessThan(FOUR_FIVE);
      expect(chooseFit(SQUARE, w / h)).toBe("cover");
    });
  });

  it("still shows a 3:4 cover whole in the square thumbnails, at every size they are drawn", () => {
    // 310 is the hero's card on a phone.
    [
      [38, 38],
      [54, 54],
      [70, 70],
      [310, 310],
    ].forEach(([w, h]) => {
      expect(chooseFit(COVER, w / h)).toBe("contain");
      // ... and as Cloudinary delivers it at a srcset rung (640 wide: 640x853).
      expect(chooseFit(640 / 853, w / h)).toBe("contain");
    });
  });

  it("cuts a portrait's top and foot no deeper than before: the pump lives there", () => {
    // The sides of a picture may lose a tenth each; its ends only 5%. A 4:5 or
    // a 2:3 portrait would lose 10% and 8% off each end, so it is shown whole.
    expect(chooseFit(RITUAL, SQUARE)).toBe("contain");
    expect(chooseFit(2 / 3, FOUR_FIVE)).toBe("contain");
    // The same loss, taken off the sides of a landscape, fills.
    expect(chooseFit(5 / 4, SQUARE)).toBe("cover");
  });

  it("shows a banner whole in a square, and in the product frame", () => {
    expect(chooseFit(BANNER, SQUARE)).toBe("contain");
    expect(chooseFit(BANNER, FOUR_FIVE)).toBe("contain");
  });

  it("fills at exactly the tolerance off the top and foot, and not a hair past it", () => {
    const frame = 1;
    const atTolerance = frame * (1 - FRAME_TOLERANCE);
    expect(chooseFit(atTolerance, frame)).toBe("cover");
    expect(chooseFit(atTolerance - 0.001, frame)).toBe("contain");
  });

  it("fills at exactly the tolerance off the sides, and not a hair past it", () => {
    const frame = 1;
    const atTolerance = frame / (1 - SIDE_TOLERANCE);
    expect(coverLoss(atTolerance, frame)).toBeCloseTo(SIDE_TOLERANCE);
    expect(chooseFit(atTolerance, frame)).toBe("cover");
    expect(chooseFit(atTolerance + 0.001, frame)).toBe("contain");
  });

  it("takes a caller's tolerances, one for the ends and one for the sides", () => {
    expect(chooseFit(COVER, SQUARE, 0.3)).toBe("cover");
    expect(chooseFit(COVER, FOUR_FIVE, 0)).toBe("contain");
    // A square in 4:5 is trimmed at its sides, so only the side tolerance counts.
    expect(chooseFit(SQUARE, FOUR_FIVE, 0)).toBe("cover");
    expect(chooseFit(SQUARE, FOUR_FIVE, FRAME_TOLERANCE, 0.1)).toBe("contain");
  });

  it("shows a picture of unknown shape whole — never cuts what it cannot measure", () => {
    expect(chooseFit(0, SQUARE)).toBe("contain");
    expect(chooseFit(COVER, 0)).toBe("contain");
  });
});

describe("groundMatters", () => {
  const at = (naturalWidth, naturalHeight, frameWidth, frameHeight, tolerances = {}) =>
    groundMatters({ naturalWidth, naturalHeight, frameWidth, frameHeight, ...tolerances });

  it("is true for a square in the 4:5 plates, as the browser measures them", () => {
    [
      [137, 172],
      [212, 266],
      [444, 556],
      [558, 698],
      [587, 734],
    ].forEach(([w, h]) => expect(at(2000, 2000, w, h)).toBe(true));
  });

  it("is false wherever the shapes settle the fit by themselves", () => {
    expect(at(1086, 1448, 400, 500)).toBe(false); // 3:4 in 4:5: fills
    expect(at(1086, 1448, 54, 54)).toBe(false); // 3:4 in a square: whole
    expect(at(1050, 1250, 400, 500)).toBe(false); // under a tenth off the sides: fills
    expect(at(1920, 1080, 400, 500)).toBe(false); // a banner: whole
    expect(at(2000, 2000, 54, 54)).toBe(false); // a square in a square
  });

  it("covers exactly the side trims past the ends' tolerance and within the sides'", () => {
    const wide = (ratio) =>
      groundMatters({ naturalWidth: ratio, naturalHeight: 1, frameWidth: 4, frameHeight: 5 });
    const atEnds = FOUR_FIVE / (1 - FRAME_TOLERANCE);
    const atSides = FOUR_FIVE / (1 - SIDE_TOLERANCE);
    expect(wide(atEnds)).toBe(false);
    expect(wide(atEnds + 0.001)).toBe(true);
    expect(wide(atSides)).toBe(true);
    expect(wide(atSides + 0.001)).toBe(false);
  });

  it("follows a caller's tolerances", () => {
    // Held to a tenth off the sides, a square is shown whole: no fill to protect.
    expect(at(2000, 2000, 400, 500, { sideTolerance: 0.1 })).toBe(false);
    // Allowed a quarter off its ends, a fifth off its sides needs no asking.
    expect(at(2000, 2000, 400, 500, { tolerance: 0.25 })).toBe(false);
  });

  it("is false for a frame or a picture with no size", () => {
    expect(at(0, 0, 400, 500)).toBe(false);
    expect(at(2000, 2000, 0, 0)).toBe(false);
  });
});

describe("PRODUCT_FRAME", () => {
  it("is 4:5, and the catalogue's 3:4 covers and square gallery pictures fill it", () => {
    expect(PRODUCT_FRAME).toBe("4 / 5");
    const [w, h] = PRODUCT_FRAME.split("/").map(Number);
    expect(chooseFit(COVER, w / h)).toBe("cover");
    expect(chooseFit(SQUARE, w / h)).toBe("cover");
  });
});

describe("extensionBands", () => {
  it("draws nothing when the picture already meets the frame", () => {
    expect(extensionBands({ frameWidth: 400, frameHeight: 500, pictureRatio: FOUR_FIVE })).toBe(
      null
    );
  });

  it("draws nothing for an unmeasured frame or picture", () => {
    expect(extensionBands({ frameWidth: 0, frameHeight: 500, pictureRatio: 1 })).toBe(null);
    expect(extensionBands({ frameWidth: 400, frameHeight: 0, pictureRatio: 1 })).toBe(null);
    expect(extensionBands({ frameWidth: 400, frameHeight: 500, pictureRatio: 0 })).toBe(null);
  });

  it("puts bands LEFT and RIGHT of a picture narrower than its frame", () => {
    // A 3:4 cover in a 400px square: the picture is 300 wide, 50px each side.
    const bands = extensionBands({ frameWidth: 400, frameHeight: 400, pictureRatio: COVER });
    expect(bands.axis).toBe("x");
    expect(bands.a.left).toBeLessThan(0);
    expect(bands.b.right).toBeLessThan(0);
    // Anchored to the band's outer side: the level layer, then the fill.
    const bleed = -bands.a.top;
    expect(bands.a.backgroundPosition).toBe(`left ${bleed}px, left center`);
    expect(bands.b.backgroundPosition).toBe(`right ${bleed}px, right center`);
  });

  it("puts bands ABOVE and BELOW a picture wider than its frame", () => {
    const bands = extensionBands({ frameWidth: 400, frameHeight: 500, pictureRatio: SQUARE });
    expect(bands.axis).toBe("y");
    expect(bands.a.top).toBeLessThan(0);
    expect(bands.b.bottom).toBeLessThan(0);
    const bleed = -bands.a.left;
    expect(bands.a.backgroundPosition).toBe(`${bleed}px top, center top`);
    expect(bands.b.backgroundPosition).toBe(`${bleed}px bottom, center bottom`);
  });

  it("covers the whole band, tucks under the picture and runs past the frame", () => {
    const frameWidth = 400;
    const frameHeight = 400;
    const bands = extensionBands({ frameWidth, frameHeight, pictureRatio: COVER });
    const pictureWidth = frameHeight * COVER; // 300
    const band = (frameWidth - pictureWidth) / 2; // 50
    const { blur } = bands;
    // Starts past the frame's left edge, ends under the picture.
    const start = bands.a.left;
    const end = start + bands.a.width;
    expect(start).toBeLessThanOrEqual(-blur * 2);
    expect(end).toBeGreaterThanOrEqual(band + blur * 2 - 0.01);
    // Taller than the frame, so its top and foot never fade inside it either.
    expect(bands.a.top).toBeLessThan(0);
    expect(bands.a.height).toBeGreaterThan(frameHeight);
  });

  it("stretches exactly the outermost EDGE px of the picture across the band", () => {
    const frameWidth = 400;
    const frameHeight = 400;
    const bands = extensionBands({ frameWidth, frameHeight, pictureRatio: COVER });
    const pictureWidth = frameHeight * COVER;
    const [bgWidth] = bands.a.backgroundSize.split(" ").map(parseFloat);
    // background width / picture width = the stretch; EDGE px * stretch = span.
    const stretch = bgWidth / pictureWidth;
    expect(EDGE * stretch).toBeCloseTo(bands.a.width, 0);
  });

  it("keeps the band level with the picture, row for row", () => {
    const layers = (band) => {
      const sizes = band.backgroundSize.split(", ").map((s) => s.split(" ").map(parseFloat));
      const positions = band.backgroundPosition.split(", ");
      return { sizes, positions };
    };

    // A 3:4 cover in a 400px square: bands left and right. The top layer is
    // the picture at its rendered height, starting where the frame starts (the
    // band itself starts `bleed` above it), so each row of the band continues
    // the same row of the picture. The layer beneath fills the band's whole
    // height; both stretch the same EDGE px across it.
    const x = extensionBands({ frameWidth: 400, frameHeight: 400, pictureRatio: COVER }).a;
    const { sizes: sx, positions: px } = layers(x);
    expect(sx[0][1]).toBe(400);
    expect(parseFloat(px[0].split(" ")[1]) + x.top).toBe(0);
    expect(sx[1][1]).toBe(x.height);
    expect(sx[1][0]).toBe(sx[0][0]);

    // A square in a 400x500 frame: bands above and below, column for column.
    const y = extensionBands({ frameWidth: 400, frameHeight: 500, pictureRatio: SQUARE }).a;
    const { sizes: sy, positions: py } = layers(y);
    expect(sy[0][0]).toBe(400);
    expect(parseFloat(py[0]) + y.left).toBe(0);
    expect(sy[1][0]).toBe(y.width);
    expect(sy[1][1]).toBe(sy[0][1]);
  });

  it("softens in proportion to the frame, within bounds", () => {
    const small = extensionBands({ frameWidth: 40, frameHeight: 40, pictureRatio: COVER });
    const large = extensionBands({ frameWidth: 600, frameHeight: 750, pictureRatio: SQUARE });
    const huge = extensionBands({ frameWidth: 3000, frameHeight: 3000, pictureRatio: COVER });
    expect(small.blur).toBe(3);
    expect(large.blur).toBeGreaterThan(small.blur);
    expect(huge.blur).toBe(18);
  });
});

describe("frameLayout", () => {
  it("fills with no bands when the fill is within tolerance", () => {
    expect(
      frameLayout({ naturalWidth: 1086, naturalHeight: 1448, frameWidth: 400, frameHeight: 500 })
    ).toEqual({ fit: "cover", bands: null, position: "" });
  });

  it("fills the product page stage with a square picture, with no bands", () => {
    // The Face Wash's 2000x2000 cover on its own page: it used to be shown
    // whole, with its top and foot stretched into brown bands above and below.
    expect(
      frameLayout({ naturalWidth: 2000, naturalHeight: 2000, frameWidth: 587, frameHeight: 734 })
    ).toEqual({ fit: "cover", bands: null, position: "" });
  });

  it("fills it with a square that runs to its edges, or whose ground is not known", () => {
    ["busy", "unknown", undefined].forEach((ground) =>
      expect(
        frameLayout({
          naturalWidth: 2000,
          naturalHeight: 2000,
          frameWidth: 587,
          frameHeight: 734,
          ground,
        })
      ).toEqual({ fit: "cover", bands: null, position: "" })
    );
  });

  it("keeps a square on a plain ground whole there, its ground continued above and below", () => {
    // The live goat milk soap, a bar lying across a white 1254x1254: filled,
    // both its ends would go.
    const layout = frameLayout({
      naturalWidth: 1254,
      naturalHeight: 1254,
      frameWidth: 587,
      frameHeight: 734,
      ground: "plain",
    });
    expect(layout.fit).toBe("contain");
    expect(layout.bands.axis).toBe("y");
    expect(layout.position).toBe("");
  });

  it("lets the ground decide nothing else", () => {
    const fitOf = (naturalWidth, naturalHeight, frameWidth, frameHeight, ground) =>
      frameLayout({ naturalWidth, naturalHeight, frameWidth, frameHeight, ground }).fit;
    // A 3:4 cover fills a 4:5 frame on a plain ground (6.25% off its ends)...
    expect(fitOf(1086, 1448, 400, 500, "plain")).toBe("cover");
    // ...a picture under a tenth wider than its frame fills on one...
    expect(fitOf(1050, 1250, 400, 500, "plain")).toBe("cover");
    // ...and a 3:4 cover is shown whole in a square however busy its edges.
    expect(fitOf(1086, 1448, 54, 54, "busy")).toBe("contain");
  });

  it("contains and extends when it is not", () => {
    const layout = frameLayout({
      naturalWidth: 1086,
      naturalHeight: 1448,
      frameWidth: 56,
      frameHeight: 56,
    });
    expect(layout.fit).toBe("contain");
    expect(layout.bands.axis).toBe("x");
  });

  it("can be asked not to extend", () => {
    expect(
      frameLayout({
        naturalWidth: 1086,
        naturalHeight: 1448,
        frameWidth: 400,
        frameHeight: 400,
        extend: false,
      })
    ).toEqual({ fit: "contain", bands: null, position: "" });
  });

  it("waits for a frame with a size before judging", () => {
    expect(
      frameLayout({ naturalWidth: 1086, naturalHeight: 1448, frameWidth: 0, frameHeight: 0 })
    ).toEqual({ fit: "contain", bands: null, position: "" });
  });

  it("puts a whole picture where the frame asks, and says so for object-position", () => {
    const layout = frameLayout({
      naturalWidth: 1000,
      naturalHeight: 1000,
      frameWidth: 1300,
      frameHeight: 325,
      align: 1,
    });
    expect(layout.fit).toBe("contain");
    expect(layout.position).toBe("100% 50%");
    // Pushed against the right edge: all the spare room is on the left.
    expect(layout.bands.a).not.toBe(null);
    expect(layout.bands.b).toBe(null);
  });
});

describe("extensionBands — align", () => {
  // A square picture in a 1300x325 band: 325 wide, 975px of spare room.
  const square = (align) =>
    extensionBands({ frameWidth: 1300, frameHeight: 325, pictureRatio: SQUARE, align });

  it("splits the room evenly by default", () => {
    const bands = square(undefined);
    expect(bands.a.width).toBe(bands.b.width);
  });

  it("gives all the room to the start when the picture sits at the end", () => {
    const centred = square(0.5);
    const end = square(1);
    expect(end.b).toBe(null);
    // The same blur, so the only difference is the room: twice the band, plus
    // the same tuck and bleed.
    expect(end.a.width).toBeCloseTo(centred.a.width + 975 / 2, 1);
    expect(end.a.left).toBe(centred.a.left);
  });

  it("mirrors that for the start, and on the other axis", () => {
    expect(square(0).a).toBe(null);
    const tall = extensionBands({ frameWidth: 300, frameHeight: 900, pictureRatio: SQUARE, align: 0 });
    expect(tall.axis).toBe("y");
    expect(tall.a).toBe(null);
    expect(tall.b.bottom).toBeLessThan(0);
  });

  it("treats an unreadable align as the centre and clamps the rest", () => {
    expect(square("nonsense")).toEqual(square(0.5));
    expect(square(7)).toEqual(square(1));
  });
});

describe("objectPosition", () => {
  it("is empty for the centre, which is the browser's own default", () => {
    expect(objectPosition(1, 4, 0.5)).toBe("");
    expect(objectPosition(1, 4)).toBe("");
  });

  it("moves along the axis that has room", () => {
    expect(objectPosition(1, 4, 1)).toBe("100% 50%");
    expect(objectPosition(4, 1, 0)).toBe("50% 0%");
  });
});

// ---- Photographs ------------------------------------------------------------
// The live editorial pictures: the ritual photographs (4:5), the About and Why
// bands (3:2 landscapes), and the category banners — which are SQUARE product
// slides with a headline and labelled ingredients, the case that made a 4:1
// letterbox print a strip of giant type.

describe("parseRatio", () => {
  it("reads an ar_ value", () => {
    expect(parseRatio("16:10")).toBeCloseTo(1.6);
    expect(parseRatio("4:1")).toBe(4);
    expect(parseRatio("")).toBe(0);
    expect(parseRatio(undefined)).toBe(0);
    expect(parseRatio("4:0")).toBe(0);
  });
});

describe("cropRange / canCrop", () => {
  it("keeps the documented constants", () => {
    expect(FOCUS_MAX_LOSS).toBe(0.55);
    expect(COMPOSED).toBe(1.3);
  });

  it("lets a letterbox crop a landscape photograph, however much it loses", () => {
    // 3:2 into 4:1 keeps 37.5% of the height — what a letterbox is for.
    expect(canCrop(1.5, 4)).toBe(true);
    expect(canCrop(BANNER, 4)).toBe(true);
    expect(canCrop(BANNER, 5.9)).toBe(true);
  });

  it("refuses to cut a square slide or a portrait into a 4:1 letterbox", () => {
    expect(canCrop(SQUARE, 4)).toBe(false);
    expect(canCrop(RITUAL, 4)).toBe(false);
    expect(cropRange(4)).toEqual({ min: COMPOSED, max: Infinity });
  });

  it("lets a 2:1 phone band crop a square (half survives) but not a portrait", () => {
    expect(canCrop(SQUARE, 2)).toBe(true);
    expect(canCrop(RITUAL, 2)).toBe(false);
  });

  it("lets a 16:10 card crop a 4:5 portrait around its subject", () => {
    expect(canCrop(RITUAL, 1.6)).toBe(true);
    expect(canCrop(2 / 3, 1.6)).toBe(false);
  });

  it("mirrors the rule for tall frames", () => {
    // A 9:16 frame takes any portrait, a square, and nothing much wider.
    expect(canCrop(0.2, 9 / 16)).toBe(true);
    expect(canCrop(SQUARE, 9 / 16)).toBe(true);
    expect(canCrop(BANNER, 9 / 16)).toBe(false);
    expect(cropRange(9 / 16).min).toBe(0);
  });

  it("bounds both sides for a near-square frame", () => {
    const { min, max } = cropRange(1);
    expect(min).toBeCloseTo(0.45);
    expect(max).toBeCloseTo(1 / 0.45);
    expect(canCrop(BANNER, 1)).toBe(true);
    expect(canCrop(4, 1)).toBe(false);
  });

  it("admits anything for an unmeasured frame, and an unmeasured picture", () => {
    expect(cropRange(0)).toEqual({ min: 0, max: Infinity });
    expect(canCrop(0, 4)).toBe(true);
  });
});

describe("focusLayout", () => {
  const band = { frameWidth: 1440, frameHeight: 325 };

  it("fills when the picture arrived at the crop it was asked for", () => {
    // Cloudinary rounds: a 4:1 of the 1254px master is 1254x313.
    expect(focusLayout({ ...band, naturalWidth: 1254, naturalHeight: 313, crop: "4:1" })).toEqual({
      fit: "cover",
      bands: null,
      position: "",
    });
  });

  it("shows a square slide that the crop was refused for WHOLE, extended", () => {
    const layout = focusLayout({ ...band, naturalWidth: 360, naturalHeight: 360, crop: "4:1" });
    expect(layout.fit).toBe("contain");
    expect(layout.bands.axis).toBe("x");
  });

  it("puts it where the frame asks", () => {
    const layout = focusLayout({
      ...band,
      naturalWidth: 360,
      naturalHeight: 360,
      crop: "4:1",
      align: 1,
    });
    expect(layout.position).toBe("100% 50%");
    expect(layout.bands.b).toBe(null);
  });

  it("fills a whole picture the rule allows cropping (an unmeasured first pass, a plain link)", () => {
    expect(
      focusLayout({ frameWidth: 410, frameHeight: 256, naturalWidth: 1122, naturalHeight: 1402 }).fit
    ).toBe("cover");
  });

  it("never cuts through the middle a picture the server refused to crop", () => {
    // A 760x400 frame (1.9:1) asks for a 2:1 crop, allowed from sources of 0.9.
    // An 870x1000 source (0.87) is refused and arrives whole. Judged by the
    // measured 1.9 it could have been cropped (from 0.855): 54% cut away.
    const frame = { frameWidth: 760, frameHeight: 400, naturalWidth: 870, naturalHeight: 1000 };
    expect(cropRange(2).min).toBeCloseTo(0.9);
    expect(focusLayout({ ...frame, crop: "2:1" }).fit).toBe("contain");
    // A link to another host is judged by the same standard shape.
    expect(focusLayout(frame).fit).toBe("contain");
  });

  it("always fills a backdrop", () => {
    expect(
      focusLayout({ ...band, naturalWidth: 360, naturalHeight: 360, crop: "4:1", whole: false })
    ).toEqual({ fit: "cover", bands: null, position: "" });
  });

  it("fills while either shape is unknown", () => {
    expect(focusLayout({ ...band, naturalWidth: 0, naturalHeight: 0 }).fit).toBe("cover");
    expect(focusLayout({ frameWidth: 0, frameHeight: 0, naturalWidth: 360, naturalHeight: 360 }).fit).toBe(
      "cover"
    );
  });
});

describe("snapRatio", () => {
  it("snaps a measured frame to the nearest crop Cloudinary is asked for", () => {
    expect(snapRatio(1.6)).toBe("16:10");
    expect(snapRatio(410 / 256)).toBe("16:10");
    expect(snapRatio(0.8)).toBe("4:5");
    expect(snapRatio(1)).toBe("1:1");
    expect(snapRatio(3.75)).toBe("4:1");
    expect(snapRatio(2.05)).toBe("2:1");
    expect(snapRatio(0.56)).toBe("9:16");
    expect(snapRatio(0.5)).toBe("1:2");
  });

  it("keeps up with the opening bands, which stop growing at 325px tall", () => {
    // 1440, 1680, 1920 and 2560px screens. Past 4:1 they used to snap to 4:1
    // and lose another 32% (1920) or 49% (2560) through the middle.
    expect(snapRatio(1440 / 325)).toBe("4:1");
    expect(snapRatio(1680 / 325)).toBe("5:1");
    expect(snapRatio(1920 / 325)).toBe("6:1");
    expect(snapRatio(2560 / 325)).toBe("8:1");
    expect(snapRatio(3440 / 325)).toBe("10:1");
    expect(snapRatio(30)).toBe("12:1");
  });

  it("goes as tall as it goes wide", () => {
    // The home page's closing section on a 390px phone: 390x1151. It used to
    // snap to 9:16 and lose another 40% through the middle in the browser.
    expect(snapRatio(390 / 1151)).toBe("1:3");
    expect(snapRatio(0.4)).toBe("2:5");
    expect(snapRatio(0.2)).toBe("1:5");
    expect(snapRatio(1 / 3.75)).toBe("1:4");
    expect(snapRatio(325 / 1920)).toBe("1:6");
    expect(snapRatio(1 / 30)).toBe("1:12");
  });

  it("asks for a crop the frame then shows with little more cut", () => {
    // Every frame from 1:12 to 12:1, in 1% steps: the browser's own cover of
    // the delivered crop trims at most ~13% more (midway across a 4:3 step,
    // such as 3:1 to 4:1 or 6:1 to 8:1, the widest steps in the list).
    for (let r = 1 / 12; r <= 12; r *= 1.01) {
      const crop = parseRatio(snapRatio(r));
      const extra = 1 - Math.min(crop / r, r / crop);
      expect(extra).toBeLessThan(0.14);
    }
  });

  it("is \"\" for a frame with no shape yet", () => {
    expect(snapRatio(0)).toBe("");
    expect(snapRatio(undefined)).toBe("");
    expect(snapRatio(Infinity)).toBe("");
  });
});
