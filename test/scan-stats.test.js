import { expect, test } from 'vitest';
import { ScanStats } from '../src/scan-stats.js';

test('rates cover the time since the first readable image', () => {
  const stats = new ScanStats();
  // Two seconds of aiming, then two seconds at 30 images per second with every other
  // one checked, and one in three of those unreadable.
  for (let i = 0; i < 60; i++) stats.image(i, i * (1000 / 30));
  stats.result(0, 50, 50, 1900);
  expect(stats.summary()).toBeNull();
  stats.result(2, 50, 50, 2000);
  for (let i = 0; i <= 60; i++) {
    const now = 2000 + i * (1000 / 30);
    stats.image(60 + i, now);
    if (i % 2 === 1) stats.result(i % 3 !== 0 ? 2 : 0, 70, 40, now);
  }
  const summary = stats.summary();
  expect(summary.cameraRate).toBeCloseTo(30);
  expect(summary.checkedRate).toBeCloseTo(15);
  expect(summary.readableShare).toBeCloseTo(2 / 3);
  expect(summary.codesPerImage).toBe(2);
  expect(summary.copyTime).toBe(70);
  expect(summary.readTime).toBe(40);
});
