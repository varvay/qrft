import { cameraId, listCameras, openCamera, switchCamera } from './camera.js';
import { clearSelection, drawTimeline } from './chart.js';
import DecodeWorker from './decode.worker.js?worker&inline';
import { cameraSettings, DeviceDiagnostics, deviceFacts, ImageDiagnostics } from './diagnostics.js';
import { ImageCounter, ImagePicker } from './image-picker.js';
import { MissCounter, Receiver } from './protocol.js';
import { ScanStats } from './scan-stats.js';
import { Timeline } from './timeline.js';
import { $, formatSize, formatTime, keepScreenOn } from './util.js';

const SILENCE = 10; // seconds without a QR code before the reader warns

// One in this many images is read in a way that also reports codes that could not be read.
const REPORT_FAILED_EVERY = 8;

// Each worker copies and reads one camera image at a time. Copying is the slow part on phones.
const WORKERS = Math.min(4, Math.max(2, (navigator.hardwareConcurrency ?? 4) - 1));

const video = $('receive-video');

let session = null; // the camera, workers and frames of the running transfer
let fileUrl = null;
let timeline = null; // of the running or the last transfer
let facts = {}; // about the device, for the CSV
let csvUrl = null;

$('receive-start').addEventListener('click', start);
$('receive-stop').addEventListener('click', stopCamera);

async function start() {
  stopCamera();
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = null;
  $('receive-result').hidden = true;
  $('receive-details').hidden = true;
  $('receive-timeline').hidden = true;
  $('receive-start').hidden = true;
  $('receive-stop').hidden = false;
  setStatus('Starting the camera…');

  const current = {
    receiver: new Receiver(),
    misses: new MissCounter(),
    stats: new ScanStats(),
    picker: new ImagePicker(),
    counter: null,
    imageDiagnostics: new ImageDiagnostics(),
    deviceDiagnostics: new DeviceDiagnostics(),
    startedAt: 0,
    lastCodeAt: 0,
    silent: false,
    images: 0,
    scans: 0,
    storeTime: 0,
    workers: [],
    stream: null,
    wakeLock: null,
    timer: 0,
  };
  session = current;
  timeline = new Timeline();
  clearSelection();
  try {
    if (!navigator.mediaDevices) throw new Error('open this page over HTTPS or on localhost');
    const stream = await openCamera();
    // The person may have left the page while the browser asked for permission.
    if (session !== current) return stream.getTracks().forEach((track) => track.stop());
    current.stream = stream;
    current.counter = imageCounter(stream);
    video.srcObject = stream;
    await video.play();
  } catch (error) {
    if (session !== current) return;
    stopCamera();
    setStatus(`The camera is not available: ${error.message}`);
    return;
  }

  video.hidden = false;
  setStatus('Point the camera at the QR codes so they fill the picture. If they are side by side, hold the phone sideways.');
  current.wakeLock = keepScreenOn();
  facts = deviceFacts(current.stream, WORKERS);
  showCameras(current);

  for (let i = 0; i < WORKERS; i++) {
    const worker = new DecodeWorker();
    worker.idle = true;
    worker.onerror = () => fail(current, 'The QR reader could not start.');
    worker.onmessage = ({ data }) => {
      worker.idle = true;
      if (data.error) fail(current, `The QR reader failed: ${data.error}`);
      else {
        current.picker.result(worker.imageCount, data.frames.length);
        current.stats.result(data.frames, data.copyTime, data.readTime, performance.now());
        current.imageDiagnostics.add(data);
        const receivedAt = performance.now();
        for (const frame of data.frames) receive(current, frame);
        current.storeTime += performance.now() - receivedAt;
      }
    };
    current.workers.push(worker);
  }
  current.timer = setInterval(() => record(current), 1000);
  nextVideoFrame(current);
}

/** Offers the other cameras, if there are any. */
async function showCameras(current) {
  const cameras = await listCameras();
  if (session !== current) return;
  $('receive-camera').replaceChildren(...cameras.map(({ id, name }) => new Option(name, id)));
  $('receive-camera').value = cameraId(current.stream);
  $('receive-camera-choice').hidden = cameras.length < 2;
}

// The transfer goes on with the codes it already has.
$('receive-camera').addEventListener('change', async ({ target }) => {
  const current = session;
  if (!current) return;
  target.disabled = true;
  try {
    const stream = await switchCamera(current.stream, { id: target.value, name: target.selectedOptions[0].text });
    if (session !== current) return stream.getTracks().forEach((track) => track.stop());
    current.stream = stream;
    current.picker = new ImagePicker();
    current.counter = imageCounter(stream);
    video.srcObject = stream;
    await video.play();
    facts = deviceFacts(stream, WORKERS);
    target.value = cameraId(stream);
  } catch (error) {
    fail(current, `The camera is not available: ${error.message}`);
  } finally {
    target.disabled = false;
  }
});

