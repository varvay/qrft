import DecodeWorker from './decode.worker.js?worker&inline';
import { MissCounter, Receiver } from './protocol.js';
import { ScanStats } from './scan-stats.js';
import { $, formatSize, formatTime, keepScreenOn } from './util.js';

const WORKERS = 2;
const MAX_SIDE = 1080; // pixels; about 8 per QR module when the code fills the view

const video = $('receive-video');
const canvas = document.createElement('canvas');
const context = canvas.getContext('2d', { willReadFrequently: true });

let session = null; // the camera, workers and frames of the running transfer
let fileUrl = null;

$('receive-start').addEventListener('click', start);
$('receive-stop').addEventListener('click', stopCamera);

async function start() {
  stopCamera();
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = null;
  $('receive-result').hidden = true;
  $('receive-details').hidden = true;
  $('receive-start').hidden = true;
  $('receive-stop').hidden = false;
  setStatus('Starting the camera…');

  const current = { receiver: new Receiver(), misses: new MissCounter(), stats: new ScanStats(), startedAt: 0, images: 0, workers: [], stream: null, wakeLock: null };
  session = current;
  try {
    if (!navigator.mediaDevices) throw new Error('open this page over HTTPS or on localhost');
    const stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } },
    });
    // The person may have left the page while the browser asked for permission.
    if (session !== current) return stream.getTracks().forEach((track) => track.stop());
    current.stream = stream;
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    if (session !== current) return;
    stopCamera();
    setStatus(`The camera is not available: ${error.message}`);
    return;
  }

  video.hidden = false;
  setStatus('Point the camera at the QR codes so they fill the square.');
  keepScreenOn().then((lock) => {
    if (session === current) current.wakeLock = lock;
    else lock?.release();
  });

  for (let i = 0; i < WORKERS; i++) {
    const worker = new DecodeWorker();
    worker.idle = true;
    worker.onerror = () => fail(current, 'The QR reader could not start.');
    worker.onmessage = ({ data }) => {
      worker.idle = true;
      if (data.error) fail(current, `The QR reader failed: ${data.error}`);
      else {
        current.stats.result(data.frame !== null, data.time, performance.now());
        if (data.frame) receive(current, data.frame);
      }
    };
    current.workers.push(worker);
  }
  nextVideoFrame(current);
}

export function stopCamera() {
  if (!session) return;
  session.stream?.getTracks().forEach((track) => track.stop());
  session.workers.forEach((worker) => worker.terminate());
  session.wakeLock?.release();
  session = null;
  video.srcObject = null;
  video.hidden = true;
  $('receive-progress').hidden = true;
  $('receive-start').hidden = false;
  $('receive-stop').hidden = true;
  setStatus('');
}

function nextVideoFrame(current) {
  if (session !== current) return;
  const again = (now, metadata) => {
    // Without metadata (older browsers), this counts screen refreshes instead.
    current.stats.image(metadata?.presentedFrames ?? ++current.images, now);
    scan(current);
    nextVideoFrame(current);
  };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(again);
  else requestAnimationFrame(again);
}

function scan(current) {
  const worker = current.workers.find((candidate) => candidate.idle);
  const { videoWidth: width, videoHeight: height } = video;
  if (session !== current || !worker || !width) return;
  current.size = `${width}×${height}`;
  const crop = Math.min(width, height);
  const side = Math.min(crop, MAX_SIDE);
  if (canvas.width !== side) canvas.width = canvas.height = side;
  context.drawImage(video, (width - crop) / 2, (height - crop) / 2, crop, crop, 0, 0, side, side);
  const image = context.getImageData(0, 0, side, side);
  worker.idle = false;
  worker.postMessage(image, [image.data.buffer]);
}

function receive(current, frame) {
  if (session !== current || current.receiver.complete) return;
  const { receiver, misses } = current;
  if (!receiver.add(frame)) {
    setStatus('These QR codes belong to a different file. Stop and start again to receive that one instead.');
    return;
  }
  current.startedAt ||= performance.now();
  misses.add(frame.index);
  const { received, needed, manifest } = receiver;
  $('receive-progress').hidden = false;
  $('receive-progress').max = needed;
  $('receive-progress').value = received;
  const name = manifest ? `${manifest.name} (${formatSize(manifest.size)}): ` : '';
  setStatus(`${name}${received} of ${needed} QR codes, ${percent(misses.missed)} missed`);
  showDetails(current);
  if (receiver.complete) finish(current);
}

function showDetails({ stats, size }) {
  const summary = stats.summary();
  if (!summary) return;
  const { cameraRate, checkedRate, readableShare, decodeTime } = summary;
  $('receive-details').textContent =
    `Camera: ${size}, ${cameraRate.toFixed(0)} images per second. ` +
    `Checked: ${checkedRate.toFixed(0)} per second, ${decodeTime.toFixed(0)} ms each. ` +
    `Readable: ${percent(readableShare)}.`;
  $('receive-details').hidden = false;
}

const percent = (share) => `${Math.round(share * 100)}%`;

async function finish({ receiver, misses, startedAt }) {
  const time = formatTime((performance.now() - startedAt) / 1000);
  stopCamera();
  $('receive-start').textContent = 'Receive another file';
  setStatus('Checking the file…');
  try {
    const file = await receiver.file();
    fileUrl = URL.createObjectURL(file);
    $('receive-download').href = fileUrl;
    $('receive-download').download = file.name;
    $('receive-result').hidden = false;
    setStatus(`${file.name} (${formatSize(file.size)}) arrived complete and matches the original. It took ${time}, with ${percent(misses.missed)} of the QR codes missed.`);
  } catch (error) {
    setStatus(`${error.message} Please scan it again.`);
  }
}

function fail(current, message) {
  if (session !== current) return;
  stopCamera();
  setStatus(message);
}

function setStatus(text) {
  $('receive-status').textContent = text;
}
