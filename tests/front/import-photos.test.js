import { describe, it, expect, vi } from 'vitest';
import { importPhotos } from '../../public/js/import-photos.js';

const list = Array.from({ length: 10 }, (_, i) => ({ id: String(i), name: `Resto ${i}` }));
const fail = (status) => Object.assign(new Error(`panne ${status}`), { status });
const options = (more) => ({ onPhoto: vi.fn(), onProgress: vi.fn(), isStopped: () => false, ...more });

describe('importPhotos', () => {
  it('continue après un resto sans photo ou illisible', async () => {
    const o = options();
    const result = await importPhotos(list, async (id) => {
      if (id === '2') throw fail(404);
      if (id === '3') throw fail(502);
      return { url: id };
    }, o);
    expect(result).toEqual({ added: 8, without: ['Resto 2'], failed: ['Resto 3'], error: null });
    expect(o.onPhoto).toHaveBeenCalledTimes(8);
    expect(o.onProgress).toHaveBeenLastCalledWith(10);
  });

  it.each([422, 429, 401, 0])('s\'arrête sur une panne générale (%i)', async (status) => {
    const importOne = vi.fn(async () => { throw fail(status); });
    const { error } = await importPhotos(list, importOne, options());
    expect(error.status).toBe(status);
    expect(importOne.mock.calls.length).toBeLessThanOrEqual(3);
  });

  it('s\'arrête quand la fenêtre se ferme', async () => {
    let open = true;
    const importOne = vi.fn(async () => { open = false; return {}; });
    await importPhotos(list, importOne, options({ isStopped: () => !open }));
    expect(importOne.mock.calls.length).toBeLessThanOrEqual(3);
  });
});
