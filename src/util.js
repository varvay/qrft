export const $ = (id) => document.getElementById(id);

export function formatSize(bytes) {
  const units = ['bytes', 'KB', 'MB', 'GB'];
  let unit = 0;
  while (bytes >= 1000 && unit < units.length - 1) {
    bytes /= 1000;
    unit++;
  }
  return `${unit === 0 ? bytes : bytes.toFixed(1)} ${units[unit]}`;
}

export function formatTime(seconds) {
  if (seconds < 60) return `${Math.max(1, Math.round(seconds))} s`;
  const minutes = Math.round(seconds / 60);
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/**
 * Keeps the screen on until `release()` is called. Browsers drop the lock when the page
 * is hidden, so it is taken again on return. `onRefused` is called if it can't be had.
 */
export function keepScreenOn(onRefused) {
  let lock = null;
  let released = false;
  const take = async () => {
    if (released || document.hidden) return;
    try {
      const taken = await navigator.wakeLock.request('screen');
      if (released) taken.release();
      else lock = taken;
    } catch {
      if (!released && !document.hidden) onRefused?.();
    }
  };
  document.addEventListener('visibilitychange', take);
  take();
  return {
    release() {
      released = true;
      document.removeEventListener('visibilitychange', take);
      lock?.release();
    },
  };
}
