// What changes when the app is used with a finger instead of a mouse.
const device = globalThis.navigator ?? {};
export const touch = !!globalThis.matchMedia?.("(hover: none)").matches;

export const tapOrDrag = touch
  ? "Tap a part to add it, then drag it into place."
  : "Click a part to add it, or drag it onto the baseplate.";

// iPads report themselves as Macs, but no Mac has a touchscreen.
export function isIOS({ platform = "", maxTouchPoints = 0 }) {
  return (
    /iPhone|iPad|iPod/.test(platform) ||
    (/Mac/.test(platform) && maxTouchPoints > 1)
  );
}

// Swap the words about clicks and keys for ones about taps. index.html holds
// both, with the words for touch in data-touch.
export function adaptPage(page = document, finger = touch, info = device) {
  if (finger)
    for (const el of page.querySelectorAll("[data-touch]"))
      el.textContent = el.dataset.touch;
  // iOS grays out files whose extension it doesn't know. Reading a file checks
  // what it is anyway.
  if (isIOS(info))
    for (const input of page.querySelectorAll('input[accept^=".gridstow"]'))
      input.removeAttribute("accept");
}

// The point closest to a finger, or -1 if none is within reach.
export function nearestPoint([x, y], points, reach) {
  const distances = points.map((p) => Math.hypot(p[0] - x, p[1] - y));
  const nearest = Math.min(...distances);
  return nearest <= reach ? distances.indexOf(nearest) : -1;
}

// The part of a photo that a magnifier shows, centered on a point. `scale` is
// the number of screen pixels per photo pixel before magnifying.
export function magnified([x, y], scale, diameter, zoom = 3) {
  const span = diameter / (scale * zoom);
  return [x - span / 2, y - span / 2, span, span];
}
