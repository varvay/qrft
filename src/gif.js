import { GIFEncoder } from 'gifenc';
import { qrcode } from 'qrcode-generator';
import { prepareFile } from './protocol.js';

const QR_VERSION = 25;
const ERROR_CORRECTION = 'L';
const MODULE_PIXELS = 4;
const QUIET_ZONE = 4; // modules
const FLUSH_BYTES = 4 * 1024 * 1024;

const PALETTE = [[255, 255, 255], [0, 0, 0]];

// The library takes text. Frames are already bytes, so pass them through.
qrcode.stringToBytes = (bytes) => bytes;

/** Draws one frame as a QR code: 1 byte per pixel, 0 = white, 1 = black. */
export function drawQr(bytes) {
  const qr = qrcode(QR_VERSION, ERROR_CORRECTION);
  qr.addData(bytes, 'Byte');
  qr.make();
  const modules = qr.getModuleCount();
  const size = (modules + 2 * QUIET_ZONE) * MODULE_PIXELS;
  const pixels = new Uint8Array(size * size);
  for (let row = 0; row < modules; row++) {
    const top = (row + QUIET_ZONE) * MODULE_PIXELS * size;
    for (let col = 0; col < modules; col++) {
      if (!qr.isDark(row, col)) continue;
      const left = top + (col + QUIET_ZONE) * MODULE_PIXELS;
      pixels.fill(1, left, left + MODULE_PIXELS);
    }
    for (let y = 1; y < MODULE_PIXELS; y++) pixels.copyWithin(top + y * size, top, top + size);
  }
  return { pixels, size };
}

/** Turns a file into a GIF that loops forever, one QR code per GIF frame. */
export async function encodeGif(file, { fps, onProgress }) {
  const { needed, total, frames } = await prepareFile(file);
  const gif = GIFEncoder({ auto: false });
  let blob = new Blob([], { type: 'image/gif' });
  let done = 0;
  // Hand finished data to the browser now and then, so large files don't pile up in memory.
  const flush = () => {
    blob = new Blob([blob, gif.bytes()], { type: 'image/gif' });
    gif.stream.reset();
  };

  gif.writeHeader();
  for await (const frame of frames()) {
    const { pixels, size } = drawQr(frame);
    const first = done === 0;
    gif.writeFrame(pixels, size, size, {
      first,
      palette: first ? PALETTE : null,
      colorDepth: 2,
      delay: 1000 / fps,
      repeat: 0, // forever
    });
    if (gif.bytesView().length > FLUSH_BYTES) flush();
    done++;
    onProgress?.({ done, needed, total });
  }
  gif.finish();
  flush();
  return blob;
}
