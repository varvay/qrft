import { GIF_TRAILER, gifFrame, gifHeader } from './gif-writer.js';
import { prepareFile } from './protocol.js';
import { encodeQr, QR_SIZE } from './qr.js';

const MODULE_PIXELS = 4;
const QUIET_ZONE = 4; // modules
const FLUSH_BYTES = 4 * 1024 * 1024;

/** Draws one frame as a QR code: 1 byte per pixel, 0 = white, 1 = black. */
export function drawQr(bytes) {
  const modules = encodeQr(bytes);
  const size = (QR_SIZE + 2 * QUIET_ZONE) * MODULE_PIXELS;
  const pixels = new Uint8Array(size * size);
  let module = 0;
  for (let row = 0; row < QR_SIZE; row++) {
    const top = (row + QUIET_ZONE) * MODULE_PIXELS * size;
    let at = top + QUIET_ZONE * MODULE_PIXELS;
    for (let col = 0; col < QR_SIZE; col++) {
      const dark = modules[module++];
      for (let x = 0; x < MODULE_PIXELS; x++) pixels[at++] = dark;
    }
    for (let y = 1; y < MODULE_PIXELS; y++) pixels.copyWithin(top + y * size, top, top + size);
  }
  return { pixels, size };
}

/** Turns a file into a GIF that loops forever, one QR code per GIF frame. */
export async function encodeGif(file, { fps, onProgress }) {
  const { needed, total, frames } = await prepareFile(file);
  const delay = Math.round(100 / fps);
  let blob = new Blob([], { type: 'image/gif' });
  let parts = [];
  let bytes = 0;
  let done = 0;
  // Hand finished data to the browser now and then, so large files don't pile up in memory.
  const flush = () => {
    blob = new Blob([blob, ...parts], { type: 'image/gif' });
    parts = [];
    bytes = 0;
  };

  for await (const frame of frames()) {
    const { pixels, size } = drawQr(frame);
    if (done === 0) parts.push(gifHeader(size));
    const image = gifFrame(pixels, size, delay);
    parts.push(image);
    bytes += image.length;
    if (bytes > FLUSH_BYTES) flush();
    done++;
    onProgress?.({ done, needed, total });
  }
  parts.push(GIF_TRAILER);
  flush();
  return blob;
}
