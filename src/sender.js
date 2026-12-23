import { LivePlayer } from './live.js';
import SendWorker from './send.worker.js?worker&inline';
import { $, formatSize, formatTime, keepScreenOn } from './util.js';

let worker = null;
let player = null;
let gifUrl = null;
let wakeLock = null;

const chosenFile = () => $('send-file').files[0];
const chosenFps = () => Number($('send-fps').value);

function chosenLayout() {
  const [columns, rows] = $('send-layout').value.split('x').map(Number);
  return { columns, rows };
}

$('send-form').addEventListener('submit', (event) => {
  event.preventDefault();
  showLive(chosenFile());
});
$('send-create-gif').addEventListener('click', () => {
  if ($('send-form').reportValidity()) createGif(chosenFile(), chosenFps());
});

// What is on screen must always belong to the chosen file and speed.
$('send-file').addEventListener('change', reset);
$('send-fps').addEventListener('change', () => {
  if (player) player.fps = chosenFps();
  else reset();
});

// A GIF always shows one code at a time.
$('send-layout').addEventListener('change', () => player?.setLayout(chosenLayout()));

$('send-stop').addEventListener('click', reset);
$('send-fullscreen').addEventListener('click', () => $('send-stage').requestFullscreen());
$('send-fullscreen').hidden = !document.fullscreenEnabled;

function reset() {
  worker?.terminate();
  worker = null;
  player?.stop();
  player = null;
  if (gifUrl) URL.revokeObjectURL(gifUrl);
  gifUrl = null;
  wakeLock?.release();
  wakeLock = null;
  $('send-gif').removeAttribute('src');
  $('send-result').hidden = true;
  $('send-progress').hidden = true;
  $('send-status').textContent = '';
}

function startWorker(status, onData) {
  reset();
  $('send-status').textContent = status;
  $('send-progress').removeAttribute('value');
  $('send-progress').hidden = false;
  worker = new SendWorker();
  worker.onerror = () => fail('The QR codes could not be created.');
  worker.onmessage = ({ data }) => (data.error ? fail(data.error) : onData(data));
}

function showResult(kind) {
  $('send-progress').hidden = true;
  $('send-result').hidden = false;
  for (const id of ['send-live', 'send-stop']) $(id).hidden = kind !== 'live';
  for (const id of ['send-gif', 'send-download']) $(id).hidden = kind !== 'gif';
  wakeLock = keepScreenOn(() => {
    $('send-status').textContent += ' This browser can’t keep the screen on, so turn off sleep in the system settings.';
  });
}

function showLive(file) {
  startWorker('Reading the file…', ({ needed, codes }) => {
    if (codes) return player.add(codes);
    $('send-status').textContent =
      `${file.name} (${formatSize(file.size)}). The reader needs about ${needed} QR codes. ` +
      'Keep this page open and in front until the reader has the whole file.';
    player = new LivePlayer($('send-live'), chosenFps(), chosenLayout(), (count) => worker.postMessage({ task: 'codes', count }));
    showResult('live');
  });
  worker.postMessage({ task: 'live', file });
}

function createGif(file, fps) {
  let summary = '';
  startWorker('Creating the GIF…', ({ progress, gif }) => {
    if (progress) {
      const { done, needed, total } = progress;
      summary = `${total} QR codes, ${formatTime(total / fps)} per loop. The reader needs about ${needed} of them`;
      $('send-status').textContent = `Creating ${summary}…`;
      $('send-progress').max = total;
      $('send-progress').value = done;
      return;
    }
    gifUrl = URL.createObjectURL(gif);
    $('send-gif').src = gifUrl;
    $('send-download').href = gifUrl;
    $('send-download').download = `${file.name}.gif`;
    $('send-status').textContent = `${summary}. The GIF is ${formatSize(gif.size)}.`;
    showResult('gif');
  });
  worker.postMessage({ task: 'gif', file, fps });
}

function fail(message) {
  reset();
  $('send-status').textContent = message;
}
