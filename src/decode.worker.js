import { prepareZXingModule } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { decodeImage } from './decode.js';

// By default the library downloads its wasm from a CDN. Use the bundled copy.
prepareZXingModule({ overrides: { locateFile: () => wasmUrl } });

onmessage = async ({ data: image }) => {
  try {
    postMessage({ frame: await decodeImage(image) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
