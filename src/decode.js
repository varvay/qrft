import { readBarcodes } from 'zxing-wasm/reader';
import { parseFrame } from './protocol.js';

const MAX_CODES = 6;

/** Finds all intact QRFT frames in an image. */
export async function decodeImage(image) {
  const codes = await readBarcodes(image, { formats: ['QRCode'], maxNumberOfSymbols: MAX_CODES, tryInvert: false });
  return codes.map((code) => (code.isValid ? parseFrame(code.bytes) : null)).filter((frame) => frame !== null);
}
