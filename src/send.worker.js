import { encodeGif } from './gif.js';
import { prepareFile } from './protocol.js';
import { encodeQr } from './qr.js';

let live = null; // the frames of the file being shown

async function createGif(file, fps) {
  const onProgress = (progress) => {
    if (progress.done % 10 === 1) postMessage({ progress });
  };
  postMessage({ gif: await encodeGif(file, { fps, onProgress }) });
}

async function startLive(file) {
  const { needed, liveFrames } = await prepareFile(file);
  live = liveFrames();
  postMessage({ needed });
}

async function sendCodes(count) {
  const codes = [];
  while (codes.length < count) codes.push(encodeQr((await live.next()).value));
  postMessage({ codes });
}

onmessage = async ({ data: { task, file, fps, count } }) => {
  try {
    if (task === 'gif') await createGif(file, fps);
    if (task === 'live') await startLive(file);
    if (task === 'codes') await sendCodes(count);
  } catch (error) {
    postMessage({ error: error.message });
  }
};
