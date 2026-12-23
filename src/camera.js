const VIDEO = { width: { ideal: 1920 }, height: { ideal: 1080 }, frameRate: { ideal: 30 } };
const REMEMBERED = 'qrft-camera';

const open = (choice) => navigator.mediaDevices.getUserMedia({ video: { ...VIDEO, ...choice } });
const openById = (id) => open({ deviceId: { exact: id } });
const close = (stream) => stream.getTracks().forEach((track) => track.stop());
const idOf = (stream) => stream.getVideoTracks()[0].getSettings().deviceId;

/** False only if the browser says that this camera can't focus, as on most ultra-wide ones. */
function canFocus(stream) {
  const modes = stream.getVideoTracks()[0].getCapabilities?.().focusMode;
  return !modes?.length || modes.some((mode) => mode === 'continuous' || mode === 'single-shot');
}

/**
 * Opens the camera chosen last time, or else a back camera that can focus. Phones with
 * several back cameras may offer the ultra-wide one first, which is less sharp.
 */
export async function openCamera() {
  const first = await open({ facingMode: 'environment' });
  const firstId = idOf(first);
  const cameras = await listCameras();
  // By name, because browsers may give the cameras new ids on every visit.
  const remembered = cameras.find(({ name }) => name === recall());
  if (remembered) return remembered.id === firstId ? first : switchTo(first, remembered.id);
  if (canFocus(first)) return first;
  const others = cameras.filter(({ id }) => id !== firstId);
  close(first);
  for (const { id } of others) {
    try {
      const stream = await openById(id);
      const facing = stream.getVideoTracks()[0].getSettings().facingMode;
      if (facing === 'environment' && canFocus(stream)) return stream;
      close(stream);
    } catch {
      // in use, or not usable at this size
    }
  }
  return openById(firstId);
}

/** Switches to a camera the person picked, and remembers it. */
export async function switchCamera(stream, { id, name }) {
  const next = await switchTo(stream, id);
  if (idOf(next) === id) remember(name);
  return next;
}

/** Opens another camera, or the previous one again if that fails. */
async function switchTo(stream, id) {
  const previous = idOf(stream);
  close(stream); // most phones can only open one camera at a time
  try {
    return await openById(id);
  } catch {
    return openById(previous);
  }
}

/** Every camera but the front ones. The browser only names them once it may use one. */
export async function listCameras() {
  const devices = await navigator.mediaDevices.enumerateDevices();
  return devices
    .filter(({ kind, label }) => kind === 'videoinput' && !/front/i.test(label))
    .map(({ deviceId, label }, i) => ({ id: deviceId, name: label || `Camera ${i + 1}` }));
}

export { idOf as cameraId };

// Storage can be blocked, for example in a private window.
function recall() {
  try {
    return localStorage.getItem(REMEMBERED);
  } catch {
    return null;
  }
}

function remember(name) {
  try {
    localStorage.setItem(REMEMBERED, name);
  } catch {
    // it is chosen again next time
  }
}
