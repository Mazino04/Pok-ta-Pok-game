import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qr } from '../client/qr.ts';
import { findCode } from '../client/scan.ts';

test('the invite QR code matches one checked square by square against another QR writer', () => {
  const picture = qr('http://10.19.5.117:2567/?room=TQGWS')!.map((row) => row.map(Number).join('')).join('\n');
  assert.equal(createHash('sha256').update(picture).digest('hex').slice(0, 16), '0889bbae2adc3b81');
  assert.equal(qr('x'.repeat(79)), null);
});

test('a camera picture of the code is read, tilted, blurred and in uneven light, and nothing else is', () => {
  const link = 'https://pok-ta-pok.onrender.com/?room=TQGWS', grid = qr(link)!, W = 480;
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const picture = (turn: number, size: number, lean: number, code = true) => {
    const sharp = new Float64Array(W * W);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const cx = x - W / 2, cy = y - W / 2, deep = 1 + (lean * cx) / W, u = (cx * Math.cos(turn) + cy * Math.sin(turn)) / deep / size + 0.5, v = (cy * Math.cos(turn) - cx * Math.sin(turn)) / deep / size + 0.5;
      const col = Math.floor(u * 33), row = Math.floor(v * 33), paper = Math.abs(u - 0.5) < 0.6 && Math.abs(v - 0.5) < 0.6;
      sharp[y * W + x] = code && grid[row]?.[col] ? 30 : paper ? 225 : 90 + 60 * Math.sin(x / 9) * Math.cos(y / 13);
    }
    return Uint8Array.from(sharp, (_, i) => {
      let sum = 0;
      for (const d of [-W - 1, -W, -W + 1, -1, 0, 1, W - 1, W, W + 1]) sum += sharp[i + d] ?? 90;
      return Math.max(0, Math.min(255, (sum / 9) * (0.55 + (0.45 * (i % W)) / W) + (random() - 0.5) * 24));
    });
  };
  for (const [turn, size, lean] of [[0, 300, 0], [0.2, 260, 0.2], [-0.5, 240, -0.25], [1.5, 200, 0.15], [3.1, 260, 0.3], [0.8, 160, 0]]) assert.equal(findCode(picture(turn, size, lean), W, W), link, `turn ${turn}, size ${size}, lean ${lean}`);
  assert.equal(findCode(picture(0, 300, 0, false), W, W), null);
});
