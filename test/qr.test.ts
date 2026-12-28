import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { qr } from '../client/qr.ts';

test('the invite QR code matches one checked square by square against another QR writer', () => {
  const picture = qr('http://10.19.5.117:2567/?room=TQGWS')!.map((row) => row.map(Number).join('')).join('\n');
  assert.equal(createHash('sha256').update(picture).digest('hex').slice(0, 16), '0889bbae2adc3b81');
  assert.equal(qr('x'.repeat(79)), null);
});