/** Adds the current totals to the timeline, and redraws it every few seconds. */
function record(current) {
  const { receiver, misses, stats, startedAt } = current;
  const details = {
    Time: new Date().toLocaleTimeString('en-GB'),
    'Codes caught': misses.caught,
    'Codes shown': misses.shown,
    'Codes useful': receiver.received,
    'Images left out as blended': current.picker.skipped,
    'Page time spent storing codes (ms)': current.storeTime,
    ...current.imageDiagnostics.take(),
    ...cameraSettings(current.stream),
    ...current.deviceDiagnostics.take(),
  };
  current.storeTime = 0;
  if (!startedAt) return; // still aiming
  const seconds = (performance.now() - startedAt) / 1000;
  timeline.add({ seconds, received: receiver.received, caught: misses.caught, shown: misses.shown, ...stats.totals() }, details);
  warnIfSilent(current);
  if (Math.round(seconds) % 5 === 0) showTimeline();
}

function warnIfSilent(current) {
  const seconds = Math.round((performance.now() - current.lastCodeAt) / 1000);
  if (seconds < SILENCE || current.receiver.complete) return;
  setStatus(`No QR codes for ${formatTime(seconds)}. Check that the sending screen is on and in view. The scan goes on from where it was.`);
  if (!current.silent) navigator.vibrate?.([300, 200, 300]);
  current.silent = true;
}

function showTimeline() {
  $('receive-timeline').hidden = false;
  drawTimeline($('receive-charts'), timeline);
}

$('receive-csv').addEventListener('click', () => {
  if (csvUrl) URL.revokeObjectURL(csvUrl);
  csvUrl = URL.createObjectURL(new Blob([timeline.csv(facts)], { type: 'text/csv' }));
  $('receive-csv').href = csvUrl;
});

// Turning the phone changes the width.
addEventListener('resize', () => {
  if (!$('receive-timeline').hidden) showTimeline();
});

export function stopCamera() {
  if (!session) return;
  clearInterval(session.timer);
  record(session);
  if (session.startedAt) showTimeline();
  session.stream?.getTracks().forEach((track) => track.stop());
  session.workers.forEach((worker) => worker.terminate());
  session.wakeLock?.release();
  session.deviceDiagnostics.stop();
  session = null;
  video.srcObject = null;
  video.hidden = true;
  $('receive-camera-choice').hidden = true;
  $('receive-progress').hidden = true;
  $('receive-start').hidden = false;
  $('receive-stop').hidden = true;
  setStatus('');
}

const imageCounter = (stream) => new ImageCounter(stream.getVideoTracks()[0].getSettings().frameRate || 30);

function nextVideoFrame(current) {
  if (session !== current) return;
  const again = (now, metadata) => {
    // Without metadata (older browsers), this counts screen refreshes instead.
    const count = metadata?.presentedFrames ?? ++current.images;
    current.stats.image(count, now);
    scan(current, metadata ? current.counter.next(metadata.captureTime ?? metadata.mediaTime * 1000) : count);
    nextVideoFrame(current);
  };
  if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(again);
  else requestAnimationFrame(again);
}

async function scan(current, count) {
  const worker = current.workers.find((candidate) => candidate.idle);
  if (session !== current || !worker || !video.videoWidth || !current.picker.wants(count)) return;
  current.size = `${video.videoWidth}×${video.videoHeight}`;
  worker.idle = false;
  worker.imageCount = count;
  try {
    // Both only refer to the image. Its pixels are copied in the worker.
    const image = window.VideoFrame ? new VideoFrame(video) : await createImageBitmap(video);
    const reportFailed = ++current.scans % REPORT_FAILED_EVERY === 0;
    worker.postMessage({ image, reportFailed }, [image]);
  } catch {
    worker.idle = true; // no image right now, for example while the camera turns; try the next one
  }
}

function receive(current, frame) {
  if (session !== current || current.receiver.complete) return;
  const { receiver, misses } = current;
  if (!receiver.add(frame)) {
    setStatus('These QR codes belong to a different file. Stop and start again to receive that one instead.');
    return;
  }
  current.startedAt ||= performance.now();
  current.lastCodeAt = performance.now();
  current.silent = false;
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
  const { cameraRate, checkedRate, readableShare, codesPerImage, copyTime, readTime } = summary;
  $('receive-details').textContent =
    `Camera: ${size}, ${cameraRate.toFixed(0)} images per second. ` +
    `Checked: ${checkedRate.toFixed(0)} per second, ${copyTime.toFixed(0)} ms to copy and ${readTime.toFixed(0)} ms to read each. ` +
    `Readable: ${percent(readableShare)}, with ${codesPerImage.toFixed(1)} codes each.`;
  $('receive-details').hidden = false;
}

const percent = (share) => `${Math.round(share * 100)}%`;

async function finish({ receiver, misses, startedAt }) {
  const time = formatTime((performance.now() - startedAt) / 1000);
  stopCamera();
  $('receive-start').textContent = 'Receive another file';
  setStatus('Putting the file together…');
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
