import { readBarcodes } from 'zxing-wasm/reader';
import { regionOf } from './image-stats.js';
import { parseFrame } from './protocol.js';
import { QR_SIZE } from './qr.js';

const MAX_CODES = 8;

const OPTIONS = { formats: ['QRCode'], maxNumberOfSymbols: MAX_CODES, tryInvert: false };

const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

/** Finds all intact QRFT frames in an image. */
export async function decodeImage(image) {
  const { frames } = await inspectImage(image, false);
  return frames;
}

/**
 * Finds the frames, and describes where every code was. With `reportFailed`, that includes
 * codes that were found but could not be read. The reader then also tries less hard, which
 * is faster but reads slightly fewer.
 */
export async function inspectImage(image, reportFailed) {
  const results = await readBarcodes(image, { ...OPTIONS, returnErrors: reportFailed });
  const frames = [];
  const codes = [];
  for (const { isValid, bytes, position } of results) {
    const frame = isValid ? parseFrame(bytes) : null;
    if (frame) frames.push(frame);
    if (!frame && !reportFailed) continue;
    const { topLeft, topRight, bottomLeft, bottomRight } = position;
    const corners = [topLeft, topRight, bottomLeft, bottomRight];
    const xs = corners.map(({ x }) => x);
    const ys = corners.map(({ y }) => y);
    const centre = { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    codes.push({
      read: frame !== null,
      region: regionOf(centre, image.width, image.height),
      left: Math.min(...xs),
      right: Math.max(...xs),
      top: Math.min(...ys),
      bottom: Math.max(...ys),
      moduleSize: distance(topLeft, bottomRight) / (QR_SIZE * Math.SQRT2),
      angle: (Math.atan2(topRight.y - topLeft.y, topRight.x - topLeft.x) * 180) / Math.PI,
      // How much longer one side looks than the opposite one, when seen at an angle.
      tiltX: 100 * (distance(topRight, bottomRight) / distance(topLeft, bottomLeft) - 1),
      tiltY: 100 * (distance(bottomLeft, bottomRight) / distance(topLeft, topRight) - 1),
    });
  }
  return { frames, codes };
}
