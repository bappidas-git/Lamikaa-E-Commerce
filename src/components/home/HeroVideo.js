import React, { useEffect, useMemo, useRef, useState } from "react";
import { cldVideo } from "../../utils/cloudinary";

// =============================================================================
// HeroVideo — the hero's background film: silent, looping, never in the way
// =============================================================================
//
// NOT `ui/VideoPlayer`. That is a player a shopper presses — a poster, a badge,
// a mute toggle, keyboard seeking. This is a SURFACE: a muted loop behind a
// slide, decoration in the same sense the background picture is, so it has no
// chrome, no focus stop and no name (the backdrop around it is `aria-hidden`).
// Whether it moves is the CAROUSEL's decision, made once for the whole band and
// handed down as `playing` — the pause button, the hidden tab, the band
// scrolled away. This component only carries the decision out.
//
// THE STILL IS UNDERNEATH, AND THE FILM ONLY EVER FADES IN OVER IT. The picture
// (or the frame Cloudinary cuts from the film) is painted in the same layer
// first, and this element stays transparent until the film has actually begun
// to play — so a slow connection, a refused autoplay (iOS Low Power Mode), a
// dead link or a codec the browser lacks all look the same: the still, as if
// the slide had always been a photograph. Nothing ever flashes black.
//
// `frame` is the one exception: where there is no picture to stand in and the
// film may not play (reduced motion, Save-Data, the pause control hidden), the
// element is drawn paused as its own still, loading only what it needs to
// paint a frame.
//
// DELIVERY. A Cloudinary film is delivered silent and capped on its longer side
// (`cldVideo`): the first request for that derivation is transcoded on the
// spot and a large upload can fail it, so on `error` the element falls back to
// the URL exactly as the merchant pasted it — once. If that fails too, the
// element leaves the document, the still is the slide, and `onFail` is told
// (Admin → Home & Hero marks the link it was given as broken).
//
// Admin → Home & Hero draws the same component in its preview and beside the
// field, with `style` rather than the stylesheet's classes, so what the admin
// plays is delivered and recovered exactly as the storefront's film is.
//
// THE RULES A <video> NEEDS TO PLAY ON ITS OWN, EVERYWHERE
//   • muted, as a PROPERTY: React renders the `muted` prop without reflecting
//     it to the attribute, and autoplay policies read the element's state. It
//     is set again before every play() so nothing can race it.
//   • playsInline: iOS otherwise takes a playing video fullscreen.
//   • play() is a promise that rejects when the browser says no. The rejection
//     is the browser's answer, not an error: the still stays up.
//   • preload="none" until the film is asked to play, so slide five's film
//     costs nothing until slide five is on screen.
// =============================================================================

const cx = (...parts) => parts.filter(Boolean).join(" ");

const HeroVideo = ({
  src,
  playing = false,
  frame = false,
  size,
  className = "",
  readyClassName = "",
  style,
  onFail,
}) => {
  const videoRef = useRef(null);
  const delivered = useMemo(() => cldVideo(src, { size }), [src, size]);
  const [current, setCurrent] = useState(delivered);
  // Has the film painted a frame of its own? Until then it is transparent and
  // the still beneath it is the slide. It stays true through a pause, so a
  // paused film keeps showing the frame it stopped on.
  const [shown, setShown] = useState(false);
  const [failed, setFailed] = useState(false);

  // A new link — or the other device's cut, after a resize — is a new film.
  useEffect(() => {
    setCurrent(delivered);
    setShown(false);
    setFailed(false);
  }, [delivered]);

  useEffect(() => {
    const node = videoRef.current;
    if (!node) return;
    node.muted = true;
    node.defaultMuted = true;
    if (playing) {
      const started = node.play();
      if (started && typeof started.catch === "function") {
        // Autoplay refused, or the load interrupted by a pause: the still stays.
        started.catch(() => {});
      }
    } else if (typeof node.pause === "function") {
      node.pause();
    }
  }, [playing, current]);

  if (!current || failed) return null;

  const handleError = () => {
    if (current !== src) {
      setCurrent(src);
      setShown(false);
      return;
    }
    setFailed(true);
    onFail?.();
  };

  return (
    <video
      ref={videoRef}
      className={cx(className, (shown || frame) && readyClassName) || undefined}
      style={style}
      src={current}
      muted
      loop
      playsInline
      preload={playing ? "auto" : frame ? "metadata" : "none"}
      onPlaying={() => setShown(true)}
      onError={handleError}
    />
  );
};

export default HeroVideo;
