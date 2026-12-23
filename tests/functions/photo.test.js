import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BlobsServer } from '@netlify/blobs/server';
import handler from '../../netlify/functions/photo.mjs';

/* Le vrai client Blobs, contre le serveur local fourni par Netlify. */
const realFetch = globalThis.fetch;
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);
let server;
let directory;
let login = 'GianniGM06';

beforeAll(async () => {
  directory = await mkdtemp(join(tmpdir(), 'photos-'));
  server = new BlobsServer({ directory, token: 'local' });
  const { port } = await server.start();
  const edgeURL = `http://localhost:${port}`;
  vi.stubEnv('NETLIFY_BLOBS_CONTEXT', Buffer.from(JSON.stringify({ edgeURL, uncachedEdgeURL: edgeURL, token: 'local', siteID: 'test' })).toString('base64'));
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await server.stop();
  await rm(directory, { recursive: true });
});
beforeEach(() => {
  login = 'GianniGM06';
  vi.stubGlobal('fetch', (url, options) => (String(url).startsWith('https://api.github.com')
    ? Promise.resolve(Response.json({ login })) : realFetch(url, options)));
});

const send = (body, token = 'good') => handler(new Request('https://site/api/photo', {
  method: 'POST', body, headers: token ? { authorization: `Bearer ${token}` } : {},
}));
const read = (url) => handler(new Request(`https://site${url}`));

describe('/api/photo', () => {
  it('une photo envoyée se relit à l\'identique, sans connexion', async () => {
    const { url } = await (await send(JPEG)).json();
    expect(url).toMatch(/^\/api\/photo\?id=[0-9a-f-]{36}$/);
    const image = await read(url);
    expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toBe('image/jpeg');
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(JPEG);
  });

  it.each([
    ['sans token', JPEG, null, 401],
    ['fichier qui n\'est pas un JPEG', new TextEncoder().encode('<script>'), 'good', 415],
    ['fichier trop lourd', new Uint8Array(4 * 1024 * 1024 + 1).fill(0xff), 'good', 413],
  ])('refuse : %s', async (_, body, token, status) => {
    expect((await send(body, token)).status).toBe(status);
  });

  it('refuse un autre compte', async () => {
    login = 'intrus';
    expect((await send(JPEG, 'autre')).status).toBe(403);
  });

  it.each([
    ['/api/photo?id=0f8fad5b-d9cb-469f-a165-70867728950e', 404],
    ['/api/photo?id=../secret', 400],
    ['/api/photo', 400],
  ])('%s -> %i, jamais gardé en cache', async (url, status) => {
    const response = await read(url);
    expect(response.status).toBe(status);
    expect(response.headers.get('cache-control')).toBe('no-store');
  });
});
