import assert from 'node:assert/strict';
import { test } from 'node:test';
import { GAGS, gagAt } from '../client/jokes.ts';

test('every funny scene comes once before any comes back, whatever the room', () => {
  for (let seed = 0; seed < 60; seed++) {
    const seen = GAGS.map((_, points) => gagAt(seed, points + 1));
    assert.equal(new Set(seen).size, GAGS.length, `seed ${seed}`);
  }
});
