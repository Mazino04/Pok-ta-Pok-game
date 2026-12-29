import test from 'node:test';
import assert from 'node:assert/strict';
import { barsOnly } from '../client/steady.ts';

test('only the bars of the phone count as a squeeze', () => {
  const full = { w: 832, h: 384 };
  assert.equal(barsOnly(full, { w: 832, h: 336 }), true, 'status bar and gesture line');
  assert.equal(barsOnly(full, { w: 784, h: 360 }), true, 'three buttons at the side');
  assert.equal(barsOnly(full, full), false, 'back to normal');
  assert.equal(barsOnly(full, { w: 832, h: 180 }), false, 'keyboard');
  assert.equal(barsOnly(full, { w: 384, h: 832 }), false, 'turned');
  assert.equal(barsOnly({ w: 832, h: 336 }, full), false, 'grew');
});
