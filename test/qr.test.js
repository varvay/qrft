import { randomBytes } from 'node:crypto';
import { qrcode } from 'qrcode-generator';
import { expect, test } from 'vitest';
import { encodeQr, QR_CAPACITY, QR_SIZE } from '../src/qr.js';

qrcode.stringToBytes = (bytes) => bytes;

// The other library picks a mask by itself, so ours must match it with one of the eight.
test.each([0, 1, 2, 100, 1272, QR_CAPACITY])('%i bytes give the same code as another encoder', (length) => {
  const bytes = randomBytes(length);
  const reference = qrcode(25, 'L');
  reference.addData(bytes, 'Byte');
  reference.make();
  const expected = [];
  for (let row = 0; row < QR_SIZE; row++) {
    for (let col = 0; col < QR_SIZE; col++) expected.push(reference.isDark(row, col) ? 1 : 0);
  }
  const ours = [0, 1, 2, 3, 4, 5, 6, 7].map((mask) => encodeQr(bytes, mask).join(''));
  expect(ours).toContain(expected.join(''));
});

test('too much data is refused', () => {
  expect(() => encodeQr(new Uint8Array(QR_CAPACITY + 1))).toThrow(RangeError);
});
