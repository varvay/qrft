// Writes the synthesized file that the benchmark sends. The same seed always gives the
// same bytes, so this only needs to run again if the data itself should change.

import { writeFileSync } from 'node:fs';
import { seededRandom } from './random.js';

const random = seededRandom(1);
const bytes = Uint8Array.from({ length: 1_000_000 }, () => random() * 256);
writeFileSync(new URL('./data/random-1mb.bin', import.meta.url), bytes);
