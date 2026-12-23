import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { inspectImage } from './decode.js';
import { describeImage } from './image-stats.js';

// By default the library downloads its wasm from a CDN. Use the bundled copy.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

const MAX_LONG_SIDE = 1920; // pixels

const canvas = new OffscreenCanvas(1, 1);
const context = canvas.getContext('2d', { willReadFrequently: true });

/** Copies the pixels of a camera image, a VideoFrame or an ImageBitmap. */
function copyPixels(image) {
  const fullWidth = image.displayWidth ?? image.width;
  const fullHeight = image.displayHeight ?? image.height;
  const scale = Math.min(1, MAX_LONG_SIDE / Math.max(fullWidth, fullHeight));
  const width = Math.round(fullWidth * scale);
  const height = Math.round(fullHeight * scale);
  if (canvas.width !== width) canvas.width = width;
  if (canvas.height !== height) canvas.height = height;
  context.drawImage(image, 0, 0, width, height);
  return context.getImageData(0, 0, width, height);
}

onmessage = async ({ data: { image, reportFailed } }) => {
  try {
    const startedAt = performance.now();
    const pixels = copyPixels(image);
    image.close(); // the camera has only a few buffers, so give this one back early
    const copiedAt = performance.now();
    const { frames, codes } = await inspectImage(pixels, reportFailed);
    const readAt = performance.now();
    const picture = describeImage(pixels);
    postMessage({
      frames,
      codes,
      picture,
      reportFailed,
      copyTime: copiedAt - startedAt,
      readTime: readAt - copiedAt,
      measureTime: performance.now() - readAt,
    });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
