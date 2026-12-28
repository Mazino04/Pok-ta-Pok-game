// Finds one of our own invite codes in a camera picture. Works in every browser, with nothing to download.
import { SIZE, readGrid } from './qr.ts';

type Point = { x: number; y: number };

/** `grey` is a picture of `w` by `h`, one brightness for each point. Returns the text of the code, or null. */
export function findCode(grey: Uint8Array | Uint8ClampedArray, w: number, h: number): string | null {
  // Dark or light, against the average around each point, so that shadows and bright screens do not matter.
  const sum = new Float64Array((w + 1) * (h + 1)), dark = new Uint8Array(w * h), r = Math.round(w / 10);
  for (let y = 0; y < h; y++) for (let x = 0, row = 0; x < w; x++) { row += grey[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const x0 = Math.max(0, x - r), x1 = Math.min(w, x + r), y0 = Math.max(0, y - r), y1 = Math.min(h, y + r);
    const all = sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0];
    dark[y * w + x] = grey[y * w + x] < (all / ((x1 - x0) * (y1 - y0))) * 0.93 ? 1 : 0;
  }
  const isDark = (x: number, y: number) => { const i = Math.round(x), j = Math.round(y); return i >= 0 && j >= 0 && i < w && j < h && dark[j * w + i] === 1; };

  /** Whether five runs of dark and light have the 1:1:3:1:1 of a corner square. Returns the size of one small square, or 0. */
  const square = (n: number[]) => {
    const unit = (n[0] + n[1] + n[2] + n[3] + n[4]) / 7;
    return unit >= 1 && [1, 1, 3, 1, 1].every((want, i) => Math.abs(n[i] - want * unit) < unit * (want === 3 ? 1.2 : 0.75)) ? unit : 0;
  };
  /** Measures the runs both ways from a point, and moves the point to their middle. */
  const across = (p: Point, dx: number, dy: number) => {
    const runs = [0, 0, 0, 0, 0], ends = [0, 0];
    for (const way of [1, -1]) {
      let at = way > 0 ? 0 : 1, run = 2;
      for (; run >= 0 && run <= 4 && at < w; at++) {
        const on = isDark(p.x + dx * at * way, p.y + dy * at * way);
        if (on !== (run % 2 === 0)) { run += way; if (run < 0 || run > 4) break; }
        runs[run]++;
      }
      ends[way > 0 ? 0 : 1] = way > 0 ? at : at - 1;
    }
    const unit = square(runs), off = (ends[0] - 1 - ends[1]) / 2;
    return unit ? { unit, x: p.x + dx * off, y: p.y + dy * off } : null;
  };

  const corners: (Point & { unit: number; seen: number })[] = [];
  for (let y = 0; y < h; y += 2) {
    const n = [0, 0, 0, 0, 0];
    let on = 0;
    for (let x = 0; x <= w; x++) {
      const v = x < w ? dark[y * w + x] : 1 - on;
      if (v === on) { n[4]++; continue; }
      if (on && square(n)) {
        const down = across({ x: x - n[4] - n[3] - n[2] / 2, y }, 0, 1), side = down && across(down, 1, 0);
        if (side) {
          const near = corners.find((c) => Math.hypot(c.x - side.x, c.y - side.y) < side.unit * 3);
          if (near) near.seen++; else corners.push({ x: side.x, y: side.y, unit: (side.unit + down.unit) / 2, seen: 1 });
        }
      }
      n.shift();
      n.push(1);
      on = v;
    }
  }

  // The three corner squares make a triangle with two equal sides at a right angle.
  const best = corners.sort((a, b) => b.seen - a.seen).slice(0, 7);
  for (const a of best) for (const b of best) for (const c of best) {
    if (a === b || b === c || a === c) continue;
    const ux = b.x - a.x, uy = b.y - a.y, vx = c.x - a.x, vy = c.y - a.y, u = Math.hypot(ux, uy), v = Math.hypot(vx, vy);
    if (ux * vy - uy * vx <= 0 || Math.max(u, v) > Math.min(u, v) * 1.5 || Math.abs(ux * vx + uy * vy) > u * v * 0.4) continue; // b is to the right of a, c below
    if (u < a.unit * 14 || u > a.unit * 50) continue;
    // The small square near the fourth corner shows how the picture leans. Look for it where a flat code would have it.
    const span = SIZE - 7, lean = (SIZE - 10) / span, gx = a.x + (ux + vx) * lean, gy = a.y + (uy + vy) * lean;
    const sx = ux / span, sy = uy / span, tx = vx / span, ty = vy / span;
    const mark = (x: number, y: number) => {
      let good = 0;
      for (let j = -2; j <= 2; j++) for (let i = -2; i <= 2; i++) if (isDark(x + sx * i + tx * j, y + sy * i + ty * j) === (Math.max(Math.abs(i), Math.abs(j)) !== 1)) good++;
      return good;
    };
    const fits: (Point & { good: number; far: number })[] = [];
    for (let j = -8; j <= 8; j += 0.5) for (let i = -8; i <= 8; i += 0.5) {
      const x = gx + sx * i + tx * j, y = gy + sy * i + ty * j, good = mark(x, y);
      if (good >= 22) fits.push({ x, y, good, far: Math.hypot(i, j) });
    }
    fits.sort((p, q) => q.good - p.good || p.far - q.far);
    // Points that fit equally well lie around the true middle.
    const top = fits.filter((f) => f.good === fits[0].good && Math.hypot(f.x - fits[0].x, f.y - fits[0].y) < a.unit * 1.5);
    const middle = { x: top.reduce((s, f) => s + f.x, 0) / top.length, y: top.reduce((s, f) => s + f.y, 0) / top.length };
    for (const d of [...(top.length ? [middle] : []), { x: gx, y: gy }]) {
      const place = flatten([[3.5, 3.5], [SIZE - 3.5, 3.5], [3.5, SIZE - 3.5], [SIZE - 6.5, SIZE - 6.5]], [a, b, c, d]);
      const text = place && readGrid(Array.from({ length: SIZE }, (_, row) => Array.from({ length: SIZE }, (_, col) => { const p = place(col + 0.5, row + 0.5); return isDark(p.x, p.y); })));
      if (text) return text;
    }
  }
  return null;
}

