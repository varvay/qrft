import GifWorker from './gif.worker.js?worker&inline';
import { frameCount } from './protocol.js';
import { $, formatSize, formatTime, keepScreenOn } from './util.js';

let worker = null;
let gifUrl = null;

$('send-form').addEventListener('submit', (event) => {
  event.preventDefault();
  createGif($('send-file').files[0], Number($('send-fps').value));
});

// A GIF on screen must always belong to the chosen file and speed.
$('send-form').addEventListener('change', reset);

$('send-fullscreen').addEventListener('click', () => $('send-gif').requestFullscreen());
$('send-fullscreen').hidden = !document.fullscreenEnabled;

function reset() {
  worker?.terminate();
  worker = null;
  if (gifUrl) URL.revokeObjectURL(gifUrl);
  gifUrl = null;
  $('send-gif').removeAttribute('src');
  $('send-result').hidden = true;
  $('send-progress').hidden = true;
  $('send-status').textContent = '';
}

function createGif(file, fps) {
  reset();
  const count = frameCount(file.size);
  const summary = `${count} QR codes, ${formatTime(count / fps)} per loop`;
  $('send-status').textContent = `Creating ${summary}…`;
  $('send-progress').max = count;
  $('send-progress').value = 0;
  $('send-progress').hidden = false;

  worker = new GifWorker();
  worker.onerror = () => fail('The GIF could not be created.');
  worker.onmessage = ({ data }) => {
    if (data.error) return fail(data.error);
    if (!data.gif) {
      $('send-progress').value = data.done;
      return;
    }
    reset();
    gifUrl = URL.createObjectURL(data.gif);
    $('send-gif').src = gifUrl;
    $('send-download').href = gifUrl;
    $('send-download').download = `${file.name}.gif`;
    $('send-status').textContent = `${summary}. The GIF is ${formatSize(data.gif.size)}.`;
    $('send-result').hidden = false;
    keepScreenOn();
  };
  worker.postMessage({ file, fps });
}

function fail(message) {
  reset();
  $('send-status').textContent = message;
}
