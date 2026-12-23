import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { decodeImage } from './decode.js';

// By default the library downloads its wasm from a CDN. Use the bundled copy.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

const MAX_SIDE = 1080; // pixels; about 8 per QR module when the code fills the view

const canvas = new OffscreenCanvas(1, 1);
const context = canvas.getContext('2d', { willReadFrequently: true });

/** Copies the centre square of a camera image, a VideoFrame or an ImageBitmap. */
function copySquare(image) {
  const width = image.displayWidth ?? image.width;
  const height = image.displayHeight ?? image.height;
  const crop = Math.min(width, height);
  const side = Math.min(crop, MAX_SIDE);
  if (canvas.width !== side) canvas.width = canvas.height = side;
  context.drawImage(image, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, side, side);
  return context.getImageData(0, 0, side, side);
}

onmessage = async ({ data: image }) => {
  try {
    const startedAt = performance.now();
    const pixels = copySquare(image);
    image.close(); // the camera has only a few buffers, so give this one back early
    const copiedAt = performance.now();
    const frame = await decodeImage(pixels);
    postMessage({ frame, copyTime: copiedAt - startedAt, readTime: performance.now() - copiedAt });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
