import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { runRestyleCli } from '../src/restyle-cli.js';

const daemon = 'http://127.0.0.1:17456';
const api = `${daemon}/api/projects/project-1/files`;
const base = ['--daemon-url', daemon, '--project', 'project-1'];

describe('od restyle CLI', () => {
  let out: string[];
  let err: string[];
  let names: string[];
  let failRename: boolean;
  let calls: string[];

  beforeEach(() => {
    out = [];
    err = [];
    calls = [];
    failRename = false;
    names = ['index.html', 'restyle/close.html', 'restyle/modern.html', 'restyle/bold.html'];
    vi.spyOn(process.stdout, 'write').mockImplementation((c) => (out.push(String(c)), true));
    vi.spyOn(process.stderr, 'write').mockImplementation((c) => (err.push(String(c)), true));
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith('/api/projects')) return new Response(JSON.stringify({ projects: [{ id: 'project-1', name: 'Demo' }] }));
      if (!init?.method) return new Response(JSON.stringify({ files: names.map((name) => ({ name })) }));
      calls.push(`${init.method} ${url.replace(api, '')}${init.body ? ` ${String(init.body)}` : ''}`);
      if (failRename && url.endsWith('/rename')) return new Response('boom', { status: 500 });
      return new Response(JSON.stringify({ ok: true }));
    }));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('pick keeps the chosen draft and deletes the others through the file endpoints', async () => {
    expect((await runRestyleCli(['pick', 'modern', ...base, '--json'])).exitCode).toBe(0);
    expect(calls).toEqual([
      'POST /rename {"from":"restyle/modern.html","to":"restyle.html"}',
      'DELETE /restyle%2Fclose.html',
      'DELETE /restyle%2Fbold.html',
    ]);
    expect(JSON.parse(out.join(''))).toEqual({ ok: true, variant: 'modern', file: 'restyle.html' });
  });

  it('stops before deleting any draft when keeping the chosen one fails', async () => {
    failRename = true;
    expect((await runRestyleCli(['pick', 'modern', ...base])).exitCode).toBe(1);
    expect(calls).toHaveLength(1);
    expect(err.join('')).toContain('500');
  });

  it('changes nothing for an unknown variant or a missing draft', async () => {
    expect((await runRestyleCli(['pick', 'loud', ...base])).exitCode).toBe(1);
    names = ['index.html'];
    expect((await runRestyleCli(['pick', 'bold', ...base])).exitCode).toBe(1);
    expect(err.join('')).toContain('restyle/bold.html');
    expect(calls).toEqual([]);
  });

  it('is reachable through the real od entry', async () => {
    const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
    const { stdout } = await promisify(execFile)(process.execPath, ['--import', 'tsx', cli, 'restyle', '--help'], {
      cwd: fileURLToPath(new URL('..', import.meta.url)),
    });
    expect(stdout).toContain('od restyle pick <close|modern|bold>');
  }, 30_000);
});
