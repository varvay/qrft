/**
 * Describes one camera image: how light, how much contrast and how sharp it is. Only looks
 * at some of the pixels, so that it takes about a millisecond.
 */
export function describeImage({ data, width, height }) {
  const STEP = 8; // rows and columns between samples
  const histogram = new Uint32Array(256);
  const regions = Array.from({ length: 6 }, () => ({ sum: 0, count: 0 })); // 3 x 2 along the long side
  let sum = 0;
  let count = 0;
  let edgesX = 0;
  let edgesY = 0;
  for (let y = STEP; y < height - STEP; y += STEP) {
    for (let x = STEP; x < width - STEP; x += STEP) {
      const at = 4 * (y * width + x) + 1; // green comes closest to brightness
      const light = data[at];
      histogram[light]++;
      sum += light;
      count++;
      edgesX += Math.abs(data[at + 4] - light);
      edgesY += Math.abs(data[at + 4 * width] - light);
      const region = regions[regionOf({ x, y }, width, height)];
      region.sum += light;
      region.count++;
    }
  }
  const percentile = (share) => {
    let left = share * count;
    return histogram.findIndex((n) => (left -= n) < 0);
  };
  const dark = percentile(0.05);
  const light = percentile(0.95);
  const contrast = Math.max(1, light - dark);
  const levels = regions.map((region) => region.sum / region.count);
  return {
    brightness: sum / count,
    dark,
    light,
    overexposed: (100 * histogram.subarray(250).reduce((a, b) => a + b, 0)) / count,
    // The average step between neighbouring pixels, as a share of the contrast. A blur in one
    // direction only, for example from movement, lowers one of the two.
    sharpnessX: (100 * edgesX) / count / contrast,
    sharpnessY: (100 * edgesY) / count / contrast,
    darkestRegion: Math.min(...levels),
    lightestRegion: Math.max(...levels),
  };
}

/** Numbers the image's 3 x 2 regions along its long side, like 6 codes on screen. With 8, the middle ones share two. */
export function regionOf({ x, y }, width, height) {
  const [long, short] = width >= height ? [x / width, y / height] : [y / height, x / width];
  return Math.min(2, Math.floor(3 * long)) + 3 * Math.min(1, Math.floor(2 * short));
}
