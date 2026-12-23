// Recovery codes: a random linear code over GF(2) with a sliding window.
//
// The data is cut into K equal chunks, sent first as they are. Each recovery chunk
// after that is the XOR of a random half of the chunks in a window of WINDOW columns.
// Almost any K chunks are enough to work out the rest, so it doesn't matter which are
// missed. The windows overlap, so spare recovery chunks in one place make up for a
// shortage in another. Separate blocks can't do that, and the last one keeps you waiting.
//
// Chunks are spread over the columns, so that a run of missed chunks leaves gaps that
// are far apart. For the same reason the windows are spread evenly.

const WINDOW = 512;
const GOLDEN_RATIO = (Math.sqrt(5) - 1) / 2;
const READ_AHEAD = 64;
const PAUSE_EVERY = 50; // milliseconds

function xor(target, source) {
  for (let i = 0; i < target.length; i++) target[i] ^= source[i];
}

const lowestBit = (word) => 31 - Math.clz32(word & -word);

const gcd = (a, b) => (b ? gcd(b, a % b) : a);

/** Column c holds chunk (c * stride) % chunks. */
function columnStride(chunks) {
  let stride = Math.max(1, Math.round(chunks * GOLDEN_RATIO));
  while (gcd(stride, chunks) !== 1) stride++;
  return stride;
}

const windowLength = (chunks) => Math.min(WINDOW, chunks);

/** Where the window of a recovery chunk starts. More start at both ends, where fewer overlap. */
function windowStart(number, chunks) {
  const last = chunks - windowLength(chunks);
  if (last === 0) return 0;
  const start = Math.floor(((number * GOLDEN_RATIO) % 1) * (last + WINDOW + 1)) - WINDOW / 2;
  return Math.min(last, Math.max(0, start));
}

/**
 * Which columns a recovery chunk mixes, derived from its number by both sides. Bit b of
 * words[i] stands for column 32 * (first + i) + b.
 */
function recoveryMask(number, chunks) {
  const start = windowStart(number, chunks);
  const end = start + windowLength(chunks);
  const first = start >>> 5;
  const words = new Uint32Array(WINDOW / 32 + 1);
  let state = number;
  for (let i = 0; i < words.length; i++) {
    // splitmix32
    state = (state + 0x9e3779b9) | 0;
    let z = state ^ (state >>> 16);
    z = Math.imul(z, 0x21f0aaad);
    z ^= z >>> 15;
    z = Math.imul(z, 0x735a2d97);
    words[i] = z ^ (z >>> 15);

    const column = 32 * (first + i);
    if (column < start) words[i] &= -1 << (start - column);
    if (column >= end) words[i] = 0;
    else if (end - column < 32) words[i] &= (1 << (end - column)) - 1;
  }
  if (words.every((word) => word === 0)) words[0] = 1 << (start & 31);
  return { start, first, words };
}

/** Calls `visit` with every column in a mask. */
function forEachColumn({ first, words }, visit) {
  for (let i = 0; i < words.length; i++) {
    for (let word = words[i]; word; word &= word - 1) visit(32 * (first + i) + lowestBit(word));
  }
}

/** Yields read(0) to read(count - 1) in order. Waiting for them one by one would be slow. */
export async function* readAhead(count, read) {
  for (let from = 0; from < count; from += READ_AHEAD) {
    const length = Math.min(READ_AHEAD, count - from);
    yield* await Promise.all(Array.from({ length }, (_, i) => read(from + i)));
  }
}

/**
 * Mixes recovery chunks `from` to `from + count - 1` and returns a function that reads
 * one. Goes through the data once and holds only one window of it in memory.
 */
async function mixRecovery(chunks, from, count, readChunk) {
  const length = windowLength(chunks);
  const stride = columnStride(chunks);
  const masks = Array.from({ length: count }, (_, i) => ({ i, start: windowStart(from + i, chunks) }));
  masks.sort((a, b) => a.start - b.start);

  const window = new Array(length); // column c is at c % length
  const place = new Uint32Array(count); // where in `mixed` each recovery chunk went
  const mixed = [];
  let sums = [];
  let done = 0;
  let column = 0;
  let chunkBytes = 0;
  for await (const chunk of readAhead(chunks, (c) => readChunk((c * stride) % chunks))) {
    chunkBytes = chunk.byteLength;
    window[column % length] = chunk;
    while (done < count && masks[done].start + length - 1 === column) {
      const { i } = masks[done];
      const sum = new Uint32Array(chunk.length);
      forEachColumn(recoveryMask(from + i, chunks), (c) => xor(sum, window[c % length]));
      sums.push(sum);
      place[i] = done++;
      if (sums.length === WINDOW || done === count) {
        mixed.push(new Blob(sums));
        sums = [];
      }
    }
    column++;
  }
  return async (i) => {
    const at = (place[i] % WINDOW) * chunkBytes;
    const blob = mixed[Math.floor(place[i] / WINDOW)];
    return new Uint8Array(await blob.slice(at, at + chunkBytes).arrayBuffer());
  };
}

