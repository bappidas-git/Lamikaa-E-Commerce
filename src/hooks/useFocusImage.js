import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import {
  arCondition,
  cld,
  isCloudinary,
  srcSet as buildSrcSet,
  SRCSET_WIDTHS,
} from "../utils/cloudinary";
import { canCrop, coverLoss, cropRange, parseRatio, ratioOf, snapRatio } from "../utils/imageFrame";
import observeFrame from "../utils/observeFrame";

// =============================================================================
// useFocusImage — the delivery half of a PHOTOGRAPH: which file to ask for
// =============================================================================
//
// The rule for photographs (utils/imageFrame.js): a photograph fills its frame,
// cropped around its SUBJECT by Cloudinary (`c_fill,g_auto`) rather than simply
// through its middle — a 4:5 portrait shown in a 16:10 card from the centre
// loses the face it was taken for. But a crop may not gut the picture: one that
// would cut away more than FOCUS_MAX_LOSS of it (a square slide in a 4:1
// letterbox) is refused, unless the picture was composed for the frame's
// orientation, and the picture is then delivered WHOLE for the frame to show
// whole (`ui/CloudinaryImage`, `fit="focus"`).
//
// THE SERVER DECIDES, FROM THE FILE ITSELF. Nobody here knows an upload's shape
// until it has loaded, so the decision is not made here: the URL carries it.
// The crop is wrapped in a Cloudinary condition on the source's own aspect
// ratio (`if_ar_gte_0.9/c_fill,g_auto,ar_2:1/if_end`), built from the range of
// shapes the frame may crop (`cropRange`), so one request returns either the
// subject-centred crop or the untouched picture — never both, never a guess.
//
// The frame is the <img>'s own box, measured before the first paint and
// snapped to one of a few standard shapes, so a page asks Cloudinary for a
// handful of crops rather than one per pixel of window width. The crop is
// re-chosen when the frame changes shape (a breakpoint, a rotated phone).
//
// A frame with no size yet (inside a closed panel, or one that takes its size
// from the picture) gets the picture whole, and is re-cropped only once the
// picture has loaded, a centred cover would actually cut a slice of it, and
// the rule allows cutting it at all. A picture that is not a Cloudinary upload
// is delivered as it is: there is no server to find its subject, so the frame
// decides on its own (`focusLayout`).
//
// `whole: false` is for a BACKDROP — a full-screen ground a card sits on. It is
// always cropped, whatever its shape: a backdrop shown whole would leave the
// screen half empty, and nobody reads one for its content.
//
//   const photo = useFocusImage(url, { sizes: "(min-width: 1025px) 530px, 100vw" });
//   <img ref={photo.ref} src={photo.src} srcSet={photo.srcSet} sizes={photo.sizes}
//        onLoad={photo.onLoad} alt="" />
// =============================================================================

const useIsomorphicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// What a picture delivered whole may lose to a centred cover before it is worth
// fetching the subject-centred crop instead.
const REFOCUS_LOSS = 0.04;

/**
 * The transformation for a crop: the subject-centred fill, conditional on the
 * source being a shape the frame may crop (always, for a backdrop).
 */
export const focusTransform = (crop, { whole = true } = {}) => {
  if (!crop) return { limit: true };
  const when = whole ? arCondition(cropRange(parseRatio(crop))) : "";
  return { ar: crop, gravity: "auto", ...(when ? { when } : {}), limit: true };
};

/**
 * @param {string} url  the photograph as uploaded
 * @param {object} [opts]
 * @param {number[]} [opts.widths]  the srcset ladder (default SRCSET_WIDTHS)
 * @param {string}   [opts.sizes]   the frame's rendered width, as a `sizes` list
 * @param {boolean}  [opts.whole]   false: a backdrop, always cropped
 * @returns {{ ref: object, src?: string, srcSet?: string, sizes?: string,
 *             onLoad: function, crop: string|undefined }}
 */
export default function useFocusImage(
  url,
  { widths = SRCSET_WIDTHS, sizes = "100vw", whole = true } = {}
) {
  const clean = typeof url === "string" ? url.trim() : "";
  const cloudinary = isCloudinary(clean);
  const ref = useRef(null);
  // undefined — not measured yet (nothing is fetched); "" — delivered whole;
  // "W:H" — cropped around the subject to that shape (when the source allows).
  const [crop, setCrop] = useState(undefined);

  const measure = useCallback(() => {
    const img = ref.current;
    if (!img) return;
    const frame = ratioOf(img.clientWidth, img.clientHeight);
    setCrop((current) => {
      if (!frame) return current === undefined ? "" : current;
      const target = snapRatio(frame);
      if (current === undefined) return target;
      if (current === "") {
        const picture = img.complete ? ratioOf(img.naturalWidth, img.naturalHeight) : 0;
        if (!picture) return current;
        // Already whole: ask for the crop only when it would differ visibly
        // from a centred cover, and only when the rule lets it happen at all —
        // otherwise the server would hand back the same whole picture again.
        if (coverLoss(picture, frame) <= REFOCUS_LOSS) return current;
        if (whole && !canCrop(picture, parseRatio(target))) return current;
        return target;
      }
      return target;
    });
  }, [whole]);

  useIsomorphicLayoutEffect(() => {
    if (!cloudinary) return undefined;
    measure();
    return observeFrame(ref.current, measure);
  }, [cloudinary, measure]);

  if (!clean) return { ref, onLoad: measure, crop };
  if (!cloudinary) return { ref, src: clean, onLoad: measure, crop: "" };
  if (crop === undefined) return { ref, onLoad: measure, crop };

  const transform = focusTransform(crop, { whole });
  const fallback = widths[Math.floor(widths.length / 2)] || widths[0];
  return {
    ref,
    src: cld(clean, { ...transform, w: fallback }),
    srcSet: buildSrcSet(clean, widths, transform),
    sizes,
    onLoad: measure,
    crop,
  };
}
