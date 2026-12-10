import React, { forwardRef, useCallback, useEffect, useLayoutEffect, useRef } from "react";
import { cld, isCloudinary, srcSet, SRCSET_WIDTHS } from "../../utils/cloudinary";
import { PLACEHOLDER_IMG, onImageError } from "../../utils/helpers";
import {
  FRAME_TOLERANCE,
  SIDE_TOLERANCE,
  focusLayout,
  frameLayout,
  groundMatters,
} from "../../utils/imageFrame";
import { GROUND_WAIT, askGround, groundProbe, knownGround } from "../../utils/pictureGround";
import observeFrame from "../../utils/observeFrame";
import useFocusImage from "../../hooks/useFocusImage";
import styles from "./CloudinaryImage.module.css";

// =============================================================================
// CloudinaryImage — one responsive <img>, with the delivery AND framing rules
// built in
// =============================================================================
//
// DELIVERY. A raw upload URL is never served at full size: the covers are
// multi-megapixel and the wordmark master is 2073x758. `cld()` inserts
// `f_auto,q_auto,w_…` after `/upload/`, and `srcSet()` offers the real layout
// widths, so the browser picks the file it needs. Anything that is not a
// Cloudinary upload URL — a placeholder host, an admin-typed link, a data URI —
// passes through untouched and simply gets no srcset. Callers never have to ask
// where an image came from.
//
// FRAMING — `fit="smart"`, THE DEFAULT. Every picture on this storefront is a
// link an admin pasted, of whatever shape the admin had, and it is shown in
// frames of other shapes. Deciding at the server how to reconcile the two
// (`c_pad` on one surface, `c_fill` on the next) is what made one product photo
// look right in the hero, zoomed on its own page and banded in every menu.
// Smart framing delivers the picture at ITS OWN shape and lets the browser,
// which knows both shapes, apply one rule (utils/imageFrame.js):
//
//   * filling the frame costs only margin → it fills: at most `tolerance` off
//     the top and foot of a picture taller than the frame (where a pump or a
//     cap stands), `sideTolerance` off the sides of one wider than it (where
//     there is only the scene around the pack);
//   * otherwise the whole picture is shown, and the room around it is painted
//     with the picture's own edges, continued and softened — no sampled band,
//     no seam, nothing cut, whatever was uploaded.
//
// The picture is held invisible for the instant between its bytes arriving and
// that decision being made (one layout pass, in the load handler, before the
// browser paints), so nobody ever sees it framed the wrong way first. The
// decision is re-made whenever the frame changes size.
//
// ONE FIT ALSO ASKS WHAT THE PICTURE HOLDS: a square in a 4:5 frame fills when
// it is a photograph that runs to its edges, and is shown whole when it stands
// on a plain ground, where continuing its edges costs nothing and filling could
// cut its pack. Shapes cannot say which, so the frame asks Cloudinary for a
// trimmed probe of the picture (utils/pictureGround.js) and holds the picture
// for the answer — one small request, made only for that fit, once a visit. An
// answer that is slow (GROUND_WAIT) or never comes lets the picture fill.
//
// THE FRAME HAS TO HAVE A SHAPE. `aspectRatio` reserves the box before the bytes
// arrive; `plate` makes the wrapper an `.sf-plate` (1:1 unless `aspectRatio`
// says otherwise); `fill` lays the wrapper over its positioned parent — which is
// how a picture goes INTO an existing plate, card or stage whose own CSS owns
// the shape. Without any of them the picture sizes itself, and smart framing has
// nothing to do (the frame IS the picture's shape).
//
// FRAMING — `fit="focus"`, FOR PHOTOGRAPHS. A ritual's scene, a page's opening
// band, a column picture: the frame is the composition, so the picture fills
// it, cropped by Cloudinary around its SUBJECT (`c_fill,g_auto`) to the frame's
// measured shape — a face survives a wide card instead of being cut at the eyes
// by a centred crop. A crop that would gut the picture (a square slide in a 4:1
// band) is refused at the server, and the picture arrives whole and is framed
// exactly like a product picture: contained, its edges continued. `whole={false}`
// turns that off for a backdrop, which always fills. See hooks/useFocusImage.js
// and utils/imageFrame.js.
//
// WHERE A WHOLE PICTURE SITS is the frame's to say, through the inherited CSS
// custom property `--sf-picture-align`: 0 at the start (left / top), 0.5 centred
// (the default), 1 at the end. A band whose panel rises into its lower-left
// corner sets 1 at the widths where the panel overlaps, and the picture moves
// clear of it. It is read each time the frame is measured and whenever the
// window resizes, so a media query can change it.
//
// `fit="cover"` and `fit="contain"` are still here for the rest: a full-bleed
// backdrop with a merchant-chosen focal point, the admin's media manager. Those,
// and only those, honour `ar` / `pad` / `gravity` — in smart mode the delivered
// file is never reshaped, because the reshaping is the bug.
//
// `priority` is for the one image above the fold (the hero, a PDP stage): eager
// loading plus `fetchpriority="high"`. The attribute is spelled in LOWERCASE
// deliberately — React 18.2 does not know the camelCase `fetchPriority` prop and
// warns on it, while the lowercase spelling passes straight through to the DOM.
//
// A broken URL falls back to the untransformed upload, then to the inline SVG
// placeholder (`onImageError` is loop-guarded), so a dead link degrades to an
// on-palette well rather than to a browser's broken-image glyph. A caller's own
// `onError` REPLACES that chain (a full-screen backdrop wants no "No Image"
// plate); call `onImageError(event)` from it to keep the chain as well.
// =============================================================================

