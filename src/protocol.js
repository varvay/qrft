// Every QR code carries one frame:
//
//   magic "QRF3" | transfer id | chunk index | chunk count K | CRC-32 | chunk
//
// All integers are big-endian uint32. The CRC covers everything but itself.
// The chunks together hold the manifest (JSON: name, type, size, sha256), its
// length as a big-endian uint16 in front, the file, and zeros up to a full chunk.
// Indexes from K on are recovery chunks, see fountain.js. The transfer id is the
// start of the file's SHA-256.

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { endlessRecoveryChunks, FountainDecoder, readAhead, recoveryChunks } from './fountain.js';

const MAGIC = 0x51524633; // "QRF3"
const HEADER_SIZE = 20;
const FRAME_CAPACITY = 1273; // bytes in a version 25 QR code at error correction level L

// Whole 32-bit words, so that chunks can be mixed a word at a time.
export const CHUNK_SIZE = (FRAME_CAPACITY - HEADER_SIZE) & ~3;

// Recovery chunks per chunk in a GIF. The reader stops as soon as it has enough, so a higher
// value only makes the GIF larger. At 0.5 one loop is enough with a third missed.
const RECOVERY_RATIO = 0.5;

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let i = 0; i < 8; i++) n = n & 1 ? (n >>> 1) ^ 0xedb88320 : n >>> 1;
  return n;
});

function crc32(...parts) {
  let crc = ~0;
  for (const part of parts) {
    for (const byte of part) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return ~crc >>> 0;
}

export function buildFrame({ id, index, count, payload }) {
  const bytes = new Uint8Array(HEADER_SIZE + payload.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, MAGIC);
  view.setUint32(4, id);
  view.setUint32(8, index);
  view.setUint32(12, count);
  bytes.set(payload, HEADER_SIZE);
  view.setUint32(16, crc32(bytes.subarray(0, 16), payload));
  return bytes;
}

/** Returns the frame, or null if the bytes are not an intact QRFT frame. */
export function parseFrame(bytes) {
  if (bytes.length !== HEADER_SIZE + CHUNK_SIZE) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== MAGIC) return null;
  const payload = bytes.slice(HEADER_SIZE);
  if (view.getUint32(16) !== crc32(bytes.subarray(0, 16), payload)) return null;
  const frame = { id: view.getUint32(4), index: view.getUint32(8), count: view.getUint32(12), payload };
  return frame.count > 0 ? frame : null;
}

async function hashBlob(blob) {
  const step = 4 * 1024 * 1024;
  const hash = sha256.create();
  for (let at = 0; at < blob.size; at += step) {
    hash.update(new Uint8Array(await blob.slice(at, at + step).arrayBuffer()));
  }
  return bytesToHex(hash.digest());
}

/**
 * Prepares a file for sending. `needed` is how many frames the reader has to catch,
 * `frames()` yields the `total` frames of a GIF, and `liveFrames()` never ends: after
 * the file itself it keeps making new recovery frames, so none is ever repeated.
 */
export async function prepareFile(file) {
  const hash = await hashBlob(file);
  const manifest = { name: file.name, type: file.type, size: file.size, sha256: hash };
  const json = new TextEncoder().encode(JSON.stringify(manifest));
  // The reader shows the name early, which needs the manifest to fit in one chunk.
  if (json.length + 2 > CHUNK_SIZE) throw new Error('The file name is too long.');
  const data = new Blob([Uint8Array.of(json.length >> 8, json.length & 0xff), json, file]);

  const id = parseInt(hash.slice(0, 8), 16);
  const needed = Math.ceil(data.size / CHUNK_SIZE);
  const recovery = Math.ceil(needed * RECOVERY_RATIO);

  async function readChunk(index) {
    const chunk = new Uint8Array(CHUNK_SIZE);
    chunk.set(new Uint8Array(await data.slice(index * CHUNK_SIZE, (index + 1) * CHUNK_SIZE).arrayBuffer()));
    return chunk;
  }
  const readWords = async (index) => new Uint32Array((await readChunk(index)).buffer);

  async function* withRecovery(recoveryPayloads) {
    let index = 0;
    for await (const payload of readAhead(needed, readChunk)) {
      yield buildFrame({ id, index: index++, count: needed, payload });
    }
    for await (const payload of recoveryPayloads) {
      yield buildFrame({ id, index: index++, count: needed, payload });
    }
  }
  return {
    needed,
    total: needed + recovery,
    frames: () => withRecovery(recoveryChunks(needed, recovery, readWords)),
    liveFrames: () => withRecovery(endlessRecoveryChunks(needed, readWords)),
  };
}

function parseManifest(chunk) {
  const length = (chunk[0] << 8) | chunk[1];
  return { end: 2 + length, ...JSON.parse(new TextDecoder().decode(chunk.subarray(2, 2 + length))) };
}

/** Collects frames in any order and rebuilds the file once enough have arrived. */
export class Receiver {
  id = null;
  needed = 0;
  manifest = null;
  #decoder = null;

  get received() {
    return this.#decoder?.received ?? 0;
  }

  get complete() {
    return this.#decoder?.complete ?? false;
  }

  /** Returns false, and ignores the frame, if it belongs to a different file. */
  add({ id, index, count, payload }) {
    if (!this.#decoder) {
      this.id = id;
      this.needed = count;
      this.#decoder = new FountainDecoder(count);
    } else if (id !== this.id || count !== this.needed) {
      return false;
    }
    this.#decoder.add(index, payload);
    if (index === 0) this.manifest ??= parseManifest(payload);
    return true;
  }

  /** Returns the file. Throws unless it is identical to the one that was sent. */
  async file() {
    const chunks = await this.#decoder.result();
    const { end, name, type, size, sha256: expected } = parseManifest(new Uint8Array(chunks[0].buffer));
    const file = new File([new Blob(chunks).slice(end, end + size)], name, { type });
    if (file.size !== size || (await hashBlob(file)) !== expected) {
      throw new Error('The rebuilt file does not match the original.');
    }
    return file;
  }
}

/** Estimates which share of the codes on screen the camera missed, from the gaps between them. */
export class MissCounter {
  // Images are read side by side, and hard ones take long, so codes can arrive out of order.
  static #DISORDER = 64;
  shown = 0;
  caught = 0;
  #last = null;
  #recent = [];

  add(index) {
    if (this.#recent.includes(index)) return; // the camera sees each code several times
    this.#recent = [index, ...this.#recent].slice(0, 2 * MissCounter.#DISORDER);
    this.caught++;
    if (this.#last === null || index < this.#last - MissCounter.#DISORDER) {
      this.shown++; // the first code, or the GIF started over
    } else if (index < this.#last) {
      return; // decoded out of order, so already counted as shown
    } else {
      this.shown += index - this.#last;
    }
    this.#last = index;
  }

  get missed() {
    return this.shown ? Math.max(0, 1 - this.caught / this.shown) : 0;
  }
}
