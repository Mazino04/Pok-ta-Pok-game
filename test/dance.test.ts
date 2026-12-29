import test from 'node:test';
import assert from 'node:assert/strict';
import { DANCE, danceAt } from '../client/dance.ts';

test('the winners step on every beat, change feet each time and end each round facing the same way', () => {
  for (let beat = 1; beat < DANCE * 2; beat++) {
    const before = danceAt(beat - 0.001), after = danceAt(beat);
    assert.ok(before.step > 0.99 && after.step === 0, `lands on beat ${beat}`);
    assert.equal(after.foot, -before.foot);
    assert.ok(Math.abs(after.turn - before.turn) < 0.01, 'no sudden turn');
  }
  assert.ok(Math.abs(danceAt(DANCE).turn - Math.PI * 2) < 1e-9);
});
