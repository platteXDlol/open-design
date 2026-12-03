// Spawned by the OpenCode plugin (opencode-event-plugin.ts) before a Read of an
// image: prints the path of a downscaled copy, or nothing to keep the original.
// OD_IMAGE_PREVIEW_DIR is under the daemon data root and allowed in OpenCode's
// external_directory permission, so the agent may read the copy.
import { downscaleImageForModel } from './image-preview.js';

const file = process.argv[2];
const cacheDir = process.env.OD_IMAGE_PREVIEW_DIR;
if (file && cacheDir) {
  const out = await downscaleImageForModel(file, cacheDir);
  if (out) process.stdout.write(`${out}\n`);
}
