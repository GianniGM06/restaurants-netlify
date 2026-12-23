/* Netlify Blobs en local : le vrai client, contre le serveur de test de Netlify. */
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { BlobsServer } from '@netlify/blobs/server';

/** @returns {Promise<() => Promise<void>>} fonction d'arrêt */
export async function startBlobs() {
  const directory = await mkdtemp(join(tmpdir(), 'blobs-'));
  const server = new BlobsServer({ directory, token: 'local' });
  const { port } = await server.start();
  const edgeURL = `http://localhost:${port}`;
  const context = { edgeURL, uncachedEdgeURL: edgeURL, token: 'local', siteID: 'test' };
  vi.stubEnv('NETLIFY_BLOBS_CONTEXT', Buffer.from(JSON.stringify(context)).toString('base64'));
  return async () => {
    vi.unstubAllEnvs();
    await server.stop();
    await rm(directory, { recursive: true });
  };
}
