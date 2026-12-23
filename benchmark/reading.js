// Measures how many codes the reader finds in synthesized camera images, and how long
// it takes, when several codes are on screen at once. See README.md.

import { readFileSync } from 'node:fs';
import { prepareZXingModule } from 'zxing-wasm/reader';
import { decodeImage } from '../src/decode.js';
import { parseFrame, prepareFile } from '../src/protocol.js';
import { photograph } from './camera.js';
import { seededRandom } from './random.js';

const IMAGES = 6;
const LAYOUTS = [[1, 1], [2, 1], [3, 2], [4, 2]]; // columns and rows
const BLURS = [0, 0.5, 1, 1.5, 2, 3]; // pixels

const wasm = new URL('../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url);
prepareZXingModule({ overrides: { wasmBinary: readFileSync(wasm).buffer } });

const data = readFileSync(new URL('./data/random-1mb.bin', import.meta.url));
const { liveFrames } = await prepareFile(new File([data], 'benchmark.bin'));
const frames = liveFrames();

console.log(`1920 x 1080 images, ${IMAGES} for each number\n`);
console.log(`| Codes | Pixels per module | Time per image | ${BLURS.map((blur) => `Blur ${blur} px`).join(' | ')} |`);
console.log(`|---|---|---|${BLURS.map(() => '---|').join('')}`);
for (const [columns, rows] of LAYOUTS) {
  const shares = [];
  let time = 0;
  let size = 0;
  for (const blur of BLURS) {
    const random = seededRandom(1);
    let read = 0;
    for (let i = 0; i < IMAGES; i++) {
      const codes = [];
      while (codes.length < columns * rows) codes.push((await frames.next()).value);
      const image = photograph(codes, columns, blur, random);
      size = image.moduleSize;
      const startedAt = performance.now();
      const found = await decodeImage(image);
      time += performance.now() - startedAt;
      const expected = new Set(codes.map((bytes) => parseFrame(bytes).index));
      read += found.filter((frame) => expected.has(frame.index)).length;
    }
    shares.push(`${Math.round((read / (IMAGES * columns * rows)) * 100)}%`);
  }
  const average = time / (IMAGES * BLURS.length);
  console.log(`| ${columns} x ${rows} | ${size.toFixed(1)} | ${average.toFixed(0)} ms | ${shares.join(' | ')} |`);
}
