import { encodeGif } from './gif.js';

onmessage = async ({ data: { file, fps } }) => {
  try {
    const onProgress = (progress) => {
      if (progress.done % 10 === 1) postMessage({ progress });
    };
    postMessage({ gif: await encodeGif(file, { fps, onProgress }) });
  } catch (error) {
    postMessage({ error: error.message });
  }
};
