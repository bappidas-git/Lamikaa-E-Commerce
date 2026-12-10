// =============================================================================
// Cloudinary — URL transformation helpers
// =============================================================================
// Every LAMIKAA image (the wordmark, the mark, the eight product covers) is
// delivered from one Cloudinary cloud. The delivery rule for the whole rebuild
// is: NEVER serve a raw upload URL at full size. The wordmark master is
// 2073x758 and the covers are multi-megapixel — painting those into a 168px
// masthead slot costs the visitor bandwidth for pixels no screen will ever show.
//
// `cld()` inserts a transformation chain immediately after `/upload/`:
//
//   cld(brand.logoUrl, { trim: true, w: 480 })
//     → …/upload/e_trim/f_auto,q_auto,w_480/v…/new_logo.png
//
//   cld(cover, { crop: { x: 700, y: 10, w: 425, h: 750 }, ar: "1:1",
//                pad: true, w: 900 })
//     → …/upload/c_crop,x_700,y_10,w_425,h_750/c_pad,ar_1:1,b_auto/f_auto,q_auto,w_900/v…
//
//   cld(brand.iconUrl, { trim: true, ar: "1:1", pad: true,
//                        background: "transparent", w: 72 })
//     → …/upload/e_trim/c_pad,ar_1:1,b_transparent/f_auto,q_auto,w_72/v…
//
// Chained components are `/`-separated and Cloudinary applies them in order, so
// the trim happens first, then the crop, then the aspect-ratio pad, and the
// delivery (format/quality/width) last. `f_auto` and `q_auto` are always
// emitted: they are what turn a 400 KB PNG into a 30 KB AVIF/WebP for the
// browsers that can take one, and cost nothing for the browsers that cannot.
//
// A URL that is not a Cloudinary upload URL (a placeholder host, a data URI, an
// admin-typed link) is returned EXACTLY as given. Callers therefore never have
// to ask where an image came from before rendering it.
// =============================================================================

// Matches the delivery URLs this cloud serves: any cloud name, image assets,
// upload delivery type. Fetch/private/video URLs are deliberately not matched —
// they take a different path shape. A VIDEO has its own matcher and its own
// delivery further down (`isCloudinaryVideo`, `cldVideo`), because the hero's
// film is not an image and must never be handed an image's chain.
export const isCloudinary = (url) =>
  typeof url === "string" && /res\.cloudinary\.com\/[^/]+\/image\/upload\//.test(url);

// The widths every responsive <img> in the rebuild offers. Chosen for the real
// layout breakpoints (a 480px phone plate, a 768px tablet column, 1080/1440 for
// desktop stages, 1920 for the full-bleed hero) rather than for round numbers.
//
// 640 AND 900 ARE THE PHONE'S DEVICE PIXELS, added by Prompt 38's Lighthouse
// pass. A candidate list is a set of steps, and the browser takes the first one
// at least as wide as it needs — so a gap in the ladder is paid for in bytes.
// The hero plate is 80vw, which on the phones this store is built for lands at
// 576-660 device px at DPR 2 and 864-1032 at DPR 3: both fell into the 480->768
// and 768->1080 gaps and were served the rung above. Measured on the home page
// that was 32 KiB of over-delivery on two hero frames alone. Extra rungs cost
// nothing but a longer attribute — a candidate the browser does not choose is
// never fetched.
export const SRCSET_WIDTHS = [480, 640, 768, 900, 1080, 1440, 1920];

const num = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

// An `ar_` value ("16:10", or a decimal "1.6") as a number; 0 when unreadable.
const arValue = (ar) => {
  const [w, h = "1"] = String(ar).split(":");
  const ratio = Number(w) / Number(h);
  return Number.isFinite(ratio) && ratio > 0 ? ratio : 0;
};

