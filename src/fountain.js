// Recovery codes: a random linear fountain code over GF(2).
//
// The data is cut into K equal chunks, sent first as they are. Each recovery
// chunk after that is the XOR of a random half of the chunks. Any K chunks, plus
// one or two, are enough to work out the rest, so it doesn't matter which are missed.
//
// To keep the maths fast, chunks are dealt out over blocks of at most BLOCK_SIZE,
// and each recovery chunk mixes one block. Chunk i belongs to block i % blocks.

const BLOCK_SIZE = 1024;

const blockCount = (chunks) => Math.ceil(chunks / BLOCK_SIZE);
const blockLength = (chunks, block) => Math.ceil((chunks - block) / blockCount(chunks));

function xor(target, source) {
  for (let i = 0; i < target.length; i++) target[i] ^= source[i];
}

const hasBit = (mask, bit) => (mask[bit >>> 5] >>> (bit & 31)) & 1;

/** Which chunks of its block a recovery chunk mixes. Both sides derive this from its number. */
function recoveryMask(number, length) {
  const mask = new Uint32Array(Math.ceil(length / 32));
  let state = number;
  for (let i = 0; i < mask.length; i++) {
    // splitmix32
    state = (state + 0x9e3779b9) | 0;
    let z = state ^ (state >>> 16);
    z = Math.imul(z, 0x21f0aaad);
    z ^= z >>> 15;
    z = Math.imul(z, 0x735a2d97);
    mask[i] = z ^ (z >>> 15);
  }
  if (length % 32) mask[mask.length - 1] &= (1 << length % 32) - 1;
  if (mask.every((word) => word === 0)) mask[0] = 1;
  return mask;
}

const READ_AHEAD = 64;

/** Yields read(0) to read(count - 1) in order. Waiting for them one by one would be slow. */
export async function* readAhead(count, read) {
  for (let from = 0; from < count; from += READ_AHEAD) {
    const length = Math.min(READ_AHEAD, count - from);
    yield* await Promise.all(Array.from({ length }, (_, i) => read(from + i)));
  }
}

/**
 * Yields `count` recovery chunks. `readChunk(i)` returns chunk i as a Uint32Array.
 * Works through one block at a time, so only that block is held in memory.
 */
export async function* recoveryChunks(chunks, count, readChunk) {
  const blocks = blockCount(chunks);
  const finished = []; // one Blob of recovery chunks per block
  let chunkBytes = 0;
  for (let block = 0; block < blocks; block++) {
    const data = [];
    const length = blockLength(chunks, block);
    for await (const chunk of readAhead(length, (i) => readChunk(block + i * blocks))) data.push(chunk);
    const mixed = [];
    for (let number = block; number < count; number += blocks) {
      const mask = recoveryMask(number, data.length);
      const sum = new Uint32Array(data[0].length);
      for (let i = 0; i < data.length; i++) if (hasBit(mask, i)) xor(sum, data[i]);
      mixed.push(sum);
    }
    chunkBytes = data[0].byteLength;
    finished.push(new Blob(mixed));
  }
  yield* readAhead(count, async (number) => {
    const at = Math.floor(number / blocks) * chunkBytes;
    return new Uint8Array(await finished[number % blocks].slice(at, at + chunkBytes).arrayBuffer());
  });
}

/** Solves one block by Gaussian elimination, one chunk at a time as they arrive. */
class BlockDecoder {
  // rows[i] is a sum of chunks whose first chunk is i.
  rows = [];
  rank = 0;

  constructor(length) {
    this.length = length;
  }

  /** Returns whether the chunk told us anything new. Changes `mask` and `data`. */
  add(mask, data) {
    for (let i = 0; i < this.length; i++) {
      if (!hasBit(mask, i)) continue;
      const row = this.rows[i];
      if (!row) {
        this.rows[i] = { mask, data };
        this.rank++;
        if (this.rank === this.length) this.#solve();
        return true;
      }
      xor(mask, row.mask);
      xor(data, row.data);
    }
    return false;
  }

  #solve() {
    for (let i = this.length - 1; i >= 0; i--) {
      const { mask, data } = this.rows[i];
      for (let j = i + 1; j < this.length; j++) if (hasBit(mask, j)) xor(data, this.rows[j].data);
    }
  }
}

export class FountainDecoder {
  /** How many independent chunks have arrived. Complete when this reaches `chunks`. */
  received = 0;
  #blocks;
  #seen = new Set();

  constructor(chunks) {
    this.chunks = chunks;
    this.#blocks = Array.from({ length: blockCount(chunks) }, (_, b) => new BlockDecoder(blockLength(chunks, b)));
  }

  get complete() {
    return this.received === this.chunks;
  }

  /** Takes chunk `index`: a chunk of the data below K, a recovery chunk from K on. */
  add(index, payload) {
    if (this.#seen.has(index)) return;
    this.#seen.add(index);
    const number = index < this.chunks ? index : index - this.chunks;
    const block = this.#blocks[number % this.#blocks.length];
    if (block.rank === block.length) return;
    let mask;
    if (index < this.chunks) {
      const bit = Math.floor(index / this.#blocks.length);
      mask = new Uint32Array(Math.ceil(block.length / 32));
      mask[bit >>> 5] = 1 << (bit & 31);
    } else {
      mask = recoveryMask(number, block.length);
    }
    if (block.add(mask, new Uint32Array(payload.slice().buffer))) this.received++;
  }

  /** All chunks in order, once complete. */
  result() {
    const count = this.#blocks.length;
    return Array.from({ length: this.chunks }, (_, i) => this.#blocks[i % count].rows[Math.floor(i / count)].data);
  }
}
