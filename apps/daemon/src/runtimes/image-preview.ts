import { createHash } from 'node:crypto';
import { mkdir, rename, stat } from 'node:fs/promises';
import path from 'node:path';

/** Longest edge a model sees; 1920px costs ~3.4x the vision tokens of 1024px. */
export const IMAGE_PREVIEW_MAX_EDGE = 1024;

const RASTER = /\.(jpe?g|png|webp)$/iu;

/**
 * Returns a cached copy of `file` whose longest edge is IMAGE_PREVIEW_MAX_EDGE,
 * or null when the file is small, not a raster photo, unreadable, or sharp is
 * unavailable. Never modifies `file`.
 */
export async function downscaleImageForModel(file: string, cacheDir: string): Promise<string | null> {
  if (!RASTER.test(file)) return null;
  try {
    const { default: sharp } = await import('sharp');
    const info = await stat(file);
    const meta = await sharp(file).metadata();
    if (!meta.width || !meta.height || Math.max(meta.width, meta.height) <= IMAGE_PREVIEW_MAX_EDGE) return null;
    const key = createHash('sha256').update(`${path.resolve(file)}:${info.size}:${info.mtimeMs}`).digest('hex').slice(0, 24);
    const out = path.join(cacheDir, `${key}.jpg`);
    if (await stat(out).then(() => true, () => false)) return out;
    await mkdir(cacheDir, { recursive: true });
    const temporary = `${out}.${process.pid}.tmp`;
    await sharp(file)
      .rotate()
      .resize({ width: IMAGE_PREVIEW_MAX_EDGE, height: IMAGE_PREVIEW_MAX_EDGE, fit: 'inside' })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 82 })
      .toFile(temporary);
    await rename(temporary, out);
    return out;
  } catch {
    return null;
  }
}
