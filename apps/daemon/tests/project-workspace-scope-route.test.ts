import type http from 'node:http';
import { afterAll, beforeAll, expect, it } from 'vitest';

import { startServer } from '../src/server.js';

// The web viewer renders a project file only once this scope resolves to a
// known `kind`. The route returned an internal object without one, so every
// HTML preview stayed on its loading placeholder.
let server: http.Server;
let baseUrl: string;
let shutdown: (() => Promise<void> | void) | undefined;

beforeAll(async () => {
  const started = (await startServer({ port: 0, returnServer: true })) as {
    url: string;
    server: http.Server;
    shutdown?: () => Promise<void> | void;
  };
  baseUrl = started.url;
  server = started.server;
  shutdown = started.shutdown;
}, 60_000);

afterAll(async () => {
  await Promise.resolve(shutdown?.());
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

it('answers the contract shape of a local project', async () => {
  const id = `scope-${Date.now()}`;
  const created = await fetch(`${baseUrl}/api/projects`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id, name: 'Scope' }),
  });
  expect(created.status).toBe(200);

  const res = await fetch(`${baseUrl}/api/projects/${id}/workspace-scope`);
  expect(res.status).toBe(200);
  expect(await res.json()).toEqual({
    scope: { kind: 'unbound', projectId: id, workspaceId: null, context: null },
  });
});

it('still answers 404 for an unknown project', async () => {
  expect((await fetch(`${baseUrl}/api/projects/nope/workspace-scope`)).status).toBe(404);
});
