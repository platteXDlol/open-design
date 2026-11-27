// Spawned by the OpenCode plugin (opencode-event-plugin.ts) before a Read of an
// image: prints the path of a downscaled copy, or nothing to keep the original.
import os from 'node:os';
import path from 'node:path';
import { downscaleImageForModel } from './image-preview.js';

const file = process.argv[2];
if (file) {
  const out = await downscaleImageForModel(file, path.join(os.tmpdir(), 'od-image-preview'));
  if (out) process.stdout.write(`${out}\n`);
}
