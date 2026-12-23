import { readBarcodes } from 'zxing-wasm/reader';
import { parseFrame } from './protocol.js';

/** Finds a QRFT frame in an image. Returns null if there is no intact one. */
export async function decodeImage(image) {
  const [code] = await readBarcodes(image, { formats: ['QRCode'], maxNumberOfSymbols: 1, tryInvert: false });
  return code?.isValid ? parseFrame(code.bytes) : null;
}
