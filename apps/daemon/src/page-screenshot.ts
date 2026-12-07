import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromiumEnv, resolveChromiumPath } from './artifacts/deck-artboard-export.js';

/**
 * Headless screenshots of a page the agent just wrote, so it can look at its
 * own output and fix visible layout bugs (visual self-check). Long pages are
 * cut into tiles: one full-page image of a 6000px landing page shrinks to an
 * unreadable strip once a vision model downsamples it.
 */
export const SCREENSHOT_VIEWPORTS = {
  desktop: { width: 1280, height: 800, tile: 1600 },
  mobile: { width: 375, height: 812, tile: 1200 },
} as const;
// shortcut: content below 4 tiles per viewport is not captured; raise or add --from if agents need it.
export const SCREENSHOT_MAX_TILES = 4;

export type ScreenshotViewport = keyof typeof SCREENSHOT_VIEWPORTS;

export interface PageScreenshotTile {
  viewport: ScreenshotViewport;
  path: string;
  /** CSS px offset of the tile in the page. */
  top: number;
  height: number;
}

export interface PageScreenshotResult {
  files: PageScreenshotTile[];
  /** True when the page was longer than SCREENSHOT_MAX_TILES tiles in some viewport. */
  truncated: boolean;
}

export class PageScreenshotError extends Error {}

export async function capturePageScreenshots(
  htmlFile: string,
  opts: { outDir: string; env?: NodeJS.ProcessEnv },
): Promise<PageScreenshotResult> {
  const executablePath = await resolveChromiumPath(opts.env);
  if (!executablePath) {
    throw new PageScreenshotError('no Chromium found for screenshots; install chromium or set OD_CHROMIUM_PATH');
  }
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'], env: chromiumEnv() });
  const base = path.basename(htmlFile, path.extname(htmlFile));
  const files: PageScreenshotTile[] = [];
  let truncated = false;
  try {
    await mkdir(opts.outDir, { recursive: true });
    for (const viewport of Object.keys(SCREENSHOT_VIEWPORTS) as ScreenshotViewport[]) {
      const { width, height, tile } = SCREENSHOT_VIEWPORTS[viewport];
      const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1 });
      try {
        const page = await context.newPage();
        await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load', timeout: 30_000 });
        // Scroll through once so lazy images and scroll-reveal sections render.
        // String form: the daemon tsconfig has no DOM lib.
        await page.evaluate(`(async () => {
          for (let y = 0; y < document.documentElement.scrollHeight; y += innerHeight) {
            scrollTo(0, y); await new Promise((r) => setTimeout(r, 80));
          }
          scrollTo(0, 0); await document.fonts.ready;
        })()`);
        await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});
        const total = Number(await page.evaluate('document.documentElement.scrollHeight'));
        const tiles = Math.ceil(total / tile);
        if (tiles > SCREENSHOT_MAX_TILES) truncated = true;
        for (let i = 0; i < Math.min(tiles, SCREENSHOT_MAX_TILES); i += 1) {
          const top = i * tile;
          const tileHeight = Math.min(tile, total - top);
          const file = path.join(opts.outDir, `${base}-${viewport}-${i + 1}.jpg`);
          const buffer = await page.screenshot({
            type: 'jpeg',
            quality: 80,
            fullPage: true,
            clip: { x: 0, y: top, width, height: tileHeight },
          });
          await writeFile(file, buffer);
          files.push({ viewport, path: file, top, height: tileHeight });
        }
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
  return { files, truncated };
}

interface CliIo {
  env?: NodeJS.ProcessEnv;
  stdout?: (s: string) => void;
  stderr?: (s: string) => void;
}

/** `od tools screenshot <file.html> [--out <dir>] [--json]`; returns the exit code. */
export async function runScreenshotToolCli(args: string[], io: CliIo = {}): Promise<number> {
  const out = io.stdout ?? ((s) => process.stdout.write(s));
  const err = io.stderr ?? ((s) => process.stderr.write(s));
  const json = args.includes('--json');
  const outIdx = args.indexOf('--out');
  const outFlag = outIdx === -1 ? undefined : args[outIdx + 1];
  const file = args.find((a, i) => !a.startsWith('--') && (outIdx === -1 || i !== outIdx + 1));
  if (!file || !/\.html?$/iu.test(file) || !(await stat(file).then((s) => s.isFile(), () => false))) {
    err('usage: od tools screenshot <file.html> [--out <dir>] [--json]  (the file must be an existing .html page)\n');
    return 2;
  }
  const htmlFile = path.resolve(file);
  // Hidden folder: the project file list and ZIP export skip dot-paths.
  const outDir = path.resolve(outFlag ?? path.join(path.dirname(htmlFile), '.od-screenshots'));
  try {
    const result = await capturePageScreenshots(htmlFile, { outDir, env: io.env ?? process.env });
    if (json) {
      out(`${JSON.stringify({ ok: true, ...result })}\n`);
    } else {
      out('Screenshots written. Open each one with the read tool and check layout, overlaps, empty areas and broken images:\n');
      for (const f of result.files) out(`${f.path}\t${f.viewport}, page y ${f.top}-${f.top + f.height}px\n`);
      if (result.truncated) out(`Page is longer than ${SCREENSHOT_MAX_TILES} tiles per viewport; the rest was not captured.\n`);
    }
    return 0;
  } catch (e) {
    const code = e instanceof PageScreenshotError ? 'NO_CHROMIUM' : 'SCREENSHOT_FAILED';
    const message = e instanceof Error ? e.message : String(e);
    if (json) out(`${JSON.stringify({ ok: false, error: { code, message } })}\n`);
    else err(`${message}\nScreenshots are unavailable; continue without the visual check.\n`);
    return 1;
  }
}
