import { encodeGif } from './gif.js';

onmessage = async ({ data: { file, fps } }) => {
  try {
    const onProgress = (done, count) => {
      if (done % 10 === 0) postMessage({ done, count });
    };
    postMessage({ gif: await encodeGif(file, { fps, onProgress }) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
