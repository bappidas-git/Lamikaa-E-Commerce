// =============================================================================
// observeFrame — one ResizeObserver for every framed picture on the page
// =============================================================================
// A grid of cards is dozens of pictures; one observer with a lookup is cheaper
// than one observer each. Callers read boxes and write styles that cannot
// change the box they observe (object-fit never changes an image's own size;
// absolutely positioned bands take no room), so a callback cannot loop.
//
// Returns the function that stops observing. Where there is no ResizeObserver
// (a test DOM, a very old browser) it observes nothing and returns a no-op:
// the picture is still framed once, when it loads.
// =============================================================================

let sharedObserver = null;
const callbacks = new WeakMap();

const observeFrame = (element, callback) => {
  if (!element || typeof window === "undefined" || typeof window.ResizeObserver !== "function") {
    return () => {};
  }
  if (!sharedObserver) {
    sharedObserver = new window.ResizeObserver((entries) => {
      entries.forEach((entry) => callbacks.get(entry.target)?.());
    });
  }
  callbacks.set(element, callback);
  sharedObserver.observe(element);
  return () => {
    callbacks.delete(element);
    sharedObserver?.unobserve(element);
  };
};

export default observeFrame;
