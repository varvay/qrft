import { expect, test } from 'vitest';
import { ImagePicker } from '../src/image-picker.js';

/** Shows images from `from` to `to` and returns the counts of those the picker wants. */
function show(picker, from, to, codesIn) {
  const wanted = [];
  for (let count = from; count < to; count++) {
    if (!picker.wants(count)) continue;
    wanted.push(count);
    picker.result(count, codesIn(count));
  }
  return wanted;
}

test('wants every image while all are about equally readable', () => {
  const picker = new ImagePicker();
  expect(show(picker, 0, 300, (count) => 4 + (count % 2))).toHaveLength(300);
  expect(picker.skipped).toBe(0);
});

test('wants every image while none is readable', () => {
  expect(show(new ImagePicker(), 0, 300, () => 0)).toHaveLength(300);
});

test.each([2, 3, 6])('leaves out the blended image when screens last %i images', (length) => {
  const picker = new ImagePicker();
  const codesIn = (count) => (count % length === 0 ? 0 : 5);
  show(picker, 0, 60, codesIn);
  const wanted = show(picker, 60, 660, codesIn);
  const blended = wanted.filter((count) => count % length === 0);
  expect(wanted.length - blended.length).toBe(600 - 600 / length);
  expect(blended.length).toBeLessThanOrEqual(600 / length / 7);
});

test('follows when the blended images shift', () => {
  const picker = new ImagePicker();
  show(picker, 0, 300, (count) => (count % 2 === 0 ? 0 : 5));
  const shifted = (count) => (count % 2 === 1 ? 0 : 5);
  show(picker, 300, 600, shifted);
  const wanted = show(picker, 600, 900, shifted);
  expect(wanted.filter((count) => count % 2 === 0)).toHaveLength(150);
});