// `useLayoutEffect` warns when rendered without a DOM; nothing here renders on a
// server today, but a component this low in the tree should not be the reason a
// future prerender is noisy.
const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Every style property a band is given, so a re-frame (a frame that turned from
// portrait to landscape, say) never leaves a stale `left` beside a new `top`.
const BAND_PROPS = [
  "top",
  "right",
  "bottom",
  "left",
  "width",
  "height",
  "backgroundImage",
  "backgroundSize",
  "backgroundPosition",
  "filter",
];

const cssLength = (value) => (typeof value === "number" ? `${value}px` : value);

const paintBand = (node, box, blur, url) => {
  if (!node) return;
  const { style } = node;
  BAND_PROPS.forEach((prop) => {
    style[prop] = "";
  });
  if (!box || !url) return;
  Object.entries(box).forEach(([prop, value]) => {
    style[prop] = cssLength(value);
  });
  // A delivery URL never holds a quote, but an admin-typed one could.
  const image = `url("${String(url).replace(/["\\\n]/g, encodeURIComponent)}")`;
  // The same picture once per background layer the band is laid out with (see
  // extensionBands: one level with the picture, one filling past the frame).
  const layers = String(box.backgroundSize || "").split(",").length;
  style.backgroundImage = Array.from({ length: layers }, () => image).join(", ");
  style.filter = `blur(${blur}px)`;
};

// Where a whole picture sits along its frame's spare room, from the frame's own
// (inherited) `--sf-picture-align`; the centre when nothing says otherwise.
const readAlign = (node) => {
  if (typeof window === "undefined" || typeof window.getComputedStyle !== "function") return 0.5;
  const value = parseFloat(window.getComputedStyle(node).getPropertyValue("--sf-picture-align"));
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0.5;
};

const assignRef = (ref, node) => {
  if (typeof ref === "function") ref(node);
  else if (ref) ref.current = node;
};

const CloudinaryImage = forwardRef(function CloudinaryImage(
  {
    src: link,
    alt = "",
    widths = SRCSET_WIDTHS,
    sizes = "100vw",
    aspectRatio,
    fit = "smart",
    tolerance = FRAME_TOLERANCE,
    sideTolerance = SIDE_TOLERANCE,
    whole = true,
    fill = false,
    plate = false,
    crop,
    ar,
    pad,
    gravity,
    limit = false,
    priority = false,
    placeholder = false,
    className = "",
    imgClassName = "",
    style,
    onError = onImageError,
    onLoad,
    ...rest
  },
  ref
) {
  // The link as an admin typed it, less any stray spaces. A field holding only
  // spaces is no picture at all, and gets the placeholder like an empty one; a
  // photograph would otherwise ask for no file, and wait for a load or an error
  // that never comes, invisible.
  const src = typeof link === "string" ? link.trim() : link;
  const smart = fit === "smart";
  const focus = fit === "focus";
  // Both are framed in the browser, once the picture's shape is known: the
  // fit is decided per frame, and the extension bands are drawn when needed.
  const framed = smart || focus;
  // Smart framing is decided in the browser, so the file keeps its own shape:
  // a source crop (which an admin recorded on purpose) still applies, a reshape
  // never does. `limit` because a rung wider than the master would only be an
  // upscale — a bigger, blurrier file of the same picture.
  const transform = smart ? { crop, limit: true } : { crop, ar, pad, gravity, limit };
  const cloudinary = isCloudinary(src);

  // The `src` fallback is a MIDDLE width, not the largest: it is only used by
  // browsers that ignore srcset, and handing those the 1920 file is a penalty
  // paid by exactly the clients least able to afford it.
  const fallbackWidth = widths[Math.floor(widths.length / 2)] || widths[0];
  let resolved = src ? cld(src, { ...transform, w: fallbackWidth }) : PLACEHOLDER_IMG;
  let set = src && cloudinary ? srcSet(src, widths, transform) : undefined;

  // A photograph's crop waits for its frame to be measured (before the first
  // paint); until then nothing is fetched, so no second file is ever asked for.
  const photo = useFocusImage(focus ? src : "", { widths, sizes, whole });
  if (focus && src) {
    resolved = photo.src;
    set = photo.srcSet;
  }
  // The crop the CURRENT file was asked for, for the frame to compare the
  // delivered shape against — a ref, so `reframe` stays one stable function.
  const cropRef = useRef(photo.crop);
  cropRef.current = photo.crop;
  // The ground probe for the picture as delivered (utils/pictureGround.js): ""
  // when there is none to ask for — a plain link, a source crop, a photograph.
  const probeRef = useRef("");
  probeRef.current = smart ? groundProbe(src, crop) : "";

  const wrapRef = useRef(null);
  const imgRef = useRef(null);
  const bandARef = useRef(null);
  const bandBRef = useRef(null);

  const photoRef = photo.ref;
  const setImgRef = useCallback(
    (node) => {
      imgRef.current = node;
      photoRef.current = node;
      assignRef(ref, node);
    },
    [ref, photoRef]
  );

  // The picture last measured on screen: its size and the file it came from.
  const shownRef = useRef(null);
  // Where that picture was placed (`--sf-picture-align` when it was framed).
  const alignRef = useRef(0.5);
  // The picture (by URL) the frame's current fit was decided for; the probe
  // this frame has asked about, the one whose answer it stopped waiting for,
  // and the timer for that wait.
  const framedRef = useRef("");
  const askedRef = useRef("");
  const waitedRef = useRef("");
  const waitTimerRef = useRef(null);
  // `reframe` as of the last render, for the answers that arrive after it.
  const reframeRef = useRef(null);

  // Measure the two shapes and apply the answer — imperatively, so it lands in
  // the same frame the picture first paints in rather than one render later.
  const reframe = useCallback(() => {
    if (!framed) return;
    const wrap = wrapRef.current;
    const img = imgRef.current;
    if (!wrap || !img) return;
    let shown = null;
    if (img.complete && img.naturalWidth && img.naturalHeight) {
      shown = {
        width: img.naturalWidth,
        height: img.naturalHeight,
        url: img.currentSrc || img.src,
        probe: probeRef.current,
      };
      shownRef.current = shown;
    } else if (!img.complete && wrap.hasAttribute("data-fit")) {
      // A new file is on its way (a new crop for a resized frame) and the
      // browser keeps painting the last one meanwhile, though it reports no
      // size for it. Keep framing that one, or its bands stay where the frame
      // was until the new file lands.
      shown = shownRef.current;
    }
    if (!shown) return;
    const measured = {
      naturalWidth: shown.width,
      naturalHeight: shown.height,
      frameWidth: wrap.clientWidth,
      frameHeight: wrap.clientHeight,
      align: readAlign(wrap),
    };
    alignRef.current = measured.align;
    let ground;
    if (!focus && groundMatters({ ...measured, tolerance, sideTolerance })) {
      ground = knownGround(shown.probe);
      if (!ground && shown.probe && waitedRef.current !== shown.probe) {
        // Ask once, and give the answer GROUND_WAIT ms before filling anyway.
        if (askedRef.current !== shown.probe) {
          const probe = shown.probe;
          askedRef.current = probe;
          clearTimeout(waitTimerRef.current);
          waitTimerRef.current = setTimeout(() => {
            waitedRef.current = probe;
            reframeRef.current?.();
          }, GROUND_WAIT);
          askGround(probe).then(() => {
            if (askedRef.current === probe) clearTimeout(waitTimerRef.current);
            reframeRef.current?.();
          });
        }
        // A picture not framed yet stays held, invisible, until then; one
        // already on screen keeps the fit it has.
        if (framedRef.current !== shown.url) {
          wrap.removeAttribute("data-fit");
          wrap.removeAttribute("data-extend");
          img.style.objectPosition = "";
          paintBand(bandARef.current, null);
          paintBand(bandBRef.current, null);
        }
        return;
      }
    }
    const { fit: chosen, bands, position } = focus
      ? focusLayout({ ...measured, crop: cropRef.current || "", whole })
      : frameLayout({ ...measured, tolerance, sideTolerance, ground });
    wrap.setAttribute("data-fit", chosen);
    img.style.objectPosition = position || "";
    paintBand(bandARef.current, bands?.a, bands?.blur, shown.url);
    paintBand(bandBRef.current, bands?.b, bands?.blur, shown.url);
    if (bands) wrap.setAttribute("data-extend", bands.axis);
    else wrap.removeAttribute("data-extend");
    framedRef.current = shown.url;
  }, [framed, focus, tolerance, sideTolerance, whole]);
  reframeRef.current = reframe;

  // A wait still running when the picture leaves the page has nothing to do.
  useEffect(() => () => clearTimeout(waitTimerRef.current), []);

  // A picture already in the memory cache can be complete before its load event
  // is dispatched; frame it now rather than paint it pending for a frame. Then
  // follow the frame's size for as long as the picture is on the page.
  useIsomorphicLayoutEffect(() => {
    if (!framed) return undefined;
    reframe();
    return observeFrame(wrapRef.current, reframe);
  }, [framed, reframe]);

  // `--sf-picture-align` can change with the window while the frame keeps its
  // size (the opening bands centre a whole picture on a short window, a width
  // the band does not change at), which the size observer never sees. Only a
  // whole picture is placed by it, so only a whole picture is checked.
  useEffect(() => {
    if (!framed || typeof window === "undefined") return undefined;
    const replace = () => {
      const wrap = wrapRef.current;
      if (wrap?.getAttribute("data-fit") === "contain" && readAlign(wrap) !== alignRef.current) {
        reframe();
      }
    };
    window.addEventListener("resize", replace);
    return () => window.removeEventListener("resize", replace);
  }, [framed, reframe]);

  const handleLoad = (event) => {
    reframe();
    const wrap = wrapRef.current;
    const img = imgRef.current;
    if (framed && wrap && img && !(img.naturalWidth && img.naturalHeight)) {
      // Loaded, but with no size of its own (an SVG drawn only to a viewBox,
      // which some browsers report as 0x0): there is no shape to frame, so it
      // is shown contained, with no bands, rather than held invisible.
      wrap.setAttribute("data-fit", "contain");
      wrap.removeAttribute("data-extend");
      img.style.objectPosition = "";
      paintBand(bandARef.current, null);
      paintBand(bandBRef.current, null);
    }
    if (focus) photo.onLoad();
    onLoad?.(event);
  };

  const handleError = (event) => {
    onError?.(event);
  };

  const fitClass = framed ? "" : fit === "cover" ? styles.cover : styles.contain;

  return (
    <span
      ref={wrapRef}
      className={[
        plate ? "sf-plate" : "",
        placeholder ? "sf-placeholder-media" : "",
        styles.wrap,
        fill ? styles.fill : "",
        framed ? styles.framed : "",
        className,
      ]
        .filter(Boolean)
        .join(" ")}
      // `.sf-plate` brings its own 1:1; an explicit ratio still wins, which is
      // what a 4:5 product plate needs.
      style={aspectRatio ? { aspectRatio, ...style } : style}
    >
      {framed ? (
        <>
          <span ref={bandARef} className={styles.band} aria-hidden="true" />
          <span ref={bandBRef} className={styles.band} aria-hidden="true" />
        </>
      ) : null}
      <img
        ref={setImgRef}
        src={resolved}
        srcSet={set}
        sizes={set ? sizes : undefined}
        alt={alt}
        loading={priority ? "eager" : "lazy"}
        decoding={priority ? "sync" : "async"}
        fetchpriority={priority ? "high" : undefined}
        onLoad={handleLoad}
        onError={handleError}
        className={[styles.img, fitClass, imgClassName].filter(Boolean).join(" ")}
        {...rest}
      />
    </span>
  );
});

export default CloudinaryImage;
