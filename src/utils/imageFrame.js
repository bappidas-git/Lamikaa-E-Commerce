// =============================================================================
// IMAGE FRAME — how ANY picture sits in ANY frame
// =============================================================================
//
// THE PROBLEM THIS FILE EXISTS TO END. Every picture on the storefront is a
// link an admin pasted, and an admin can paste a picture of any shape: a 3:4
// portrait cover, a 1:1 pack shot, a 1:1 card that already carries its own soft
// margin, a 16:9 banner. Every frame that shows one has a shape of its own: the
// 4:5 product plate, a 1:1 thumbnail, a 16:10 ritual card. The storefront used
// to decide how to reconcile the two ONCE, per surface, at the server — `c_pad`
// here, `c_fill` there — on the assumption that every upload was square. The
// day the covers became 3:4 portraits the same file looked perfect in the hero
// (a 4:5 frame, 3% trimmed), was zoomed 1.25x on the product page (cut square
// at the server, then cut to 4:5 again in the browser) and sat between two hard
// bands of sampled colour on every card and menu thumbnail (`c_pad,b_auto`).
//
// THE RULE NOW, in one sentence: the picture is delivered at ITS OWN shape, and
// the browser — which is the only thing that knows both shapes — decides.
//
//   * When filling the frame costs only margin, it fills (`object-fit:
//     cover`): at most FRAME_TOLERANCE off the picture's top and foot, where
//     a pack's cap, pump and dropper stand, and at most SIDE_TOLERANCE off its
//     sides, which hold the scene around the pack. 3:4 into 4:5 trims 6.25%
//     off the top and foot, a square into 4:5 a tenth off each side, and the
//     frame is edge to edge. A square standing on a plain ground is the one
//     exception (`groundMatters`): it is shown whole, which costs it nothing.
//   * Otherwise the WHOLE picture is shown (`object-fit: contain`) and the spare
//     room is filled by the picture's own edges, stretched outward and softened
//     (`extensionBands`). A pack shot on white extends into white, a card with
//     a cream margin into cream: the frame reads as one picture, with no seam,
//     no sampled band and nothing cut. Nothing is ever cropped past those
//     two tolerances, whatever an admin uploads.
//
// Everything here is pure arithmetic — no DOM, no React — so the rule is pinned
// by unit tests (imageFrame.test.js) and `ui/CloudinaryImage` only has to
// measure two boxes and apply the answer.
// =============================================================================

/**
 * How much of a picture a frame may cut off its TOP AND FOOT to be filled edge
 * to edge — the trim a picture TALLER than its frame takes. 10% is 5% off each
 * end: the margin any photographer or designer leaves around a subject, so a
 * fill this small never reaches the pack or the type. It admits 3:4 artwork
 * into a 4:5 plate (6.25%), and sends 2:3 (16.7%) into 4:5, and 4:5 (20%) and
 * 3:4 (25%) into a square, to the whole-picture treatment.
 *
 * THE SAME FOR A THUMBNAIL, deliberately. The catalogue's covers are designed
 * 3:4 posters — wordmark top left, a line of type, the pack standing to the
 * right — and a pump or a dropper reaches to within a tenth of the top edge.
 * Filling a square with one cuts an eighth off the top and the foot, which is
 * the sliced pump this file was written to end; at 40px the whole poster with
 * its own edges continued reads as the product, and the cut one reads as a
 * defect once you have seen it.
 */
export const FRAME_TOLERANCE = 0.1;

/**
 * How much a frame may cut off a picture's SIDES — the trim a picture WIDER
 * than its frame takes: a tenth off each side (20% in all), and a little slack
 * for the frame's own pixels.
 *
 * THE SIDES ARE NOT THE ENDS. A pack stands upright, so its cap, its pump and
 * its wordmark run to near the top of a picture and its base to near the foot,
 * while to its left and right there is only the scene it was shot in, or the
 * designer's margin. A tenth off each side takes table, leaves and margin
 * rather than the pack.
 *
 * It is what lets a SQUARE fill the 4:5 product frame, and square is the shape
 * a product photograph most often comes in: every gallery picture on the live
 * catalogue is one, and so is every cover in db.json. Held to the ends' 10%, a
 * square was shown whole in the 4:5 plate with its own top and foot stretched
 * into the room above and below it, and on a full-bleed scene (a pack on a
 * stone, among leaves and rice) a stretched edge reads as a brown smear rather
 * than as more of the photograph: the product page, the cards and the hero's
 * card all wore one. Filled, the frame is the photograph.
 *
 * BUT ONLY A PHOTOGRAPH THAT RUNS TO ITS EDGES. A pack shot on a plain ground
 * continues into that ground invisibly, so showing it whole costs nothing, and
 * a pack that spans the picture — a bar of soap lying on its side, on white —
 * would lose both its ends to the fill. Shapes cannot tell the two apart, so a
 * fill that rests on this allowance alone asks what the edges hold
 * (`groundMatters`, utils/pictureGround.js) and a plain ground keeps the
 * picture whole.
 *
 * THE SLACK is for the measurement. A frame is measured in whole pixels inside
 * its 1px keyline, so a 4:5 plate measures a hair under 4:5 — a product card
 * in the special offers grid on a phone is 137x172, 0.797 — and a square in it
 * costs a fraction over 20% (20.35% there). Exactly 0.2 would band them all.
 */
