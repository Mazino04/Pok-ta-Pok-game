// Chrome squeezes an installed app for a moment when a swipe brings up the phone's own bars. The game keeps its size meanwhile, or everything would jump.

interface Size { w: number; h: number }
/** Phone bars are at most this thick, in CSS pixels. Keyboards, split screens and turning the phone change more. */
const BARS = 90;
/** A smaller window that lasts this long is no swipe, so the game fits itself to it. */
const WAIT_MS = 4000;
const ZONE = ['--top', '--safe-bottom', '--safe-left', '--safe-right', '--side'];

/** Whether a window went from `full` to `now` only because the phone's bars came up. */
export const barsOnly = (full: Size, now: Size) => {
  const w = full.w - now.w, h = full.h - now.h;
  return w >= 0 && h >= 0 && w + h > 0 && w <= BARS && h <= BARS;
};

let timer = 0;
/** Whether the game is keeping its size in a squeezed window. */
export const squeezed = () => timer > 0;

export function keepSteady() {
  const root = document.documentElement, { body } = document;
  const size = (): Size => ({ w: innerWidth, h: innerHeight });
  const zone = () => ZONE.map((name) => getComputedStyle(root).getPropertyValue(name));
  let full = size(), safe = zone();
  const fit = () => {
    clearTimeout(timer);
    timer = 0;
    body.removeAttribute('style');
    for (const name of ZONE) root.style.removeProperty(name);
    full = size();
    safe = zone();
  };
  addEventListener('resize', () => {
    if (!barsOnly(full, size())) return fit();
    if (timer) return;
    timer = window.setTimeout(fit, WAIT_MS);
    // With a transform, everything fixed is placed by the body instead of by the window.
    body.style.cssText = `width: ${full.w}px; height: ${full.h}px; transform: translate(0)`;
    ZONE.forEach((name, i) => root.style.setProperty(name, safe[i]));
  });
}
