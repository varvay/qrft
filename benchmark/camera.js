// Synthesizes camera images of a screen that shows QR codes.

import { encodeQr, QR_SIZE } from '../src/qr.js';

const WIDTH = 1920;
const HEIGHT = 1080;
const GAP = 4; // modules around and between the codes, as on the sender page

/** Draws codes in a grid: 1 = dark, one byte per module. */
function drawGrid(codes, columns) {
  const rows = codes.length / columns;
  const width = columns * (QR_SIZE + GAP) + GAP;
  const height = rows * (QR_SIZE + GAP) + GAP;
  const modules = new Uint8Array(width * height);
  codes.forEach((bytes, i) => {
    const left = GAP + (i % columns) * (QR_SIZE + GAP);
    const top = GAP + Math.floor(i / columns) * (QR_SIZE + GAP);
    const code = encodeQr(bytes);
    for (let y = 0; y < QR_SIZE; y++) {
      modules.set(code.subarray(y * QR_SIZE, (y + 1) * QR_SIZE), (top + y) * width + left);
    }
  });
  return { modules, width, height };
}

/** One pass of a box blur of 2 * radius + 1 pixels along lines `step` apart. Fractions blend in. */
function blurLine(source, target, start, step, length, radius) {
  const whole = Math.floor(radius);
  const part = radius - whole;
  const at = (i) => source[start + Math.min(length - 1, Math.max(0, i)) * step];
  let sum = 0;
  for (let i = -whole; i <= whole; i++) sum += at(i);
  for (let i = 0; i < length; i++) {
    target[start + i * step] = (sum + part * (at(i - whole - 1) + at(i + whole + 1))) / (2 * radius + 1);
    sum += at(i + whole + 1) - at(i - whole);
  }
}

/**
 * Returns a 1920 x 1080 RGBA image of the codes, filling 90% of the view: seen at a
 * slight angle, out of focus by `blur` pixels, with weak contrast and noise.
 */
export function photograph(codes, columns, blur, random) {
  const { modules, width, height } = drawGrid(codes, columns);
  const scale = 0.9 * Math.min(WIDTH / width, HEIGHT / height);
  const turn = (random() - 0.5) * 0.06;
  const tiltX = (random() - 0.5) * 0.1;
  const tiltY = (random() - 0.5) * 0.1;

  let light = new Float32Array(WIDTH * HEIGHT);
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const u = (x - WIDTH / 2) / scale;
      const v = (y - HEIGHT / 2) / scale;
      const depth = 1 + (tiltX * u) / width + (tiltY * v) / height;
      const column = Math.floor((u + turn * v) / depth + width / 2);
      const row = Math.floor((v - turn * u) / depth + height / 2);
      const inside = column >= 0 && column < width && row >= 0 && row < height;
      light[y * WIDTH + x] = inside && modules[row * width + column] ? 60 : 200;
    }
  }
  // Two passes of a box blur come close to a lens out of focus.
  for (let pass = 0; pass < 2 && blur > 0; pass++) {
    const next = new Float32Array(light.length);
    for (let y = 0; y < HEIGHT; y++) blurLine(light, next, y * WIDTH, 1, WIDTH, blur);
    for (let x = 0; x < WIDTH; x++) blurLine(next, light, x, WIDTH, HEIGHT, blur);
  }

  const data = new Uint8ClampedArray(WIDTH * HEIGHT * 4);
  for (let i = 0; i < light.length; i++) {
    const value = light[i] + (random() + random() - 1) * 30;
    data[4 * i] = data[4 * i + 1] = data[4 * i + 2] = value;
    data[4 * i + 3] = 255;
  }
  return { data, width: WIDTH, height: HEIGHT, moduleSize: scale };
}
