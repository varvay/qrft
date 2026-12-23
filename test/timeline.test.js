import { expect, test } from 'vitest';
import { CHUNK_SIZE } from '../src/protocol.js';
import { Timeline } from '../src/timeline.js';

/** A scan that reads 20 codes per second for 10 seconds, then 10 per second with half missed. */
function slowingScan() {
  const timeline = new Timeline();
  const totals = { received: 0, caught: 0, shown: 0, images: 0, checked: 0, readable: 0, codes: 0, copyTime: 0, readTime: 0 };
  for (let seconds = 0; seconds <= 20; seconds++) {
    timeline.add({ seconds, ...totals }, { ISO: 100 + seconds, Mode: 'a, "b"' });
    const slow = seconds >= 10;
    totals.received += slow ? 10 : 20;
    totals.caught += slow ? 10 : 20;
    totals.shown += 20;
    totals.images += 30;
    totals.checked += slow ? 10 : 30;
    totals.readable += slow ? 5 : 30;
    totals.codes += slow ? 5 : 60;
    totals.copyTime += slow ? 10 * 200 : 30 * 50;
    totals.readTime += slow ? 10 * 40 : 30 * 20;
  }
  return timeline;
}

test('shows what changed during a scan', () => {
  const [before, after] = slowingScan().points(2);
  expect(before).toEqual({ seconds: 10, speed: (20 * CHUNK_SIZE) / 1000, missed: 0, camera: 30, checked: 30, readable: 100, codes: 2, copy: 50, read: 20 });
  expect(after).toEqual({ seconds: 20, speed: (10 * CHUNK_SIZE) / 1000, missed: 50, camera: 30, checked: 10, readable: 50, codes: 1, copy: 200, read: 40 });
});

test('leaves out what was not measured', () => {
  const timeline = new Timeline();
  const totals = { received: 5, caught: 5, shown: 5, images: 9, checked: 9, readable: 9, codes: 9, copyTime: 90, readTime: 90 };
  timeline.add({ seconds: 0, ...totals });
  timeline.add({ seconds: 1, ...totals });
  expect(timeline.points()[0]).toMatchObject({ speed: 0, missed: null, readable: null, copy: null });
});

test('the CSV has one line per second, then the facts', () => {
  const lines = slowingScan().csv({ Browser: 'Test' }).trim().split('\n');
  expect(lines).toHaveLength(22);
  expect(lines[0]).toMatch(/^Seconds,Speed \(KB\/s\),/);
  expect(lines[1]).toBe('1,25.04,0,30,30,100,2,50,20,101,"a, ""b"""');
  expect(lines[21]).toBe('# Browser,Test');
});
