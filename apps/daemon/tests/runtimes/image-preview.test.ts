import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { downscaleImageForModel, IMAGE_PREVIEW_MAX_EDGE } from '../../src/runtimes/image-preview.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'od-image-preview-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function jpeg(name: string, width: number, height: number): Promise<string> {
  const file = path.join(dir, name);
  await sharp({ create: { width, height, channels: 3, background: '#a0522d' } }).jpeg().toFile(file);
  return file;
}

test('a large photo gets a bounded copy and the original stays byte-identical', async () => {
  const file = await jpeg('big.jpg', 4000, 2500);
  const before = await readFile(file);
  const out = await downscaleImageForModel(file, path.join(dir, 'cache'));
  expect(out).toBeTruthy();
  expect(out).not.toBe(file);
  const meta = await sharp(out!).metadata();
  expect(Math.max(meta.width!, meta.height!)).toBe(IMAGE_PREVIEW_MAX_EDGE);
  expect(meta.width! / meta.height!).toBeCloseTo(4000 / 2500, 1);
  expect(await readFile(file)).toEqual(before);
  // Same source again reuses the cached copy.
  expect(await downscaleImageForModel(file, path.join(dir, 'cache'))).toBe(out);
});

test('small images, vector files, and unreadable files pass through unchanged', async () => {
  expect(await downscaleImageForModel(await jpeg('small.jpg', 800, 600), dir)).toBeNull();
  const svg = path.join(dir, 'logo.svg');
  await writeFile(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="4000" height="4000"/>');
  expect(await downscaleImageForModel(svg, dir)).toBeNull();
  const broken = path.join(dir, 'broken.jpg');
  await writeFile(broken, 'not an image');
  expect(await downscaleImageForModel(broken, dir)).toBeNull();
  expect(await downscaleImageForModel(path.join(dir, 'missing.png'), dir)).toBeNull();
});
