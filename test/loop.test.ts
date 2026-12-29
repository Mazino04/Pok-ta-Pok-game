import test from 'node:test';
import assert from 'node:assert/strict';
import { meltLoop } from '../client/loop.ts';

test('the music goes round without a jump or a dip in loudness', () => {
  let seed = 5;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  const song = new Float32Array(12000);
  for (let i = 1; i < song.length; i++) song[i] = song[i - 1] * 0.9 + random() * 0.1; // smooth noise, never the same twice
  const before = song.slice(), [start, end, fade] = [1000, 9000, 2000];
  meltLoop(song, start, end, fade);
  assert.equal(song[start], before[end]); // the first sample is the one that followed the last
  assert.deepEqual(song.slice(start + fade), before.slice(start + fade));
  const loud = (a: Float32Array, from: number) => Math.sqrt(a.slice(from, from + fade).reduce((sum, v) => sum + v * v, 0) / fade);
  assert.ok(Math.abs(loud(song, start) / loud(before, start) - 1) < 0.25);
});