export const SIDE_TOLERANCE = 0.22;

/**
 * The shape every LARGE product picture is framed in — the card plate, the
 * product page's stage, the chapters, the Deal of the Day, the featured card in
 * the Shop menu and the hero's card on a wide screen. The catalogue's covers
 * are 3:4 portraits and 4:5 holds them with 3% trimmed top and bottom, which is
 * why the hero always looked right; a square photograph fills it with a tenth
 * trimmed off each side, and a square on a plain ground sits whole on that
 * ground. One shape means one look: the same picture is framed the same way on
 * every surface it appears on.
 *
 * The CSS twin is `--sf-product-ratio` in theme/storefront-tokens.css.
 */
export const PRODUCT_FRAME = "4 / 5";

/** A positive finite ratio, or 0 when either side is missing. */
export const ratioOf = (width, height) => {
  const w = Number(width);
  const h = Number(height);
  return Number.isFinite(w) && Number.isFinite(h) && w > 0 && h > 0 ? w / h : 0;
};

/**
 * The share of a picture `object-fit: cover` discards to fill a frame, along
 * the one axis it trims — 0 when the shapes match, approaching 1 as they part.
 * A 3:4 picture in a 4:5 frame loses 0.0625; a square in a 4:5 frame 0.2.
 */
export const coverLoss = (pictureRatio, frameRatio) => {
  if (!(pictureRatio > 0) || !(frameRatio > 0)) return 0;
  return 1 - Math.min(pictureRatio, frameRatio) / Math.max(pictureRatio, frameRatio);
};

/**
 * "cover" when filling the frame costs no more than the picture may lose on
 * the axis it is trimmed along — `tolerance` off the top and foot of a picture
 * taller than its frame, `sideTolerance` off the sides of one wider than it —
 * and "contain" when it would. A picture of unknown shape is contained: showing
 * the whole of something is never the wrong answer, cutting it can be.
 */
export const chooseFit = (
  pictureRatio,
  frameRatio,
  tolerance = FRAME_TOLERANCE,
  sideTolerance = SIDE_TOLERANCE
) => {
  if (!(pictureRatio > 0) || !(frameRatio > 0)) return "contain";
  const allowed = pictureRatio > frameRatio ? sideTolerance : tolerance;
  // A hair of slack so a ratio that is the tolerance exactly (in float) fills.
  return coverLoss(pictureRatio, frameRatio) <= allowed + 1e-9 ? "cover" : "contain";
};

/**
 * Whether a picture's fit hangs on what its edges hold: true for a picture
 * wider than its frame by more than `tolerance` and no more than
 * `sideTolerance` — a square in the 4:5 product frame — which fills by the side
 * allowance alone. Filled, it loses a tenth off each side; whole, it is shown
 * with its top and foot continued. A photograph that runs to its edges should
 * fill and a pack on a plain ground should not (see SIDE_TOLERANCE), and only
 * the picture can say which it is (utils/pictureGround.js). Every other pair of
 * shapes is settled by `chooseFit` alone, exactly as before.
 *
 * @param {object} input  the measurements `frameLayout` takes
 * @returns {boolean}
 */
export const groundMatters = ({
  naturalWidth,
  naturalHeight,
  frameWidth,
  frameHeight,
  tolerance = FRAME_TOLERANCE,
  sideTolerance = SIDE_TOLERANCE,
}) => {
  const pictureRatio = ratioOf(naturalWidth, naturalHeight);
  const frameRatio = ratioOf(frameWidth, frameHeight);
  if (!pictureRatio || !frameRatio || pictureRatio <= frameRatio) return false;
  const loss = coverLoss(pictureRatio, frameRatio);
  return loss > tolerance + 1e-9 && loss <= sideTolerance + 1e-9;
};

