import { describe, it, expect, vi, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { getStore } from '@netlify/blobs';
import { startBlobs } from './blobs.js';
import backup, { KEPT } from '../../netlify/functions/weekly-backup.mjs';

const row = { id: '1', name: 'Chez Test', type: 'français', status: 'tested', plats: '4.0', vins: null, accueil: '4.0', lieu: '4.0', latitude: null, longitude: null };
let rows;
createRequire(import.meta.url)('../../netlify/functions/lib/db.js').setPoolForTesting({
  query: async (sql) => ({ rows: /FROM restaurants r/.test(sql) ? rows : [] }),
});

let stop;
const store = () => getStore({ name: 'sauvegardes', consistency: 'strong' });
const keys = async () => (await store().list()).blobs.map(({ key }) => key).sort();

beforeAll(async () => { stop = await startBlobs(); });
afterAll(() => stop());
beforeEach(() => { rows = [row]; vi.useFakeTimers({ toFake: ['Date'] }); });
afterEach(() => vi.useRealTimers());

describe('sauvegarde hebdomadaire', () => {
  it('garde les douze dernières, dans le format de restauration', async () => {
    for (let week = 0; week < KEPT + 2; week++) {
      vi.setSystemTime(new Date(Date.UTC(2027, 0, 4 + week * 7, 4)));
      await backup();
    }
    const kept = await keys();
    expect(kept).toHaveLength(KEPT);
    expect(kept[0]).toBe('restos-2027-01-18.json');
    const saved = await store().get(kept.at(-1), { type: 'json' });
    expect(saved).toMatchObject({ confirmReplace: true, wishlist: [], tested: [{ name: 'Chez Test', winesNotTested: true }] });
  });

  it('carnet vide : rien n\'est écrit ni effacé', async () => {
    const before = await keys();
    rows = [];
    vi.setSystemTime(new Date(Date.UTC(2028, 0, 3, 4)));
    await expect(backup()).rejects.toThrow('vide');
    expect(await keys()).toEqual(before);
  });
});
