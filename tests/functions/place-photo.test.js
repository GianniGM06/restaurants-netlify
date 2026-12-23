import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';

const cjsRequire = createRequire(import.meta.url);
let row;
const query = vi.fn(async () => ({ rows: row ? [row] : [] }));
cjsRequire('../../netlify/functions/lib/db.js').setPoolForTesting({ query });
const { handler, placeIdFromUrl } = cjsRequire('../../netlify/functions/place-photo.js');

const EXACT = 'https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x47e66f688213ed67:0x23bc303f1daa7dfd';
const portrait = { name: 'places/P/photos/a', widthPx: 3, heightPx: 4 };
const landscape = {
  name: 'places/P/photos/b', widthPx: 4, heightPx: 3,
  authorAttributions: [{ displayName: 'Camille', uri: '//maps.google.com/maps/contrib/1' }],
};
const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

let google; // [fragment d'URL, réponse], dans l'ordre d'essai
let nextId = 1; // chaque test a sa fiche : l'identifiant Google reste en mémoire
const get = (id = row?.id ?? 1) => handler({ httpMethod: 'GET', queryStringParameters: { id: String(id) } });
const called = () => fetch.mock.calls.map(([url]) => url.replace('https://places.googleapis.com/v1/', ''));

beforeEach(() => {
  vi.stubEnv('GOOGLE_PLACES_API_KEY', 'secret');
  row = { id: nextId++, name: 'Chez Test', address: '1 rue A, Paris', location: 'Paris', google_maps_url: EXACT };
  google = [
    ['/media', json(200, { photoUri: 'https://lh3.googleusercontent.com/x' })],
    ['searchText', json(200, { places: [{ id: 'TROUVE' }] })],
    ['places/', json(200, { photos: [portrait, landscape] })],
  ];
  vi.stubGlobal('fetch', vi.fn(async (url) => google.find(([part]) => url.includes(part))[1]));
});
afterEach(() => vi.unstubAllEnvs());

describe('GET /api/place-photo', () => {
  it('lit l\'identifiant du lieu dans le lien Google Maps', () => {
    // Exemple de la documentation Google : le siège de Google à Sydney
    expect(placeIdFromUrl('data=!1s0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52')).toBe('ChIJN1t_tDeuEmsRUsoyG83frY4');
    expect(placeIdFromUrl('http://maps.google.com/?cid=6556996327236835803')).toBeNull();
    expect(placeIdFromUrl(null)).toBeNull();
  });

  it('rend une photo horizontale et son auteur, sans exposer la clé', async () => {
    const response = await get();
    expect(response.statusCode).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      url: 'https://lh3.googleusercontent.com/x',
      credit: { name: 'Camille', url: 'https://maps.google.com/maps/contrib/1' },
    });
    expect(called()).toEqual([`places/${placeIdFromUrl(EXACT)}`, 'places/P/photos/b/media?maxWidthPx=1000&skipHttpRedirect=true']);
    expect(response.headers['Cache-Control']).toBe('no-store');
    expect(called().join()).not.toContain('secret');
  });

  it('sans lien exact, cherche par nom et adresse', async () => {
    row.google_maps_url = 'http://maps.google.com/?cid=1';
    expect((await get()).statusCode).toBe(200);
    expect(JSON.parse(fetch.mock.calls[0][1].body).textQuery).toBe('Chez Test, 1 rue A, Paris');
    expect(called()[1]).toBe('places/TROUVE');
  });

  it('identifiant périmé : retente par le nom', async () => {
    google.unshift([placeIdFromUrl(EXACT), json(404, {})]);
    expect((await get()).statusCode).toBe(200);
    expect(called()).toContain('places:searchText');
  });

  it.each([
    ['fiche inconnue', () => { row = null; }, 404],
    ['lieu sans photo', () => { google[2][1] = json(200, {}); }, 404],
    ['quota atteint', () => { google[0][1] = json(429, {}); }, 429],
    ['clé refusée', () => { google[2][1] = json(403, {}); }, 502],
    ['clé absente', () => { vi.stubEnv('GOOGLE_PLACES_API_KEY', ''); }, 503],
  ])('%s', async (_, arrange, status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    arrange();
    expect((await get()).statusCode).toBe(status);
  });

  it('ID invalide : aucun appel', async () => {
    expect((await get('1;drop')).statusCode).toBe(400);
    expect(fetch).not.toHaveBeenCalled();
  });
});