/** How much of the picture's border, in rendered px, each band continues. */
export const EDGE = 2;

// A band thinner than this is not a band: the picture already meets the frame
// to within a pixel or so, and drawing two blurred slivers would cost more than
// it shows.
const MIN_BAND = 1;

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const px = (value) => Math.round(value * 100) / 100;

/** An `align` value held to 0..1; anything unreadable is the centre. */
const alignOf = (value) => {
  const n = Number(value);
  return Number.isFinite(n) ? clamp(n, 0, 1) : 0.5;
};

/**
 * The two EXTENSION BANDS that fill a frame around a contained picture.
 *
 * Each band is a box laid over the spare room on one side, painted with the
 * picture itself — scaled so that the outermost `EDGE` pixels of the picture
 * (as rendered) are stretched across the whole band — and blurred. The effect
 * is the picture's own border, continued: uniform edges (a white sweep, a cream
 * card margin, a soft gradient) continue seamlessly, and a busy edge becomes a
 * soft wash of its own colours rather than a band of one sampled colour with a
 * hard seam against it.
 *
 * Geometry, for a picture narrower than its frame (bands left and right; the
 * other case is the same on the other axis):
 *
 *   * the rendered picture is `frameHeight x pictureRatio` wide and centred,
 *     so each side has `band = (frameWidth - pictureWidth) / 2` to fill;
 *   * the band reaches two blur radii UNDER the picture, so its softened inner
 *     edge (a Gaussian fade is ~98% opaque two radii in) is hidden behind the
 *     picture rather than fading to the plate beside it, and three radii PAST
 *     the frame, so its outer edge never fades either (the frame clips it);
 *   * its background is the picture at `pictureWidth x scale`, anchored to the
 *     band's outer side, where `scale = span / EDGE` — which maps exactly the
 *     outermost EDGE px of the rendered picture onto the band's full span;
 *   * that background is two layers of the same picture. The top one is the
 *     picture at its rendered height, level with it row for row, so every row
 *     of the edge carries on from exactly where it ends: a poster whose edge
 *     turns from cream to amber near its top turns at the same height in the
 *     band. The one beneath is stretched over the band's whole height, so the
 *     strips past the frame (which only the blur ever samples) hold the edge's
 *     own colours rather than nothing. One stretched layer alone would put the
 *     band's rows up to `bleed` px out of step with the picture's at the
 *     frame's top and foot — a visible seam wherever the edge changes there.
 *
 * WHERE THE PICTURE SITS is `align`, along the axis with room to spare: 0 at
 * the start (left / top), 0.5 centred (the default, two equal bands), 1 at the
 * end (right / bottom). A frame whose copy overlaps one side — a page's opening
 * band with its panel risen into the lower-left corner — puts a whole picture
 * at the other end, so the panel sits on the continued edge rather than on the
 * picture. A band with no room (the side the picture is pushed against) is
 * null.
 *
 * Returns null when there is nothing to fill (the shapes match, or a size is
 * unknown). Lengths are in CSS px, ready to be used as inline style values.
 *
 * @param {object} frame
 * @param {number} frame.frameWidth    the frame's inner width, px
 * @param {number} frame.frameHeight   the frame's inner height, px
 * @param {number} frame.pictureRatio  the picture's natural width / height
 * @param {number} [frame.align]       0 (start) .. 0.5 (centre) .. 1 (end)
 * @returns {null | {axis: "x"|"y", blur: number, a: object|null, b: object|null}}
 */
