import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { GifReader } from 'omggif';
import { describe, expect, test } from 'vitest';
import { prepareZXingModule } from 'zxing-wasm/reader';
import { decodeImage } from '../src/decode.js';
import { encodeGif } from '../src/gif.js';
import { buildFrame, CHUNK_SIZE, fileFrames, frameCount, parseFrame, Receiver } from '../src/protocol.js';

const wasm = new URL('../node_modules/zxing-wasm/dist/reader/zxing_reader.wasm', import.meta.url);
prepareZXingModule({ overrides: { wasmBinary: readFileSync(wasm).buffer } });

const makeFile = (size, name = 'data.bin') => new File([randomBytes(size)], name, { type: 'application/x-test' });
const bytesOf = async (blob) => Buffer.from(await blob.arrayBuffer());

async function framesOf(file) {
  const frames = [];
  for await (const bytes of fileFrames(file)) frames.push(parseFrame(bytes));
  return frames;
}

async function framesInGif(blob) {
  const gif = new GifReader(await bytesOf(blob));
  const frames = [];
  for (let i = 0; i < gif.numFrames(); i++) {
    const data = new Uint8ClampedArray(gif.width * gif.height * 4);
    gif.decodeAndBlitFrameRGBA(i, data);
    frames.push(await decodeImage({ data, width: gif.width, height: gif.height, colorSpace: 'srgb' }));
  }
  return { gif, frames };
}

describe('file to GIF and back', () => {
  test.each([0, 1, CHUNK_SIZE, CHUNK_SIZE + 1, 20_000])('%i bytes', async (size) => {
    const file = makeFile(size, 'résumé 履歴書.bin');
    const { gif, frames } = await framesInGif(await encodeGif(file, { fps: 10 }));
    expect(gif.numFrames()).toBe(frameCount(size));
    expect(gif.loopCount()).toBe(0);
    expect(gif.frameInfo(0).delay).toBe(10);

    const receiver = new Receiver();
    for (const frame of frames) expect(receiver.add(frame)).toBe('new');
    const result = await receiver.file();
    expect(await bytesOf(result)).toEqual(await bytesOf(file));
    expect(result.name).toBe(file.name);
    expect(result.type).toBe(file.type);
  });
});

describe('frames', () => {
  test('any changed byte is rejected', () => {
    const bytes = buildFrame({ id: 1, index: 0, count: 2, payload: new Uint8Array([1, 2, 3]) });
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
  test('accepts frames in any order, with repeats', async () => {
    const file = makeFile(10_000);
    const frames = (await framesOf(file)).reverse();
    const receiver = new Receiver();
    for (const frame of frames) {
      expect(receiver.complete).toBe(false);
      expect(receiver.add(frame)).toBe('new');
      expect(receiver.add(frame)).toBe('duplicate');
    }
    expect(receiver.complete).toBe(true);
    expect(await bytesOf(await receiver.file())).toEqual(await bytesOf(file));
  });

  test('does not mix two files', async () => {
    const [a] = await framesOf(makeFile(5000));
    const [b] = await framesOf(makeFile(5000));
    const receiver = new Receiver();
    receiver.add(a);
    expect(receiver.add(b)).toBe('other');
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
