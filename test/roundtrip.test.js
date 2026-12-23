import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GifReader } from 'omggif';
import { describe, expect, test } from 'vitest';
import { prepareZXingModule } from 'zxing-wasm/reader';
import { decodeImage } from '../src/decode.js';
import { encodeGif } from '../src/gif.js';
import { buildFrame, CHUNK_SIZE, MissCounter, parseFrame, prepareFile, Receiver } from '../src/protocol.js';

const wasm = new URL('../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url);
prepareZXingModule({ overrides: { wasmBinary: readFileSync(wasm).buffer } });

const makeFile = (size, name = 'data.bin') => new File([randomBytes(size)], name, { type: 'application/x-test' });
const bytesOf = async (blob) => Buffer.from(await blob.arrayBuffer());

async function framesOf(file) {
  const frames = [];
  for await (const bytes of (await prepareFile(file)).frames()) frames.push(parseFrame(bytes));
  return frames;
}

async function framesInGif(blob) {
  const gif = new GifReader(await bytesOf(blob));
  const frames = [];
  for (let i = 0; i < gif.numFrames(); i++) {
    const data = new Uint8ClampedArray(gif.width * gif.height * 4);
    gif.decodeAndBlitFrameRGBA(i, data);
    frames.push(...(await decodeImage({ data, width: gif.width, height: gif.height, colorSpace: 'srgb' })));
  }
  return { gif, frames };
}

describe('file to GIF and back', () => {
  test.each([0, 1, CHUNK_SIZE, CHUNK_SIZE + 1, 20_000])('%i bytes', async (size) => {
    const file = makeFile(size, 'résumé 履歴書.bin');
    const { gif, frames } = await framesInGif(await encodeGif(file, { fps: 10 }));
    expect(gif.numFrames()).toBe((await prepareFile(file)).total);
    expect(gif.loopCount()).toBe(0);
    expect(gif.frameInfo(0).delay).toBe(10);

    const receiver = new Receiver();
    for (const frame of frames) expect(receiver.add(frame)).toBe(true);
    expect(receiver.complete).toBe(true);
    const result = await receiver.file();
    expect(await bytesOf(result)).toEqual(await bytesOf(file));
    expect(result.name).toBe(file.name);
    expect(result.type).toBe(file.type);
  });
});

describe('frames', () => {
  test('any changed byte is rejected', () => {
    const bytes = buildFrame({ id: 1, index: 0, count: 2, payload: new Uint8Array(CHUNK_SIZE) });
    expect(parseFrame(bytes)).not.toBeNull();
    for (let i = 0; i < bytes.length; i++) {
      const damaged = bytes.slice();
      damaged[i] ^= 1;
      expect(parseFrame(damaged)).toBeNull();
    }
  });

  test('other QR codes are ignored', () => {
    expect(parseFrame(new TextEncoder().encode('https://example.com/a-normal-qr-code'))).toBeNull();
    expect(parseFrame(new Uint8Array())).toBeNull();
  });
});

describe('receiver', () => {
  test('needs hardly more codes than the file has, up to the very end', async () => {
    const file = makeFile(5_000_000);
    const { needed, liveFrames } = await prepareFile(file);
    const receiver = new Receiver();
    let caught = 0;
    for await (const bytes of liveFrames()) {
      if (Math.random() < 0.5) continue;
      receiver.add(parseFrame(bytes));
      caught++;
      if (receiver.complete) break;
    }
    expect(caught).toBeLessThan(1.02 * needed);
    expect(Buffer.compare(await bytesOf(await receiver.file()), await bytesOf(file))).toBe(0);
  });

  // 2,000,000 bytes take more than one block.
  test.each([100, 5000, 100_000, 2_000_000])('rebuilds %i bytes when a quarter of the codes is missed', async (size) => {
    const file = makeFile(size);
    const frames = await framesOf(file);
    const receiver = new Receiver();
    let caught = 0;
    for (let i = 0; !receiver.complete; i++) {
      expect(i).toBeLessThan(10 * frames.length);
      if (Math.random() < 0.25) continue;
      receiver.add(frames[i % frames.length]);
      caught++;
    }
    if (size > 50_000) expect(caught).toBeLessThan(1.15 * receiver.needed + 10);
    expect(await bytesOf(await receiver.file())).toEqual(await bytesOf(file));
  });

  test('rebuilds a file from live codes alone, after joining late', async () => {
    const file = makeFile(100_000);
    const { needed, liveFrames } = await prepareFile(file);
    const receiver = new Receiver();
    let shown = 0;
    const indexes = new Set();
    for await (const bytes of liveFrames()) {
      const frame = parseFrame(bytes);
      indexes.add(frame.index);
      // Miss the whole file, then go far enough to need several batches of recovery codes.
      if (shown++ >= needed + 700) receiver.add(frame);
      if (receiver.complete) break;
    }
    expect(indexes.size).toBe(shown);
    expect(shown).toBeLessThan(2 * needed + 700 + 15);
    expect(await bytesOf(await receiver.file())).toEqual(await bytesOf(file));
  });

  test('accepts frames in any order, with repeats', async () => {
    const file = makeFile(10_000);
    const frames = (await framesOf(file)).reverse();
    const receiver = new Receiver();
    for (const frame of frames) {
      receiver.add(frame);
      const { received } = receiver;
      receiver.add(frame);
      expect(receiver.received).toBe(received);
    }
    expect(receiver.complete).toBe(true);
    expect(await bytesOf(await receiver.file())).toEqual(await bytesOf(file));
  });

  test('does not mix two files', async () => {
    const [a] = await framesOf(makeFile(5000));
    const [b] = await framesOf(makeFile(5000));
    const receiver = new Receiver();
    receiver.add(a);
    expect(receiver.add(b)).toBe(false);
    expect(receiver.received).toBe(1);
  });

  test('refuses a file that does not match its hash', async () => {
    const frames = await framesOf(makeFile(5000));
    frames[2].payload[0] ^= 1;
    const receiver = new Receiver();
    frames.forEach((frame) => receiver.add(frame));
    await expect(receiver.file()).rejects.toThrow('does not match');
  });
});

test('missed codes are counted', () => {
  const misses = new MissCounter();
  // 2 and 5 are missed, 4 and 3 arrive swapped, then the GIF starts over after 149.
  const rest = Array.from({ length: 144 }, (_, i) => i + 6);
  for (const index of [0, 0, 1, 1, 4, 3, 4, ...rest, 0, 1]) misses.add(index);
  expect(misses.shown).toBe(152);
  expect(misses.caught).toBe(150);
});