export const extensionBands = ({ frameWidth, frameHeight, pictureRatio, align = 0.5 }) => {
  const fw = Number(frameWidth);
  const fh = Number(frameHeight);
  const pr = Number(pictureRatio);
  if (!(fw > 0) || !(fh > 0) || !(pr > 0)) return null;
  const at = alignOf(align);

  // Softening that scales with the frame: a 56px thumbnail needs a few px, a
  // 600px stage a dozen or more. Bounded so neither end turns to mush or grain.
  const blur = px(clamp(Math.min(fw, fh) * 0.03, 3, 18));
  const tuck = blur * 2;
  const bleed = blur * 3;
  const frameRatio = fw / fh;

  if (pr < frameRatio) {
    // Narrower than the frame: bands to the LEFT and RIGHT.
    const pictureWidth = fh * pr;
    const room = fw - pictureWidth;
    const before = room * at;
    if (before < MIN_BAND && room - before < MIN_BAND) return null;
    const height = fh + bleed * 2;
    const side = (band, edge) => {
      if (band < MIN_BAND) return null;
      const span = band + tuck + bleed;
      const stretched = px(pictureWidth * (span / EDGE));
      return {
        top: px(-bleed),
        [edge]: px(-bleed),
        width: px(span),
        height: px(height),
        // Level with the picture (the band starts `bleed` above the frame),
        // then the full-height fill beneath it.
        backgroundSize: `${stretched}px ${px(fh)}px, ${stretched}px ${px(height)}px`,
        backgroundPosition: `${edge} ${px(bleed)}px, ${edge} center`,
      };
    };
    return { axis: "x", blur, a: side(before, "left"), b: side(room - before, "right") };
  }

  // Wider than the frame: bands ABOVE and BELOW.
  const pictureHeight = fw / pr;
  const room = fh - pictureHeight;
  const before = room * at;
  if (before < MIN_BAND && room - before < MIN_BAND) return null;
  const width = fw + bleed * 2;
  const side = (band, edge) => {
    if (band < MIN_BAND) return null;
    const span = band + tuck + bleed;
    const stretched = px(pictureHeight * (span / EDGE));
    return {
      left: px(-bleed),
      [edge]: px(-bleed),
      width: px(width),
      height: px(span),
      // Level with the picture (the band starts `bleed` left of the frame),
      // then the full-width fill beneath it.
      backgroundSize: `${px(fw)}px ${stretched}px, ${px(width)}px ${stretched}px`,
      backgroundPosition: `${px(bleed)}px ${edge}, center ${edge}`,
    };
  };
  return { axis: "y", blur, a: side(before, "top"), b: side(room - before, "bottom") };
};

/**
 * The `object-position` that puts a contained picture where its bands expect
 * it — "" for the centre, which is the browser's own default.
 */
export const objectPosition = (pictureRatio, frameRatio, align = 0.5) => {
  const at = alignOf(align);
  if (at === 0.5 || !(pictureRatio > 0) || !(frameRatio > 0)) return "";
  const percent = `${px(at * 100)}%`;
  return pictureRatio < frameRatio ? `${percent} 50%` : `50% ${percent}`;
};

/**
 * Everything a frame needs to paint one picture, from three measurements:
 * the fit, and the extension bands when the fit leaves room around it.
 *
 * @param {object} input
 * @param {number} input.naturalWidth   the picture's intrinsic width
 * @param {number} input.naturalHeight  the picture's intrinsic height
 * @param {number} input.frameWidth     the frame's inner width, px
 * @param {number} input.frameHeight    the frame's inner height, px
 * @param {number} [input.tolerance]    off the top and foot; see FRAME_TOLERANCE
 * @param {number} [input.sideTolerance] off the sides; see SIDE_TOLERANCE
 * @param {string} [input.ground]       what the picture's edges hold, where its
 *                                      fit hangs on it (`groundMatters`): "plain"
 *                                      keeps it whole; "busy", "unknown" or none
 *                                      lets it fill
 * @param {number} [input.align]        where a whole picture sits (see extensionBands)
 * @param {boolean} [input.extend]      draw the extension bands (default true)
 * @returns {{fit: "cover"|"contain", bands: object|null, position: string}}
 */
export const frameLayout = ({
  naturalWidth,
  naturalHeight,
  frameWidth,
  frameHeight,
  tolerance = FRAME_TOLERANCE,
  sideTolerance = SIDE_TOLERANCE,
  ground,
  align = 0.5,
  extend = true,
}) => {
  const pictureRatio = ratioOf(naturalWidth, naturalHeight);
  const frameRatio = ratioOf(frameWidth, frameHeight);
  // A frame with no height yet (a collapsed box, a hidden tab) cannot be judged:
  // show the picture whole and wait for a real measurement.
  if (!pictureRatio || !frameRatio) return { fit: "contain", bands: null, position: "" };
  const fit = chooseFit(pictureRatio, frameRatio, tolerance, sideTolerance);
  const plain =
    ground === "plain" &&
    groundMatters({ naturalWidth, naturalHeight, frameWidth, frameHeight, tolerance, sideTolerance });
  if (fit === "cover" && !plain) return { fit, bands: null, position: "" };
  return wholePicture({ frameWidth, frameHeight, pictureRatio, frameRatio, align, extend });
};

