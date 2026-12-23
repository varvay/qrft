import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { decodeImage } from './decode.js';

// By default the library downloads its wasm from a CDN. Use the bundled copy.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

onmessage = async ({ data: image }) => {
  const startedAt = performance.now();
  try {
    const frame = await decodeImage(image);
    postMessage({ frame, time: performance.now() - startedAt });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
