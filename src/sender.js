import GifWorker from './gif.worker.js?worker&inline';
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
  let summary = '';
  $('send-status').textContent = 'Creating the GIF…';
  $('send-progress').removeAttribute('value');
  $('send-progress').hidden = false;

  worker = new GifWorker();
  worker.onerror = () => fail('The GIF could not be created.');
  worker.onmessage = ({ data }) => {
    if (data.error) return fail(data.error);
    if (!data.gif) {
      const { done, needed, total } = data.progress;
      summary = `${total} QR codes, ${formatTime(total / fps)} per loop. The reader needs about ${needed} of them`;
      $('send-status').textContent = `Creating ${summary}…`;
      $('send-progress').max = total;
      $('send-progress').value = done;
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