/** A contained picture, with its bands and its position, ready to paint. */
const wholePicture = ({ frameWidth, frameHeight, pictureRatio, frameRatio, align, extend }) => ({
  fit: "contain",
  bands: extend ? extensionBands({ frameWidth, frameHeight, pictureRatio, align }) : null,
  position: objectPosition(pictureRatio, frameRatio, align),
});

// ---- Photographs ------------------------------------------------------------
//
// A PHOTOGRAPH is the other kind of picture: a ritual's scene, a page's opening
// band, a column picture. Its frame is the composition, so it fills the frame —
// and WHICH part survives the fill is the photograph's subject, not its middle:
// a 4:5 portrait cut to a 16:10 card from the centre loses the face it was
// taken for. Cloudinary finds the subject (`c_fill,g_auto`), for a ratio it is
// told; the frame's measured shape is snapped to one of these so a page asks
// for a handful of crops rather than one per pixel of window width, and the
// browser's `cover` takes the last few percent around a crop that is already
// centred on the subject.
//
// BUT NOT AT ANY PRICE. A letterbox band 4x as wide as it is tall keeps a
// quarter of a square picture, and when that square is a designed slide — a
// headline, a row of labelled ingredients — the quarter that survives is a
// strip of giant type. So a crop may cut away at most FOCUS_MAX_LOSS of the
// picture; past that the picture is shown WHOLE, exactly as a product picture
// is (contained, its own edges continued across the frame). The one exception
// is a picture composed for the frame's orientation: a landscape photograph in
// a letterbox, a portrait in a tall frame. Those may lose more — a 16:9 view
// cut to a wide desktop band keeps 40% of its height, and that is what a
// letterbox is for — because what they lose is sky and foreground, not the
// half of a layout. `cropRange` turns the rule into the range of picture shapes
// a frame may crop, which is what Cloudinary is asked to test the ORIGINAL
// against (useFocusImage): no second request, no guess.

/**
 * The most of a photograph a subject crop may cut away when the photograph was
 * not composed for its frame's orientation. 55% admits a 4:5 portrait into a
 * 16:10 card (50%) and a square into a 2:1 phone band (50%), both of which a
 * subject crop handles well; it sends a square in a 4:1 desktop band (75%) and
 * a portrait in a 2:1 band (60%) to the whole-picture treatment.
 */
export const FOCUS_MAX_LOSS = 0.55;

/**
 * The shape from which a picture counts as composed landscape (and, inverted,
 * portrait): 4:3 and wider. A 5:4 or a square is neither — product slides,
 * social posts and pack shots live there, and they are what a letterbox cuts
 * badly.
 */
export const COMPOSED = 1.3;

/** "16:10" → 1.6; anything unreadable → 0. */
export const parseRatio = (value) => {
  const [w, h] = String(value || "").split(":");
  return ratioOf(w, h);
};

/**
 * The picture shapes (width / height) a frame of shape `frameRatio` may crop
 * to fill itself, as `{ min, max }` (0 and Infinity for an open end).
 */
export const cropRange = (frameRatio, { maxLoss = FOCUS_MAX_LOSS, composed = COMPOSED } = {}) => {
  const f = Number(frameRatio);
  if (!(f > 0) || !Number.isFinite(f)) return { min: 0, max: Infinity };
  const keep = 1 - maxLoss;
  // A landscape frame takes any landscape picture, and anything else that
  // keeps `keep` of its height; a portrait frame the mirror image of that.
  if (f >= composed) return { min: Math.min(f * keep, composed), max: Infinity };
  if (f <= 1 / composed) return { min: 0, max: Math.max(f / keep, 1 / composed) };
  return { min: f * keep, max: f / keep };
};

/** Whether a picture of this shape may be cropped to fill a frame of that one. */
export const canCrop = (pictureRatio, frameRatio, options) => {
  const p = Number(pictureRatio);
  if (!(p > 0) || !Number.isFinite(p)) return true;
  const { min, max } = cropRange(frameRatio, options);
  return p >= min - 1e-9 && p <= max + 1e-9;
};

// How close a delivered picture's shape must be to the crop it was asked for to
// count as that crop: the server rounds both sides to whole pixels, so a 4:1 of
// a 1254px master arrives as 1254x313.
const CROP_MATCH = 0.02;