/** From places on a flat code to places in the picture, given four of them. */
function flatten(from: [number, number][], to: Point[]): ((x: number, y: number) => Point) | null {
  const m = from.flatMap(([x, y], i) => [[x, y, 1, 0, 0, 0, -x * to[i].x, -y * to[i].x, to[i].x], [0, 0, 0, x, y, 1, -x * to[i].y, -y * to[i].y, to[i].y]]);
  for (let c = 0; c < 8; c++) {
    const pick = m.slice(c).reduce((b, row, i) => (Math.abs(row[c]) > Math.abs(m[b][c]) ? c + i : b), c);
    if (Math.abs(m[pick][c]) < 1e-9) return null;
    [m[c], m[pick]] = [m[pick], m[c]];
    for (let r = 0; r < 8; r++) if (r !== c) { const k = m[r][c] / m[c][c]; for (let i = c; i < 9; i++) m[r][i] -= k * m[c][i]; }
  }
  const [a, b, c, d, e, f, g, h] = m.map((row, i) => row[8] / row[i]);
  return (x, y) => { const w = g * x + h * y + 1; return { x: (a * x + b * y + c) / w, y: (d * x + e * y + f) / w }; };
}

const SIDE = 480; // enough for a code that fills a third of the picture

/** Shows the camera in `video` and calls `found` with the text of each code it sees. Returns a way to stop. */
export async function scan(video: HTMLVideoElement, found: (text: string) => void): Promise<() => void> {
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1280 }, height: { ideal: 720 } } });
  const stop = () => {
    clearInterval(timer);
    stream.getTracks().forEach((t) => t.stop());
    video.srcObject = null;
  };
  const canvas = document.createElement('canvas'), g = canvas.getContext('2d', { willReadFrequently: true })!, grey = new Uint8Array(SIDE * SIDE);
  canvas.width = canvas.height = SIDE;
  let last = '';
  const timer = setInterval(() => {
    const { videoWidth: w, videoHeight: h } = video, size = Math.min(w, h);
    if (!size) return;
    g.drawImage(video, (w - size) / 2, (h - size) / 2, size, size, 0, 0, SIDE, SIDE);
    const { data } = g.getImageData(0, 0, SIDE, SIDE);
    for (let i = 0; i < grey.length; i++) grey[i] = (data[i * 4] * 3 + data[i * 4 + 1] * 6 + data[i * 4 + 2]) / 10;
    const text = findCode(grey, SIDE, SIDE);
    if (text && text !== last) found(last = text);
  }, 120);
  video.srcObject = stream;
  await video.play().catch(() => {}); // stopped again before it began
  return stop;
}
