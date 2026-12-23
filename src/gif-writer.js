// A GIF writer for square, black and white animations that loop forever. With only
// two colours, the compressor can look strings up directly instead of hashing them.

const MIN_CODE_SIZE = 2; // the smallest GIF allows
const CLEAR = 1 << MIN_CODE_SIZE;
const END = CLEAR + 1;
const MAX_CODES = 4096;

const uint16 = (n) => [n & 0xff, n >> 8];
const ascii = (text) => [...text].map((char) => char.charCodeAt(0));

export const GIF_TRAILER = Uint8Array.of(0x3b);

export function gifHeader(size) {
  return Uint8Array.from([
    ...ascii('GIF89a'), ...uint16(size), ...uint16(size),
    0x80, 0, 0, // a palette of two colours:
    255, 255, 255, 0, 0, 0, // 0 = white, 1 = black
    0x21, 0xff, 11, ...ascii('NETSCAPE2.0'), 3, 1, ...uint16(0), 0, // loop forever
  ]);
}

/** `pixels` holds one byte per pixel, 0 or 1. `delay` is in hundredths of a second. */
export function gifFrame(pixels, size, delay) {
  const data = compress(pixels);
  const head = [
    0x21, 0xf9, 4, 0, ...uint16(delay), 0, 0, // graphic control
    0x2c, ...uint16(0), ...uint16(0), ...uint16(size), ...uint16(size), 0, // image descriptor
    MIN_CODE_SIZE,
  ];
  const out = new Uint8Array(head.length + Math.ceil(data.length / 255) + data.length + 1);
  out.set(head);
  let at = head.length;
  for (let from = 0; from < data.length; from += 255) {
    const block = data.subarray(from, from + 255);
    out[at++] = block.length;
    out.set(block, at);
    at += block.length;
  }
  return out; // the last byte stays 0, which ends the image
}

/** LZW as GIF defines it. */
function compress(pixels) {
  // At worst one 12-bit code per pixel, plus the control codes.
  const out = new Uint8Array(Math.ceil(pixels.length * 1.5) + 16);
  let length = 0;
  let bits = 0;
  let bitCount = 0;
  let codeSize = MIN_CODE_SIZE + 1;
  const write = (code) => {
    bits |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      out[length++] = bits;
      bits >>>= 8;
      bitCount -= 8;
    }
  };

  // next[2 * code + pixel] is the code for that string plus one more pixel, or 0.
  const next = new Uint16Array(2 * MAX_CODES);
  let nextCode = END + 1;

  write(CLEAR);
  let code = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const slot = 2 * code + pixels[i];
    if (next[slot]) {
      code = next[slot];
      continue;
    }
    write(code);
    code = pixels[i];
    if (nextCode < MAX_CODES) {
      if (nextCode === 1 << codeSize) codeSize++;
      next[slot] = nextCode++;
    } else {
      write(CLEAR);
      next.fill(0);
      nextCode = END + 1;
      codeSize = MIN_CODE_SIZE + 1;
    }
  }
  write(code);
  // Reading that code makes the decoder add one more entry, which can widen the next code.
  if (nextCode === 1 << codeSize && codeSize < 12) codeSize++;
  write(END);
  if (bitCount > 0) out[length++] = bits;
  return out.subarray(0, length);
}
