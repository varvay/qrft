import { CHUNK_SIZE } from './protocol.js';

/** What the reader charts, in this order. */
export const MEASURES = [
  { key: 'speed', name: 'Speed', unit: 'KB/s' },
  { key: 'missed', name: 'Missed codes', unit: '%', max: 100 },
  { key: 'camera', name: 'Camera', unit: 'images/s' },
  { key: 'checked', name: 'Checked', unit: 'images/s' },
  { key: 'readable', name: 'Readable images', unit: '%', max: 100 },
  { key: 'codes', name: 'Codes per readable image', unit: '' },
  { key: 'copy', name: 'Copying an image', unit: 'ms' },
  { key: 'read', name: 'Reading an image', unit: 'ms' },
];

const ratio = (part, whole) => (whole > 0 ? part / whole : null);
const percent = (share) => (share === null ? null : 100 * Math.min(1, Math.max(0, share)));

/** Records running totals during a scan, and turns them into values over time. */
export class Timeline {
  #totals = [];
  #details = []; // for each entry of #totals, more named values of that second

  /**
   * `totals` holds everything counted so far, `seconds` since the first QR code.
   * `details` are values of the last second, by the name they get in the CSV.
   */
  add(totals, details = {}) {
    if (totals.seconds <= (this.#totals.at(-1)?.seconds ?? -1)) return;
    this.#totals.push(totals);
    this.#details.push(details);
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
      });
    }
    return points;
  }

  /** One line per second, then a line for each of the `facts` about the whole scan. */
  csv(facts = {}) {
    const names = [...new Set(this.#details.flatMap(Object.keys))];
    const header = ['Seconds', ...MEASURES.map(({ name, unit }) => (unit ? `${name} (${unit})` : name)), ...names];
    const rows = this.points().map((point, i) => [
      ...['seconds', ...MEASURES.map(({ key }) => key)].map((key) => point[key]),
      ...names.map((name) => this.#details[i + 1][name]),
    ]);
    const notes = Object.entries(facts).map(([name, value]) => [`# ${name}`, value]);
    return [header, ...rows, ...notes].map((row) => row.map(cell).join(',')).join('\n') + '\n';
  }
}

function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(Number(value.toFixed(3)));
  const text = String(value);
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