/**
 * Build a transformed Cloudinary URL.
 *
 * @param {string} url  a Cloudinary `/image/upload/` URL (anything else is
 *                      returned unchanged)
 * @param {object} [opts]
 * @param {number} [opts.w]        target width in px
 * @param {number} [opts.h]        target height in px
 * @param {boolean|number} [opts.trim]  strip the uniform border (a transparent bleed
 *                                      around a lockup) before anything else; a number
 *                                      is the tolerance, e.g. `20`
 * @param {object} [opts.crop]     `{ x, y, w, h }` source-pixel crop, applied first
 * @param {string} [opts.ar]       aspect ratio for the pad/fill step, e.g. "1:1"
 * @param {boolean} [opts.pad]     with `ar`, pad to the ratio on an auto-picked ground
 * @param {string} [opts.background]  the `b_` value for the pad step — "transparent"
 *                                    keeps a transparent-ground logo transparent,
 *                                    where the default `auto` would fill an opaque
 *                                    plate behind it
 * @param {boolean} [opts.fit]     with both `w` and `h`, letterbox rather than crop (default true)
 * @param {boolean} [opts.limit]   with `w` alone, scale down only — never upscale past the source
 * @param {string} [opts.quality]  `q_` value (default "auto")
 * @param {string} [opts.format]   `f_` value (default "auto")
 * @param {string} [opts.gravity]  switches the `ar` step to a fill — "auto" finds the
 *                                 subject, "center" takes the middle of the frame
 * @param {string} [opts.when]     with `gravity`, a condition on the source's own
 *                                 shape (`arCondition()`): the fill happens only
 *                                 for a source it admits, any other is delivered
 *                                 whole — one URL, decided at the server
 * @returns {string}
 */
export function cld(
  url,
  {
    w,
    h,
    trim,
    crop,
    ar,
    pad,
    background,
    fit = true,
    limit = false,
    quality = "auto",
    format = "auto",
    gravity,
    when,
  } = {}
) {
  if (!isCloudinary(url)) return url;

  const chain = [];

  // 0. Trim the uniform border off the source, BEFORE every other step, so a
  //    crop or a pad below measures the artwork rather than the artwork plus
  //    its bleed. This is what the brand lockups are delivered with: both
  //    master files are exported with a wide transparent margin (the wordmark
  //    is 2073x758 around 1923x502 of ink), and an <img> of the raw canvas
  //    reserves a box a third of which is empty — so the lockup reads small in
  //    a masthead sized for the art. `e_trim` gives back the tight framing the
  //    slots were measured against; see brand.logoAspect.
  if (trim) chain.push(typeof trim === "number" ? `e_trim:${trim}` : "e_trim");

  // 1. Source crop, in the original image's own pixels. Used by the PDP stage
  //    crops recorded per product in PRODUCTS.md.
  if (crop && num(crop.w) && num(crop.h)) {
    chain.push(
      `c_crop,x_${num(crop.x) ?? 0},y_${num(crop.y) ?? 0},w_${num(crop.w)},h_${num(crop.h)}`
    );
  }

  // 2. Aspect-ratio step. A `gravity` FILLS the frame: "auto" lets Cloudinary
  //    hunt for the subject, "center" simply takes the middle — which is what a
  //    centred pack in a lifestyle scene wants, and it is deterministic, so the
  //    eight products in a row crop the same way. Without a gravity the art is
  //    padded onto a ground sampled from its own edges (`b_auto`), which is
  //    what keeps a flat label or a transparent-corner shot from being sliced.
  //    `background` overrides that sampled ground: the brand mark is gold line
  //    art on nothing at all, and squaring it up on `b_auto` would paint an
  //    opaque plate behind a logo whose whole point is that it has none.
  //    `when` makes the fill conditional on the SOURCE's shape, evaluated by
  //    Cloudinary against the file itself (`if_ar_gte_0.9/…/if_end`): a
  //    photograph is cropped around its subject only when the crop would not
  //    gut it, and arrives whole otherwise, so the browser can show it whole.
  //    A whole picture is shown CONTAINED in the frame, so at a given width it
  //    needs no more pixels than the frame's box at that width holds: the
  //    `if_else` branch fits it inside `w x w/ratio` — a square slide for a
  //    1440px-wide 4:1 band arrives at 360px, not at its 1254px master.
  if (ar) {
    if (gravity && when) {
      chain.push(`if_${when}`, `c_fill,g_${gravity},ar_${ar}`);
      const frame = arValue(ar);
      const width = num(w);
      if (frame && width) {
        chain.push("if_else", `c_limit,w_${width},h_${Math.max(1, Math.round(width / frame))}`);
      }
      chain.push("if_end");
    } else if (gravity) chain.push(`c_fill,g_${gravity},ar_${ar}`);
    else if (pad) chain.push(`c_pad,ar_${ar},b_${background || "auto"}`);
  }

  // 3. Delivery. `c_fit` only makes sense once both dimensions are known — with
  //    a single dimension Cloudinary already scales proportionally. `c_limit`
  //    is that same proportional scale with a floor: it will shrink a source to
  //    the asked-for width but never stretch one past its own pixels, so a
  //    request for more than the master holds returns the master rather than an
  //    interpolated blur that costs more bytes than the sharp original.
  const width = num(w);
  const height = num(h);
  const delivery = [`f_${format}`, `q_${quality}`];
  if (width) delivery.push(`w_${width}`);
  if (height) delivery.push(`h_${height}`);
  if (width && height && fit) delivery.push("c_fit");
  else if (width && limit) delivery.push("c_limit");
  chain.push(delivery.join(","));

  const [origin, rest] = url.split("/upload/");
  return `${origin}/upload/${chain.join("/")}/${rest}`;
}

