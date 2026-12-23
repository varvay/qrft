import { expect, test } from 'vitest';
import { CHUNK_SIZE } from '../src/protocol.js';
import { Timeline } from '../src/timeline.js';

/** A scan that reads 20 codes per second for 10 seconds, then 10 per second with half missed. */
function slowingScan() {
  const timeline = new Timeline();
  const totals = { received: 0, caught: 0, shown: 0, images: 0, checked: 0, readable: 0, codes: 0, moduleSizes: 0, copyTime: 0, readTime: 0 };
  for (let seconds = 0; seconds <= 20; seconds++) {
    timeline.add({ seconds, ...totals, iso: 100 + seconds });
    const slow = seconds >= 10;
    totals.received += slow ? 10 : 20;
    totals.caught += slow ? 10 : 20;
    totals.shown += 20;
    totals.images += 30;
    totals.checked += slow ? 10 : 30;
    totals.readable += slow ? 5 : 30;
    totals.codes += slow ? 5 : 60;
    totals.moduleSizes += slow ? 20 : 240;
    totals.copyTime += slow ? 10 * 200 : 30 * 50;
    totals.readTime += slow ? 10 * 40 : 30 * 20;
  }
  return timeline;
}

test('shows what changed during a scan', () => {
  const [before, after] = slowingScan().points(2);
  expect(before).toEqual({ seconds: 10, speed: (20 * CHUNK_SIZE) / 1000, missed: 0, camera: 30, checked: 30, readable: 100, codes: 2, copy: 50, read: 20, moduleSize: 4, iso: 110 });
  expect(after).toEqual({ seconds: 20, speed: (10 * CHUNK_SIZE) / 1000, missed: 50, camera: 30, checked: 10, readable: 50, codes: 1, copy: 200, read: 40, moduleSize: 4, iso: 120 });
});

test('leaves out what was not measured', () => {
  const timeline = new Timeline();
  const totals = { received: 5, caught: 5, shown: 5, images: 9, checked: 9, readable: 9, codes: 9, moduleSizes: 36, copyTime: 90, readTime: 90 };
  timeline.add({ seconds: 0, ...totals });
  timeline.add({ seconds: 1, ...totals });
  expect(timeline.points()[0]).toMatchObject({ speed: 0, missed: null, readable: null, copy: null });
});

test('the CSV has one line per second', () => {
  const lines = slowingScan().csv().trim().split('\n');
  expect(lines).toHaveLength(21);
  expect(lines[0]).toMatch(/^Seconds,Speed \(KB\/s\),/);
  expect(lines[1]).toBe('1.0,25.0,0.0,30.0,30.0,100.0,2.0,50.0,20.0,4.0,,,101.0');
});