/**
 * Everything a frame needs to paint one PHOTOGRAPH, once it has loaded.
 *
 *   * delivered at the crop it was asked for → it fills;
 *   * delivered whole (not a Cloudinary upload, a frame not yet measured, or an
 *     original the crop was refused for) → it fills when the rule above allows
 *     a crop of it, and is shown whole with its edges continued when not. The
 *     rule is applied to the shape the server applied it to (the crop asked
 *     for, else the frame's standard shape), so the two never disagree.
 *
 * @param {object} input
 * @param {number} input.naturalWidth   the delivered picture's width
 * @param {number} input.naturalHeight  the delivered picture's height
 * @param {number} input.frameWidth     the frame's inner width, px
 * @param {number} input.frameHeight    the frame's inner height, px
 * @param {string} [input.crop]         the crop asked for ("16:10"), "" for none
 * @param {boolean} [input.whole]       false: always fill (a backdrop)
 * @param {number} [input.align]        where a whole picture sits (see extensionBands)
 * @param {boolean} [input.extend]      draw the extension bands (default true)
 * @returns {{fit: "cover"|"contain", bands: object|null, position: string}}
 */
export const focusLayout = ({
  naturalWidth,
  naturalHeight,
  frameWidth,
  frameHeight,
  crop = "",
  whole = true,
  align = 0.5,
  extend = true,
}) => {
  const pictureRatio = ratioOf(naturalWidth, naturalHeight);
  const frameRatio = ratioOf(frameWidth, frameHeight);
  const fill = { fit: "cover", bands: null, position: "" };
  if (!whole || !pictureRatio || !frameRatio) return fill;
  const asked = parseRatio(crop);
  if (asked && Math.abs(pictureRatio / asked - 1) <= CROP_MATCH) return fill;
  // Judged by the shape the server judged it by: the crop it was asked for, or
  // the frame's standard shape where nobody asked (a link to another host).
  // Judged by the measured frame instead, a picture the server refused to crop
  // for a 2:1 band could still be cut through its middle for a 1.9:1 one.
  const judged = asked || parseRatio(snapRatio(frameRatio)) || frameRatio;
  if (canCrop(pictureRatio, judged)) return fill;
  return wholePicture({ frameWidth, frameHeight, pictureRatio, frameRatio, align, extend });
};

/**
 * The shapes a photograph is cropped to at the server, wide to tall. A frame
 * past either end would be cropped to that end by the server and then again,
 * through the middle, by the browser. The opening bands stop growing at 325px
 * tall, so they are 5.9:1 on a 1920px screen and 7.9:1 at 2560px; a 4:1 crop
 * lost another 32% and 49% of its height there. A phone's full-height section
 * (about 1:3) lost another 40% of a 9:16 crop. No step is wider than 4:3, so a
 * frame between two entries trims at most about 13% of its crop; the tall end
 * mirrors the wide one.
 */
export const FOCUS_RATIOS = [
  [12, 1],
  [10, 1],
  [8, 1],
  [6, 1],
  [5, 1],
  [4, 1],
  [3, 1],
  [5, 2],
  [2, 1],
  [16, 9],
  [16, 10],
  [3, 2],
  [4, 3],
  [5, 4],
  [1, 1],
  [4, 5],
  [3, 4],
  [2, 3],
  [9, 16],
  [1, 2],
  [2, 5],
  [1, 3],
  [1, 4],
  [1, 5],
  [1, 6],
  [1, 8],
  [1, 10],
  [1, 12],
];

/**
 * The FOCUS_RATIOS entry nearest a frame's shape, as Cloudinary's `ar_` value
 * ("16:10"), or "" for a frame with no shape yet. Nearest in log space, so 2:1
 * and 1:2 are equally far from 1:1.
 */
export const snapRatio = (frameRatio) => {
  const r = Number(frameRatio);
  if (!(r > 0) || !Number.isFinite(r)) return "";
  let best = FOCUS_RATIOS[0];
  let bestDistance = Infinity;
  FOCUS_RATIOS.forEach((pair) => {
    const distance = Math.abs(Math.log(pair[0] / pair[1]) - Math.log(r));
    if (distance < bestDistance) {
      best = pair;
      bestDistance = distance;
    }
  });
  return `${best[0]}:${best[1]}`;
};

const imageFrame = {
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
  FOCUS_RATIOS,
  snapRatio,
};
export default imageFrame;
