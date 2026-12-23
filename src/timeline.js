import { CHUNK_SIZE } from './protocol.js';

/** What the reader measures. The first ones are charted, the others are only in the CSV. */
export const MEASURES = [
  { key: 'speed', name: 'Speed', unit: 'KB/s' },
  { key: 'missed', name: 'Missed codes', unit: '%', max: 100 },
  { key: 'camera', name: 'Camera', unit: 'images/s' },
  { key: 'checked', name: 'Checked', unit: 'images/s' },
  { key: 'readable', name: 'Readable images', unit: '%', max: 100 },
  { key: 'codes', name: 'Codes per readable image', unit: '' },
  { key: 'copy', name: 'Copying an image', unit: 'ms' },
  { key: 'read', name: 'Reading an image', unit: 'ms' },
  { key: 'moduleSize', name: 'QR module size', unit: 'pixels', chart: false },
  { key: 'focusDistance', name: 'Focus distance', unit: 'm', chart: false },
  { key: 'exposureTime', name: 'Exposure time', unit: '0.1 ms', chart: false },
  { key: 'iso', name: 'ISO', unit: '', chart: false },
];

const ratio = (part, whole) => (whole > 0 ? part / whole : null);
const percent = (share) => (share === null ? null : 100 * Math.min(1, Math.max(0, share)));

/** Records running totals during a scan, and turns them into values over time. */
export class Timeline {
  #totals = [];

  /** `totals` holds everything counted so far, `seconds` since the first QR code. */
  add(totals) {
    if (totals.seconds > (this.#totals.at(-1)?.seconds ?? -1)) this.#totals.push(totals);
  }

  /** Averages the scan over at most `count` equal stretches. A value is null where nothing was measured. */
  points(count = Infinity) {
    const step = Math.max(1, Math.ceil((this.#totals.length - 1) / count));
    const points = [];
    for (let i = 0; i < this.#totals.length - 1; i += step) {
      const from = this.#totals[i];
      const to = this.#totals[Math.min(i + step, this.#totals.length - 1)];
      const change = (key) => to[key] - from[key];
      const missed = ratio(change('caught'), change('shown'));
      points.push({
        seconds: to.seconds,
        speed: (change('received') * CHUNK_SIZE) / 1000 / change('seconds'),
        missed: missed === null ? null : percent(1 - missed),
        camera: change('images') / change('seconds'),
        checked: change('checked') / change('seconds'),
        readable: percent(ratio(change('readable'), change('checked'))),
        copy: ratio(change('copyTime'), change('checked')),
        read: ratio(change('readTime'), change('checked')),
        codes: ratio(change('codes'), change('readable')),
        moduleSize: ratio(change('moduleSizes'), change('codes')),
        focusDistance: to.focusDistance,
        exposureTime: to.exposureTime,
        iso: to.iso,
      });
    }
    return points;
  }

  /** One line per second. */
  csv() {
    const header = ['Seconds', ...MEASURES.map(({ name, unit }) => (unit ? `${name} (${unit})` : name))];
    const rows = this.points().map((point) =>
      ['seconds', ...MEASURES.map(({ key }) => key)].map((key) => point[key]?.toFixed(key === 'focusDistance' ? 3 : 1) ?? ''),
    );
    return [header, ...rows].map((row) => row.join(',')).join('\n') + '\n';
  }
}
