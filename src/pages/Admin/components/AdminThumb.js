import React, { useState } from "react";
import CloudinaryImage from "../../../components/ui/CloudinaryImage";
import { retryOriginalUpload } from "../../../utils/helpers";

// =============================================================================
// AdminThumb — a picture in a small admin well (a table avatar, a field preview)
// =============================================================================
//
// Framed by the storefront's own rule (`CloudinaryImage`), so the admin shows a
// picture the way the storefront will draw it. A dead link is retried once as
// the original upload, then gives way to the well's own icon: the storefront's
// 400px "No Image" plate, shrunk into a 40px well, is only a grey smudge.
//
//   <Avatar variant="rounded" sx={{ width: 48, height: 48 }}>
//     <AdminThumb src={product.images?.[0]} size={48} fallback={<Icon icon="mdi:package-variant" />} />
//   </Avatar>
//
// `fallback` is drawn when there is no link, `broken` (default: `fallback`)
// when the link does not load. The well itself owns the shape and the clip.
// =============================================================================

const AdminThumb = ({ src, size, fallback = null, broken = fallback }) => {
  const link = typeof src === "string" ? src.trim() : "";
  const [dead, setDead] = useState("");
  if (!link) return fallback;
  if (dead === link) return broken;
  return (
    <CloudinaryImage
      fill
      src={link}
      alt=""
      widths={[size * 2, size * 3]}
      sizes={`${size}px`}
      onError={(event) => {
        if (!retryOriginalUpload(event.currentTarget)) setDead(link);
      }}
    />
  );
};

export default AdminThumb;
