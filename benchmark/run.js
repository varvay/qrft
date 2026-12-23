// Compares how long a transfer takes with a looping GIF and with live codes.
//
// It sends real frames through the real decoder and only simulates the camera: each
// code is missed with a given chance, from a fixed seed. See README.md.

import { readFileSync } from 'node:fs';
import { parseFrame, prepareFile, Receiver } from '../src/protocol.js';
import { seededRandom } from './random.js';

const CODES_PER_SECOND = 15;
const RUNS = 3;
const SIZES = [1_000_000, 13_400_000];
const CAMERAS = [
  { name: 'none missed', missed: () => () => false },
  { name: '10% missed', missed: (random) => () => random() < 0.1 },
  { name: '30% missed', missed: (random) => () => random() < 0.3 },
  { name: '42% missed', missed: (random) => () => random() < 0.42 },
  {
    name: '10% missed, and 10 s of every minute',
    missed: (random) => (shown) => shown % (60 * CODES_PER_SECOND) < 10 * CODES_PER_SECOND || random() < 0.1,
  },
];

const data = readFileSync(new URL('./data/random-1mb.bin', import.meta.url));

/** Larger files repeat the data. What the codes hold makes no difference to the result. */
function makeFile(size) {
  const parts = [];
  for (let left = size; left > 0; left -= data.length) parts.push(data.subarray(0, left));
  return new File(parts, 'benchmark.bin');
}

/** Makes frames as they are needed and keeps them for the next run. */
function frameSource(frames) {
  const made = [];
  let ended = false;
  return async (position) => {
    while (!ended && made.length <= position) {
      const { value, done } = await frames.next();
      if (done) ended = true;
      else made.push(parseFrame(value));
    }
    return made[position % made.length]; // a GIF starts over, live codes never end
  };
}

async function transfer(frameAt, isMissed, random) {
  const receiver = new Receiver();
  const start = Math.floor(random() * 100); // the camera starts a little late
  let shown = 0;
  let caught = 0;
  while (!receiver.complete) {
    const frame = await frameAt(start + shown);
    if (!isMissed(shown++)) {
      caught++;
      receiver.add(frame);
    }
  }
  await receiver.file(); // throws unless it is identical
  return { seconds: shown / CODES_PER_SECOND, caught: caught / receiver.needed };
}

const median = (values) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)];
const time = (seconds) => (seconds < 120 ? `${seconds.toFixed(0)} s` : `${(seconds / 60).toFixed(1)} min`);
const percent = (share) => `${((share - 1) * 100).toFixed(0)}%`;

console.log(`${CODES_PER_SECOND} codes per second, median of ${RUNS} runs\n`);
console.log('| File | Camera | GIF | Live | Time saved | GIF: extra codes read | Live: extra codes read |');
console.log('|---|---|---|---|---|---|---|');
for (const size of SIZES) {
  const file = await prepareFile(makeFile(size));
  const modes = [frameSource(file.frames()), frameSource(file.liveFrames())];
  for (const { name, missed } of CAMERAS) {
    const results = [];
    for (const frameAt of modes) {
      const runs = [];
      for (let seed = 1; seed <= RUNS; seed++) {
        const random = seededRandom(seed);
        runs.push(await transfer(frameAt, missed(random), random));
      }
      results.push({ seconds: median(runs.map((run) => run.seconds)), caught: median(runs.map((run) => run.caught)) });
    }
    const [a, b] = results;
    console.log(
      `| ${size / 1e6} MB | ${name} | ${time(a.seconds)} | ${time(b.seconds)} | ` +
        `${Math.round((1 - b.seconds / a.seconds) * 100) || 0}% | ${percent(a.caught)} | ${percent(b.caught)} |`,
    );
  }
}
