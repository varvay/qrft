import { readBarcodes } from 'zxing-wasm/reader';
import { parseFrame } from './protocol.js';
import { QR_SIZE } from './qr.js';

const MAX_CODES = 6;

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Finds all intact QRFT frames in an image, each with the size of its modules in pixels. */
export async function decodeImage(image) {
  const codes = await readBarcodes(image, { formats: ['QRCode'], maxNumberOfSymbols: MAX_CODES, tryInvert: false });
  const frames = [];
  for (const { isValid, bytes, position } of codes) {
    const frame = isValid ? parseFrame(bytes) : null;
    if (frame) frames.push({ ...frame, moduleSize: distance(position.topLeft, position.bottomRight) / (QR_SIZE * Math.SQRT2) });
  }
  return frames;
}
