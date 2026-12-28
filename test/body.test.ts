import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('the packed body is whole: 17 bones, every point held, every corner real', () => {
  const file = readFileSync(new URL('../client/public/body.bin', import.meta.url)), size = file.readUInt32LE(0);
  const { bones, parts } = JSON.parse(file.toString('utf8', 4, 4 + size));
  assert.equal(bones.length, 17);
  for (const p of [parts.body, parts.eyes]) {
    const at = (offset: number, length: number) => file.subarray(4 + size + offset, 4 + size + offset + length);
    const weight = at(p.skinWeight, p.points * 4), bone = at(p.skinIndex, p.points * 4), corner = at(p.index, p.corners * 2);
    assert.equal(corner.length, p.corners * 2);
    for (let i = 0; i < p.points; i++) assert.equal(weight[i * 4] + weight[i * 4 + 1] + weight[i * 4 + 2] + weight[i * 4 + 3], 255);
    assert.ok(bone.every((b) => b < 17));
    for (let i = 0; i < p.corners; i++) assert.ok(corner.readUInt16LE(i * 2) < p.points);
  }
});

test('the packed crowd is whole: every corner real, feet on the ground, hands with flags in reach', () => {
  const file = readFileSync(new URL('../client/public/crowd.bin', import.meta.url)), size = file.readUInt32LE(0);
  const figures = JSON.parse(file.toString('utf8', 4, 4 + size));
  assert.ok(figures.some((f: { flag: unknown }) => f.flag));
  for (const f of figures) {
    const at = 4 + size;
    for (let i = 0; i < f.corners; i++) assert.ok(file.readUInt16LE(at + f.index + i * 2) < f.points);
    let low = 9, high = 0;
    for (let i = 0; i < f.points; i++) { const y = file.readInt16LE(at + f.position + i * 6 + 2) / 12000; low = Math.min(low, y); high = Math.max(high, y); }
    assert.ok(Math.abs(low) < 0.001 && high > 1.5 && high < 2.5, `from ${low} to ${high}`);
    if (f.flag) assert.ok(f.flag[1] > 1.4 && f.flag[1] < high);
  }
});