// Two decimals is finer than any upload's shape needs, and keeps the URLs (and
// with them the CDN's cache keys) stable. Rounded outward, so a bound never
// shuts out the shape it was computed from.
const floor2 = (value) => Math.floor(value * 100 + 1e-6) / 100;
const ceil2 = (value) => Math.ceil(value * 100 - 1e-6) / 100;

/**
 * A range of source shapes (width / height, as `cropRange()` returns it) as a
 * Cloudinary condition for `cld({ when })`: `ar_gte_0.9`, `ar_lte_1.25`, or
 * both joined by `_and_`. "" for a range that admits every shape.
 *
 * @param {{min?: number, max?: number}} range
 * @returns {string}
 */
export const arCondition = ({ min = 0, max = Infinity } = {}) => {
  const parts = [];
  if (min > 0 && Number.isFinite(min)) parts.push(`ar_gte_${floor2(min)}`);
  if (max > 0 && Number.isFinite(max)) parts.push(`ar_lte_${ceil2(max)}`);
  return parts.join("_and_");
};

// One transformation component: comma-separated `x_value` parameters, e.g.
// `c_pad,ar_1:1,b_auto` or `f_auto,q_auto,w_900`. A version (`v1789080365`)
// has no underscore and a public id ends in a file name, so neither matches.
const TRANSFORM_SEGMENT = /^[a-z]{1,3}_[^/,]+(,[a-z]{1,3}_[^/,]+)*$/;

/**
 * The untransformed upload behind a delivery URL — the `cld()` chain stripped
 * back off. Used as the recovery source when a derived image fails to load:
 * Cloudinary builds every transformation on first request, and that build can
 * fail (a timeout, a rate limit, a transient 5xx) while the original upload,
 * which is a plain stored file, still serves. A non-Cloudinary URL, or one
 * with no chain to strip, is returned unchanged.
 */
export const originalUpload = (url) => {
  if (!isCloudinary(url)) return url;
  const [origin, rest] = url.split("/upload/");
  const parts = rest.split("/");
  let i = 0;
  // Never strip the last segment: that is the asset itself.
  while (i < parts.length - 1 && TRANSFORM_SEGMENT.test(parts[i])) i += 1;
  return `${origin}/upload/${parts.slice(i).join("/")}`;
};

/**
 * `src`, `srcSet` and `sizes` for a plain <img> that shows an admin-supplied
 * picture whole — an editorial band, a column photograph, a ritual cover —
 * rather than a product on a plate.
 *
 * Those call sites used to hand the browser the raw upload: 1.6-4 MB PNG
 * masters for frames a few hundred pixels wide, which on a phone connection
 * is several seconds of blank panel before the picture appears, and on a poor
 * one a picture that never arrives. This is the delivery rule
 * `CloudinaryImage` already applies, for the elements that have to stay a
 * bare <img> because their own class carries the layout. `limit` stops a rung
 * wider than the master from being upscaled into a bigger, blurrier file.
 *
 * Spread it where the `src` was: `<img {...responsiveImage(url, { sizes })} />`.
 * A URL that is not a Cloudinary upload comes back as a bare `src`, untouched.
 *
 * @param {string} url
 * @param {object} [opts]
 * @param {string} [opts.sizes]     the frame's rendered width, as a `sizes` list
 * @param {number[]} [opts.widths]  the candidate ladder (default SRCSET_WIDTHS)
 * @returns {{ src: string, srcSet?: string, sizes?: string }}
 */
export const responsiveImage = (url, { sizes = "100vw", widths = SRCSET_WIDTHS } = {}) => {
  const clean = typeof url === "string" ? url.trim() : "";
  if (!isCloudinary(clean)) return { src: clean };
  const fallback = widths[Math.floor(widths.length / 2)] || widths[0];
  return {
    src: cld(clean, { w: fallback, limit: true }),
    srcSet: srcSet(clean, widths, { limit: true }),
    sizes,
  };
};

