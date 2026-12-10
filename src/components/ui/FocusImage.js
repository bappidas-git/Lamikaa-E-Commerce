import React, { forwardRef } from "react";
import CloudinaryImage from "./CloudinaryImage";
import { SRCSET_WIDTHS } from "../../utils/cloudinary";

// =============================================================================
// FocusImage — a PHOTOGRAPH, cropped around its subject (or shown whole)
// =============================================================================
//
// The editorial photographs — a ritual's scene, a page's opening band, a column
// picture — framed by the rule for photographs (utils/imageFrame.js): Cloudinary
// crops the picture around its subject to the shape it is actually drawn at, so
// whatever an admin uploads, the face, the pack or the hands it was taken for
// stay in frame rather than whatever happened to be in the middle. And when the
// crop would gut it — a square slide with a headline, uploaded for a 4:1 band —
// it is shown whole instead, its own edges continued across the frame, the way
// every product picture is.
//
// This is `CloudinaryImage` with `fit="focus"`, named for what it is. The
// `className` sizes the FRAME the picture fills (`width/height: 100%`, a block,
// or `fill` to lay it over a positioned parent); the picture inside is the
// component's to place.
//
//   <FocusImage className={styles.image} src={url} sizes="…" alt="" loading="lazy" />
//
// A broken link falls back the way every storefront picture does
// (`onImageError`: the untransformed upload, then the placeholder), unless the
// caller passes its own `onError`. `whole={false}` is for a backdrop, which
// always fills.
// =============================================================================

const FocusImage = forwardRef(function FocusImage(
  { src, sizes = "100vw", widths = SRCSET_WIDTHS, alt = "", ...rest },
  ref
) {
  return (
    <CloudinaryImage
      ref={ref}
      fit="focus"
      src={src}
      sizes={sizes}
      widths={widths}
      alt={alt}
      {...rest}
    />
  );
});

export default FocusImage;