/** Yields `count` recovery chunks. `readChunk(i)` returns chunk i as a Uint32Array. */
export async function* recoveryChunks(chunks, count, readChunk) {
  yield* readAhead(count, await mixRecovery(chunks, 0, count, readChunk));
}

/**
 * Yields new recovery chunks forever. Mixes them in batches, each while the one before
 * is in use. The first starts right away, so call this before the chunks are needed.
 */
export function endlessRecoveryChunks(chunks, readChunk) {
  const batch = Math.max(256, Math.ceil(chunks / 2));
  let next = mixRecovery(chunks, 0, batch, readChunk);
  next.catch(() => {}); // reported when the batch is used
  return (async function* () {
    for (let from = batch; ; from += batch) {
      const read = await next;
      next = mixRecovery(chunks, from, batch, readChunk);
      next.catch(() => {});
      yield* readAhead(batch, read);
    }
  })();
}

/** Works out missing chunks by Gaussian elimination, one chunk at a time as they arrive. */
export class FountainDecoder {
  /** How many independent chunks have arrived. Complete when this reaches `chunks`. */
  received = 0;
  // data[c] is a sum of columns whose first column is c. masks[c] tells which, or is
  // missing when the sum is column c alone.
  #data = [];
  #masks = [];
  #columns; // the column of each chunk
  #seen = new Set();

  constructor(chunks) {
    this.chunks = chunks;
    const stride = columnStride(chunks);
    this.#columns = new Uint32Array(chunks);
    for (let column = 0; column < chunks; column++) this.#columns[(column * stride) % chunks] = column;
  }

  get complete() {
    return this.received === this.chunks;
  }

  /** Takes chunk `index`: a chunk of the data below K, a recovery chunk from K on. */
  add(index, payload) {
    if (this.complete || this.#seen.has(index)) return;
    this.#seen.add(index);
    const data = new Uint32Array(payload.slice().buffer);
    if (index >= this.chunks) {
      this.#reduce(recoveryMask(index - this.chunks, this.chunks), data);
      return;
    }
    const column = this.#columns[index];
    if (!this.#data[column]) {
      this.#data[column] = data;
      this.received++;
    } else if (this.#masks[column]) {
      const words = new Uint32Array(WINDOW / 32 + 1);
      words[0] = 1 << (column & 31);
      this.#reduce({ first: column >>> 5, words }, data);
    }
  }

  /** Subtracts known sums until the first column is new, or nothing is left. */
  #reduce(mask, data) {
    const { words } = mask;
    for (;;) {
      const empty = words.findIndex((word) => word !== 0);
      if (empty === -1) return;
      if (empty > 0) {
        words.copyWithin(0, empty);
        words.fill(0, words.length - empty);
        mask.first += empty;
      }
      const bit = lowestBit(words[0]);
      const column = 32 * mask.first + bit;
      if (!this.#data[column]) {
        this.#data[column] = data;
        this.#masks[column] = mask;
        this.received++;
        return;
      }
      xor(data, this.#data[column]);
      if (this.#masks[column]) xor(words, this.#masks[column].words);
      else words[0] &= ~(1 << bit);
    }
  }

  /** All chunks in order, once complete. Pauses now and then so that the page can respond. */
  async result() {
    let pausedAt = performance.now();
    for (let column = this.chunks - 1; column >= 0; column--) {
      const mask = this.#masks[column];
      if (!mask) continue;
      const data = this.#data[column];
      forEachColumn(mask, (c) => c !== column && xor(data, this.#data[c]));
      this.#masks[column] = undefined;
      if (performance.now() - pausedAt > PAUSE_EVERY) {
        await new Promise((resolve) => setTimeout(resolve));
        pausedAt = performance.now();
      }
    }
    return Array.from(this.#columns, (column) => this.#data[column]);
  }
}
