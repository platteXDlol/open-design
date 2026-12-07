import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { resolveChromiumPath } from '../src/artifacts/deck-artboard-export.js';
import { capturePageScreenshots, PageScreenshotError, runScreenshotToolCli, SCREENSHOT_MAX_TILES } from '../src/page-screenshot.js';

let dir: string;
beforeEach(async () => { dir = await mkdtemp(path.join(os.tmpdir(), 'od-page-shot-')); });
afterEach(async () => { await rm(dir, { recursive: true, force: true }); });

async function page(name: string, heightPx: number): Promise<string> {
  const file = path.join(dir, name);
  await writeFile(file, `<!doctype html><html><body style="margin:0"><div style="height:${heightPx}px;background:linear-gradient(#a0522d,#fff)"></div></body></html>`);
  return file;
}

/** Width/height from a baseline or progressive JPEG's SOF marker. */
function jpegSize(buf: Buffer): { width: number; height: number } {
  let i = 2;
  while (i < buf.length) {
    const marker = buf[i + 1]!;
    const len = buf.readUInt16BE(i + 2);
    if (marker === 0xc0 || marker === 0xc2) return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
    i += 2 + len;
  }
  throw new Error('no SOF marker');
}

it('fails with a clear error when no Chromium is available', async () => {
  const file = await page('a.html', 500);
  await expect(capturePageScreenshots(file, { outDir: dir, env: { OD_CHROMIUM_PATH: '/nonexistent/chrome' } }))
    .rejects.toBeInstanceOf(PageScreenshotError);
});

const chromium = await resolveChromiumPath();
describe.skipIf(!chromium)('real Chromium', () => {
  it('captures desktop and mobile tiles of a long page', async () => {
    const file = await page('landing.html', 2400);
    const out = await capturePageScreenshots(file, { outDir: path.join(dir, 'shots') });
    const desktop = out.files.filter((f) => f.viewport === 'desktop');
    const mobile = out.files.filter((f) => f.viewport === 'mobile');
    expect(desktop.map((f) => [f.top, f.height])).toEqual([[0, 1600], [1600, 800]]);
    expect(mobile.length).toBe(2);
    expect(out.truncated).toBe(false);
    expect(jpegSize(await readFile(desktop[0]!.path))).toEqual({ width: 1280, height: 1600 });
    expect(jpegSize(await readFile(mobile[0]!.path)).width).toBe(375);
    expect(path.dirname(desktop[0]!.path)).toBe(path.join(dir, 'shots'));
  }, 60_000);

  it('caps very long pages and says so', async () => {
    const file = await page('long.html', 20_000);
    const out = await capturePageScreenshots(file, { outDir: dir });
    expect(out.files.filter((f) => f.viewport === 'desktop').length).toBe(SCREENSHOT_MAX_TILES);
    expect(out.truncated).toBe(true);
    for (const f of out.files) expect((await stat(f.path)).size).toBeGreaterThan(0);
  }, 60_000);
});

describe('od tools screenshot CLI', () => {
  const run = async (args: string[], env: NodeJS.ProcessEnv = {}) => {
    let stdout = '';
    let stderr = '';
    const exitCode = await runScreenshotToolCli(args, {
      env,
      stdout: (s) => { stdout += s; },
      stderr: (s) => { stderr += s; },
    });
    return { exitCode, stdout, stderr };
  };

  it('rejects a missing or non-html file argument', async () => {
    expect((await run([])).exitCode).toBe(2);
    expect((await run([path.join(dir, 'missing.html')])).exitCode).toBe(2);
    const txt = path.join(dir, 'notes.txt');
    await writeFile(txt, 'x');
    expect((await run([txt])).stderr).toMatch(/html/);
  });

  it('reports a missing Chromium as a JSON error the run can continue past', async () => {
    const file = await page('a.html', 300);
    const out = await run([file, '--json'], { OD_CHROMIUM_PATH: '/nonexistent/chrome' });
    expect(out.exitCode).toBe(1);
    expect(JSON.parse(out.stdout)).toMatchObject({ ok: false, error: { code: 'NO_CHROMIUM' } });
  });

  it.skipIf(!chromium)('writes tiles to a hidden folder next to the page and lists them', async () => {
    const file = await page('index.html', 900);
    const json = await run([file, '--json']);
    expect(json.exitCode).toBe(0);
    const body = JSON.parse(json.stdout);
    expect(body.ok).toBe(true);
    expect(body.files.map((f: { path: string }) => path.dirname(f.path))).toEqual([
      path.join(dir, '.od-screenshots'),
      path.join(dir, '.od-screenshots'),
    ]);
    const text = await run([file]);
    expect(text.stdout).toMatch(/read tool/);
    expect(text.stdout).toContain(path.join(dir, '.od-screenshots', 'index-desktop-1.jpg'));
  }, 60_000);
});
