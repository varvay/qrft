// A QR encoder for the one kind of code QRFT uses: version 25, error correction
// level L, byte mode. With the size fixed, the layout is worked out once and reused.
// The mask is fixed as well: comparing all eight, as general encoders do, takes
// most of their time and makes no difference to whether the code can be read.

const VERSION = 25;
const ALIGNMENT = [6, 32, 58, 84, 110];
const BLOCKS = 12;
const SHORT_BLOCKS = 8; // these hold one byte less than the others
const SHORT_LENGTH = 106;
const EC_LENGTH = 26;
const DATA_LENGTH = BLOCKS * SHORT_LENGTH + (BLOCKS - SHORT_BLOCKS);
const DEFAULT_MASK = 7;

export const QR_SIZE = VERSION * 4 + 17;
export const QR_CAPACITY = DATA_LENGTH - 3; // the mode and length take 20 bits

const MASKS = [
  (r, c) => (r + c) % 2,
  (r) => r % 2,
  (r, c) => c % 3,
  (r, c) => (r + c) % 3,
  (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2,
  (r, c) => ((r * c) % 2) + ((r * c) % 3),
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2,
];

// GF(256) logarithms, and the Reed-Solomon generator polynomial in log form.
const EXP = new Uint8Array(510);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = EXP[i + 255] = x;
  LOG[x] = i;
  x = (x << 1) ^ (x & 0x80 ? 0x11d : 0);
}
const multiply = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const GENERATOR_LOG = (() => {
  let poly = [1];
  for (let i = 0; i < EC_LENGTH; i++) {
    const next = [...poly, 0];
    poly.forEach((value, j) => (next[j + 1] ^= multiply(value, EXP[i])));
    poly = next;
  }
  return Uint8Array.from(poly.slice(1), (value) => LOG[value]);
})();

/** Writes the error correction bytes for `data` into `out`. */
function errorCorrection(data, out) {
  out.fill(0);
  for (const byte of data) {
    const factor = byte ^ out[0];
    out.copyWithin(0, 1);
    out[EC_LENGTH - 1] = 0;
    if (factor === 0) continue;
    const log = LOG[factor];
    for (let i = 0; i < EC_LENGTH; i++) out[i] ^= EXP[log + GENERATOR_LOG[i]];
  }
}

/** Appends the remainder of a BCH code, as used by the format and version bits. */
function withRemainder(value, polynomial, bits) {
  let rest = value << bits;
  for (let i = 31 - Math.clz32(rest); i >= bits; i--) {
    if ((rest >>> i) & 1) rest ^= polynomial << (i - bits);
  }
  return (value << bits) | rest;
}

function createLayout(mask) {
  const template = new Uint8Array(QR_SIZE * QR_SIZE);
  const fixed = new Uint8Array(QR_SIZE * QR_SIZE);
  const set = (row, col, dark) => {
    template[row * QR_SIZE + col] = dark ? 1 : 0;
    fixed[row * QR_SIZE + col] = 1;
  };

  for (let i = 0; i < QR_SIZE; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }

  const last = QR_SIZE - 1;
  for (const [row, col] of [[3, 3], [3, last - 3], [last - 3, 3]]) {
    for (let y = Math.max(0, row - 4); y <= Math.min(last, row + 4); y++) {
      for (let x = Math.max(0, col - 4); x <= Math.min(last, col + 4); x++) {
        const ring = Math.max(Math.abs(y - row), Math.abs(x - col));
        set(y, x, ring !== 2 && ring !== 4);
      }
    }
  }

  const edge = ALIGNMENT.at(-1);
  for (const row of ALIGNMENT) {
    for (const col of ALIGNMENT) {
      if ((row === 6 && (col === 6 || col === edge)) || (row === edge && col === 6)) continue;
      for (let y = -2; y <= 2; y++) {
        for (let x = -2; x <= 2; x++) set(row + y, col + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
      }
    }
  }

  const LEVEL_L = 1;
  const format = withRemainder((LEVEL_L << 3) | mask, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const bit = (format >>> i) & 1;
    if (i < 8) {
      set(i < 6 ? i : i + 1, 8, bit);
      set(8, last - i, bit);
    } else {
      set(8, i === 8 ? 7 : 14 - i, bit);
      set(QR_SIZE - 15 + i, 8, bit);
    }
  }
  set(QR_SIZE - 8, 8, 1);

  const version = withRemainder(VERSION, 0x1f25, 12);
  for (let i = 0; i < 18; i++) {
    const near = Math.floor(i / 3);
    const far = QR_SIZE - 11 + (i % 3);
    set(near, far, (version >>> i) & 1);
    set(far, near, (version >>> i) & 1);
  }

  // Data runs in a zigzag through columns two wide, from the bottom right.
  const path = [];
  let upwards = true;
  for (let right = last; right > 0; right -= 2) {
    if (right === 6) right--; // the vertical timing pattern
    for (let i = 0; i < QR_SIZE; i++) {
      const row = upwards ? last - i : i;
      for (const col of [right, right - 1]) {
        const at = row * QR_SIZE + col;
        if (fixed[at]) continue;
        path.push(at);
        template[at] = MASKS[mask](row, col) === 0 ? 1 : 0;
      }
    }
    upwards = !upwards;
  }
  return { template, path: Uint16Array.from(path) };
}

const layouts = [];

/** Returns the code as QR_SIZE rows of QR_SIZE modules, one byte each, 1 = dark. */
export function encodeQr(bytes, mask = DEFAULT_MASK) {
  if (bytes.length > QR_CAPACITY) throw new RangeError('Too much data for one QR code.');

  // Mode 0100, a 16-bit length, the bytes, then 0000: everything is shifted by half a byte.
  const data = new Uint8Array(DATA_LENGTH);
  data[0] = 0x40 | (bytes.length >> 12);
  data[1] = bytes.length >> 4;
  data[2] = bytes.length << 4;
  for (let i = 0; i < bytes.length; i++) {
    data[i + 2] |= bytes[i] >> 4;
    data[i + 3] = bytes[i] << 4;
  }
  for (let i = bytes.length + 3, pad = 0xec; i < DATA_LENGTH; i++, pad ^= 0xec ^ 0x11) data[i] = pad;

  // Split over the blocks, whose bytes are then interleaved.
  const codewords = new Uint8Array(DATA_LENGTH + BLOCKS * EC_LENGTH);
  const ec = new Uint8Array(EC_LENGTH);
  for (let block = 0, from = 0; block < BLOCKS; block++) {
    const length = SHORT_LENGTH + (block < SHORT_BLOCKS ? 0 : 1);
    const part = data.subarray(from, from + length);
    from += length;
    for (let i = 0; i < SHORT_LENGTH; i++) codewords[i * BLOCKS + block] = part[i];
    if (length > SHORT_LENGTH) codewords[SHORT_LENGTH * BLOCKS + block - SHORT_BLOCKS] = part[SHORT_LENGTH];
    errorCorrection(part, ec);
    for (let i = 0; i < EC_LENGTH; i++) codewords[DATA_LENGTH + i * BLOCKS + block] = ec[i];
  }

  const { template, path } = (layouts[mask] ??= createLayout(mask));
  const modules = template.slice();
  for (let i = 0, bit = 0; i < codewords.length; i++) {
    for (let shift = 7; shift >= 0; shift--) modules[path[bit++]] ^= (codewords[i] >> shift) & 1;
  }
  return modules;
}
