// Every QR code carries one frame:
//
//   magic "QRF1" | transfer id | frame index | frame count | CRC-32 | payload
//
// All integers are big-endian uint32. The CRC covers everything but itself.
// Frame 0 holds the manifest (JSON: name, type, size, sha256). Frame n holds
// the n-th chunk of the file. The transfer id is the start of the SHA-256.

import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';

const MAGIC = 0x51524631; // "QRF1"
const HEADER_SIZE = 20;
const FRAME_CAPACITY = 1273; // bytes in a version 25 QR code at error correction level L

export const CHUNK_SIZE = FRAME_CAPACITY - HEADER_SIZE;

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
  if (bytes.length < HEADER_SIZE) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0) !== MAGIC) return null;
  const payload = bytes.slice(HEADER_SIZE);
  if (view.getUint32(16) !== crc32(bytes.subarray(0, 16), payload)) return null;
  const frame = { id: view.getUint32(4), index: view.getUint32(8), count: view.getUint32(12), payload };
  return frame.index < frame.count ? frame : null;
}

export const frameCount = (fileSize) => 1 + Math.ceil(fileSize / CHUNK_SIZE);

async function hashBlob(blob) {
  const step = 4 * 1024 * 1024;
  const hash = sha256.create();
  for (let at = 0; at < blob.size; at += step) {
    hash.update(new Uint8Array(await blob.slice(at, at + step).arrayBuffer()));
  }
  return bytesToHex(hash.digest());
}

/** Yields every frame of a file in order, reading one chunk at a time. */
export async function* fileFrames(file) {
  const hash = await hashBlob(file);
  const id = parseInt(hash.slice(0, 8), 16);
  const count = frameCount(file.size);
  const manifest = { name: file.name, type: file.type, size: file.size, sha256: hash };
  const payload = new TextEncoder().encode(JSON.stringify(manifest));
  if (payload.length > CHUNK_SIZE) throw new Error('The file name is too long.');
  yield buildFrame({ id, index: 0, count, payload });
  for (let index = 1; index < count; index++) {
    const chunk = file.slice((index - 1) * CHUNK_SIZE, index * CHUNK_SIZE);
    yield buildFrame({ id, index, count, payload: new Uint8Array(await chunk.arrayBuffer()) });
  }
}

/** Collects frames in any order and rebuilds the file once all have arrived. */
export class Receiver {
  id = null;
  count = 0;
  received = 0;
  manifest = null;
  #payloads = [];

  get complete() {
    return this.count > 0 && this.received === this.count;
  }

  /** Returns "new", "duplicate", or "other" for a frame of a different file. */
  add(frame) {
    if (this.id === null) {
      this.id = frame.id;
      this.count = frame.count;
    } else if (frame.id !== this.id || frame.count !== this.count) {
      return 'other';
    }
    if (this.#payloads[frame.index]) return 'duplicate';
    this.#payloads[frame.index] = frame.payload;
    this.received++;
    if (frame.index === 0) this.manifest = JSON.parse(new TextDecoder().decode(frame.payload));
    return 'new';
  }

  /** Returns the file. Throws unless it is identical to the one that was sent. */
  async file() {
    const { name, type, size, sha256: expected } = this.manifest;
    const file = new File(this.#payloads.slice(1), name, { type });
    if (file.size !== size || (await hashBlob(file)) !== expected) {
      throw new Error('The rebuilt file does not match the original.');
    }
    return file;
  }
}
