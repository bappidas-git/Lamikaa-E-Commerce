// =============================================================================
// PICTURE GROUND — does a picture stand on a plain ground, or run to its edges?
// =============================================================================
//
// ONE FIT THE SHAPES CANNOT SETTLE. utils/imageFrame.js decides how a picture
// sits in a frame from the two shapes, and for nearly every pair that is
// enough. The exception is a picture a little WIDER than its frame — a square in
// the 4:5 product frame, the commonest pair on the storefront — which can fill
// the frame by losing a tenth off each side (SIDE_TOLERANCE), or be shown whole
// with its own top and foot continued into the room above and below it. Which
// is right depends on what the picture's edges hold:
//
//   * A PHOTOGRAPH THAT RUNS TO ITS EDGES — a pack on a stone, among leaves and
//     rice. Continued, its top and foot are a brown smear above and below it,
//     and its sides are only more of the scene: it FILLS.
//   * A PACK ON A PLAIN GROUND — a studio sweep, a designed card's cream margin.
//     Continued, a plain edge is invisible, so showing it whole costs nothing;
//     filled, a pack that spans the picture (a bar of soap lying on its side)
//     loses both its ends. It is shown WHOLE.
//
// THE GROUND IS READ WITHOUT READING A PIXEL. Cloudinary squeezes the picture to
// PROBE x PROBE px and trims its plain border (`e_trim`: the run of colour that
// matches its corners), and the size of what is left — which an <img> load
// reports whatever origin it came from — says how much of the picture was
// ground. So the probe is a plain no-CORS image request, on the connection
// every other picture already uses: nothing on Cloudinary is fetched in CORS
// mode (see the preconnect in public/index.html), and a canvas could not read
// one pixel of a picture fetched that way. It weighs a kilobyte or so (130 B
// for a pack on white), is asked for only when a fit hangs on it, once per
// picture per visit, and Cloudinary keeps it like any other rendition.
//
// Measured on the catalogue (December 2026): every square in the live gallery
// — packs on a white sweep, cards on a cream margin — keeps 20-69% of its area
// once trimmed, and every full-bleed photograph in db.json 94-100%.
// =============================================================================

import { isCloudinary } from "./cloudinary";

/** The probe's size: the picture squeezed to PROBE x PROBE px, then trimmed. */
export const PROBE = 64;

/**
 * A picture stands on a PLAIN GROUND when trimming its border leaves at most
 * this share of it — when at least a seventh of it is ground around the
 * subject. A photograph that runs to its edges has almost nothing to trim (a
 * dark corner of a vignette, a few rows of it), and a pack shot or a designed
 * card has a margin all round: the catalogue's two kinds sit at 94% and above
 * and 69% and below, either side of this.
 */
export const PLAIN_GROUND = 0.85;

/**
 * How long a frame holds a picture invisible for its ground, in ms, before it
 * takes the shapes' answer (fill). A probe Cloudinary has made before comes
 * back in one round trip; the first one ever asked for is made on the spot. A
 * late answer still lands: the frame re-decides when it arrives.
 */
export const GROUND_WAIT = 1500;

const sourceCrop = (crop) => Boolean(crop) && Number(crop.w) > 0 && Number(crop.h) > 0;

/**
 * The probe for a Cloudinary upload, or "" when there is none to make: a link
 * Cloudinary does not serve, or a picture shown with a source crop (recorded on
 * purpose, and probed it would be judged by pixels the frame does not show).
 * With no probe the shapes decide alone.
 *
 * @param {string} url
 * @param {object} [crop]  the frame's source crop, `{ x, y, w, h }`
 * @returns {string}
 */
export const groundProbe = (url, crop) => {
  if (!isCloudinary(url) || sourceCrop(crop)) return "";
  // Squeezed, THEN trimmed: trimmed first, the rendition would be the subject
  // alone scaled to PROBE px wide, and its size would say nothing about the
  // ground it was cut from.
  const chain = [`w_${PROBE},h_${PROBE},c_scale`, "e_trim", "f_auto,q_auto"];
  const [origin, rest] = url.split("/upload/");
  return `${origin}/upload/${chain.join("/")}/${rest}`;
};

/**
 * "plain" or "busy", from the size the trimmed probe arrived at; "unknown" when
 * it has none (it did not load).
 */
export const groundOf = (width, height) => {
  const w = Number(width);
  const h = Number(height);
  if (!(w > 0) || !(h > 0)) return "unknown";
  const kept = (Math.min(w, PROBE) * Math.min(h, PROBE)) / (PROBE * PROBE);
  return kept <= PLAIN_GROUND + 1e-9 ? "plain" : "busy";
};

// Every answer this visit has had, by probe, and the questions still out.
const answers = new Map();
const asking = new Map();

/** The ground already known for a probe ("plain" | "busy" | "unknown"), or undefined. */
export const knownGround = (probe) => answers.get(probe);

/**
 * The ground of the picture a probe was made for — "plain", "busy", or
 * "unknown" when the probe could not be had. One request per probe, however
 * many frames ask for it.
 *
 * @param {string} probe  a URL from `groundProbe`
 * @returns {Promise<"plain" | "busy" | "unknown">}
 */
export const askGround = (probe) => {
  if (!probe || typeof Image === "undefined") return Promise.resolve("unknown");
  if (answers.has(probe)) return Promise.resolve(answers.get(probe));
  if (!asking.has(probe)) {
    const question = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(groundOf(img.naturalWidth, img.naturalHeight));
      img.onerror = () => resolve("unknown");
      img.src = probe;
    }).then((ground) => {
      answers.set(probe, ground);
      asking.delete(probe);
      return ground;
    });
    asking.set(probe, question);
  }
  return asking.get(probe);
};

/** Forget every answer and every question out: for tests, which reuse pictures. */
export const forgetGrounds = () => {
  answers.clear();
  asking.clear();
};

const pictureGround = {
  PROBE,
  PLAIN_GROUND,
  GROUND_WAIT,
  groundProbe,
  groundOf,
  knownGround,
  askGround,
  forgetGrounds,
};

export default pictureGround;