/**
 * A `srcset` string for the given widths. `opts` is passed through to `cld()`,
 * so a crop or an aspect ratio applies identically at every width.
 */
export const srcSet = (url, widths = SRCSET_WIDTHS, opts) =>
  widths.map((w) => `${cld(url, { ...opts, w })} ${w}w`).join(", ");

// ─── Video ───────────────────────────────────────────────────────────────────
//
// THE SAME DELIVERY RULE, FOR A FILM. A video uploaded to Cloudinary is a
// master too, and the hero plays one on the front page of every visit. The
// chain `cldVideo()` inserts was measured on Cloudinary's own demo clip
// (`sea_turtle.mp4`, 15s, 1920x1080, 27.9 MB as uploaded):
//
//   ac_none      no audio track. A background film is silent by contract, so
//                a soundtrack nobody can hear is not sent;
//   q_auto       the bitrate the picture needs: 3.6 MB at the same 1920x1080;
//   w_ h_ c_limit  a ceiling on the LONGER side, whichever way round the film
//                was shot, and never an upscale — 1280 for a phone is 720p
//                and 1.8 MB.
//
// `f_auto` is deliberately NOT emitted. The container stays the one the
// merchant uploaded (an .mp4 plays everywhere), so the one thing that would
// vary by browser is never the thing that decides whether the hero plays.
//
// A first request for a derived film is transcoded on the spot, and a large
// upload can fail that first time; callers keep the untouched URL and fall back
// to it (see `home/HeroVideo`), exactly as `originalUpload` is the recovery for
// a derived image.

/** A Cloudinary VIDEO delivery URL. `isCloudinary` deliberately matches images only. */
export const isCloudinaryVideo = (url) =>
  typeof url === "string" && /res\.cloudinary\.com\/[^/]+\/video\/upload\//.test(url);

/**
 * A Cloudinary video, delivered for a silent background loop. Anything that is
 * not a Cloudinary video URL is returned exactly as given.
 *
 * @param {string} url
 * @param {object} [opts]
 * @param {number} [opts.size]  the ceiling on the film's longer side, in px
 * @returns {string}
 */
export const cldVideo = (url, { size } = {}) => {
  if (!isCloudinaryVideo(url)) return url;
  const chain = ["ac_none", "q_auto"];
  const n = num(size);
  if (n) chain.push(`w_${n}`, `h_${n}`, "c_limit");
  const [origin, rest] = url.split("/upload/");
  return `${origin}/upload/${chain.join(",")}/${rest}`;
};

/**
 * A STILL of a Cloudinary video, as a JPEG — or "" for any other link, which
 * has no frame this file can name without fetching the film.
 *
 * Cloudinary renders a frame of a video as an image when the URL asks for an
 * image's extension, and with no start offset it takes the MIDDLE of the film:
 * a frame that stands for the whole of it, where the first one is often the
 * black of a fade-in. That is what a shopper who asked for less motion sees
 * instead of the film, and what everyone else sees while it loads.
 *
 * @param {string} url
 * @param {object} [opts]
 * @param {number} [opts.size]  the ceiling on the frame's longer side, in px
 * @returns {string}
 */
export const cldVideoFrame = (url, { size } = {}) => {
  if (!isCloudinaryVideo(url)) return "";
  // A link copied from the media library may carry a query (`?_a=…`); the
  // extension to swap is the one on the path, not on the query.
  const cut = url.search(/[?#]/);
  const path = cut >= 0 ? url.slice(0, cut) : url;
  const tail = cut >= 0 ? url.slice(cut) : "";
  const [origin, rest] = path.split("/upload/");
  const still = /\.[a-z0-9]{2,5}$/i.test(rest)
    ? rest.replace(/\.[a-z0-9]{2,5}$/i, ".jpg")
    : `${rest}.jpg`;
  const chain = ["q_auto"];
  const n = num(size);
  if (n) chain.push(`w_${n}`, `h_${n}`, "c_limit");
  return `${origin}/upload/${chain.join(",")}/${still}${tail}`;
};

const cloudinary = {
  isCloudinary,
  isCloudinaryVideo,
  cld,
  arCondition,
  cldVideo,
  cldVideoFrame,
  srcSet,
  originalUpload,
  responsiveImage,
  SRCSET_WIDTHS,
};
export default cloudinary;
