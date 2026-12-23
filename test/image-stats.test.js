import { expect, test } from 'vitest';
import { describeImage, regionOf } from '../src/image-stats.js';

/** A grey image where `level(x, y)` gives each pixel. */
function image(width, height, level) {
  const data = new Uint8ClampedArray(4 * width * height).fill(255);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) data.fill(level(x, y), 4 * (y * width + x), 4 * (y * width + x) + 3);
  }
  return { data, width, height };
}

test('blur lowers the sharpness in its direction, and dim light does not', () => {
  const stripes = (period, dark, light) => (x) => (Math.floor(x / period) % 2 ? light : dark);
  const ramp = (x) => 50 + 150 * Math.abs(((x / 14) % 2) - 1);
  const sharp = describeImage(image(480, 270, stripes(7, 50, 200)));
  const dim = describeImage(image(480, 270, stripes(7, 25, 100)));
  const blurred = describeImage(image(480, 270, ramp));
  expect(sharp).toMatchObject({ dark: 50, light: 200, overexposed: 0, sharpnessY: 0 });
  expect(dim.sharpnessX).toBeCloseTo(sharp.sharpnessX);
  expect(blurred.sharpnessX).toBeLessThan(0.7 * sharp.sharpnessX);
});

test('finds a dark corner', () => {
  const { darkestRegion, lightestRegion } = describeImage(image(480, 270, (x, y) => (x < 160 && y < 135 ? 40 : 220)));
  expect(darkestRegion).toBeCloseTo(40, 0);
  expect(lightestRegion).toBeCloseTo(220, 0);
});

test('regions follow the long side', () => {
  expect(regionOf({ x: 1900, y: 1000 }, 1920, 1080)).toBe(5);
  expect(regionOf({ x: 1000, y: 1900 }, 1080, 1920)).toBe(5);
  expect(regionOf({ x: 1000, y: 10 }, 1920, 1080)).toBe(1);
});
