import { describe, it, expect, vi, beforeEach, beforeAll, afterAll } from 'vitest';
import { startBlobs } from './blobs.js';
import handler, { placeIdFromUrl } from '../../netlify/functions/import-photo.mjs';
import db from '../../netlify/functions/lib/db.js';
import photo from '../../netlify/functions/photo.mjs';

const realFetch = globalThis.fetch;
const KEY = 'cle-de-test-0123456789';
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 9]);
const EXACT = 'https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x47e66f688213ed67:0x23bc303f1daa7dfd';
const portrait = { name: 'places/P/photos/a', widthPx: 3, heightPx: 4 };
const landscape = { name: 'places/P/photos/b', widthPx: 4, heightPx: 3, authorAttributions: [{ displayName: 'Camille' }] };

let row;
const query = vi.fn(async (sql) => (sql.startsWith('UPDATE') ? { rowCount: 1 } : { rows: row ? [row] : [] }));
db.setPoolForTesting({ query });

let google; // [fragment d'URL, réponse], dans l'ordre d'essai
let calls;
let login;
let stop;
beforeAll(async () => { stop = await startBlobs(); });
afterAll(() => stop());
beforeEach(() => {
  query.mockClear();
  calls = [];
  login = 'GianniGM06';
  row = { name: 'Chez Test', address: '1 rue A, Paris', location: 'Paris', google_maps_url: EXACT, photo_url: null, photos: [] };
  google = [
    ['googleusercontent', () => new Response(JPEG)],
    ['/media', () => Response.json({ photoUri: 'https://lh3.googleusercontent.com/x' })],
    ['searchText', () => Response.json({ places: [{ id: 'TROUVE' }] })],
    ['places/', () => Response.json({ photos: [portrait, landscape] })],
  ];
  vi.stubGlobal('fetch', async (url, options) => {
    if (String(url).startsWith('https://api.github.com')) return Response.json({ login });
    const answer = google.find(([part]) => String(url).includes(part));
    if (!answer) return realFetch(url, options); // stockage local
    calls.push({ url, options });
    return answer[1]();
  });
});

const send = (body = { id: '7', key: KEY }, token = 'good') => handler(new Request('https://site/api/import-photo', {
  method: 'POST', body: JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {},
}));

describe('POST /api/import-photo', () => {
  it('lit l\'identifiant du lieu dans le lien Google Maps', () => {
    // Exemple de la documentation Google : le siège de Google à Sydney
    expect(placeIdFromUrl('data=!1s0x6b12ae37b47f5b37:0x8eaddfcd1b32ca52')).toBe('ChIJN1t_tDeuEmsRUsoyG83frY4');
    expect(placeIdFromUrl('http://maps.google.com/?cid=6556996327236835803')).toBeNull();
    expect(placeIdFromUrl(null)).toBeNull();
  });

  it('copie une photo horizontale, avec son auteur, et la range dans la fiche', async () => {
    const response = await send();
    expect(response.status).toBe(200);
    const saved = (await response.json()).photo;
    expect(saved.comment).toBe('Photo · Camille · Google Maps');
    expect(query.mock.calls.at(-1)[1]).toEqual([7, JSON.stringify([saved])]);
    const image = await photo(new Request(`https://site${saved.url}`));
    expect(new Uint8Array(await image.arrayBuffer())).toEqual(JPEG);
    // La clé ne part que chez l'API de Google, jamais dans une adresse ni vers l'hébergeur d'images
    expect(calls.map((c) => c.url).join()).not.toContain(KEY);
    expect(calls.at(-1).options.headers).toBeUndefined();
  });

  it('sans lien exact, ou lien périmé : cherche par nom et adresse', async () => {
    row.google_maps_url = 'http://maps.google.com/?cid=1';
    expect((await send()).status).toBe(200);
    expect(JSON.parse(calls[0].options.body).textQuery).toBe('Chez Test, 1 rue A, Paris');
    row.google_maps_url = EXACT;
    google.unshift([placeIdFromUrl(EXACT), () => Response.json({}, { status: 404 })]);
    expect((await send()).status).toBe(200);
  });

  it.each([
    ['fiche inconnue', () => { row = null; }, 404],
    ['fiche qui a déjà une photo', () => { row.photos = [{ url: 'https://a.fr/1.jpg' }]; }, 409],
    ['lieu sans photo', () => { google[3][1] = () => Response.json({}); }, 404],
    ['plafond atteint', () => { google[1][1] = () => Response.json({}, { status: 429 }); }, 429],
    ['clé refusée', () => { google[3][1] = () => Response.json({}, { status: 403 }); }, 422],
    ['clé invalide', () => { google[2][1] = google[3][1] = () => Response.json({}, { status: 400 }); }, 422],
    ['image qui n\'est pas un JPEG', () => { google[0][1] = () => new Response('<html>'); }, 502],
  ])('%s : la fiche ne change pas', async (_, arrange, status) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    arrange();
    expect((await send()).status).toBe(status);
    expect(query.mock.calls.some(([sql]) => sql.startsWith('UPDATE'))).toBe(false);
  });

  it('réservé à Gianni, et rien ne part chez Google sans clé ni ID valides', async () => {
    expect((await send(undefined, null)).status).toBe(401);
    login = 'intrus';
    expect((await send(undefined, 'autre')).status).toBe(403);
    login = 'GianniGM06';
    expect((await send({ id: '1;drop', key: KEY })).status).toBe(400);
    expect((await send({ id: '7', key: 'trop court' })).status).toBe(422);
    expect(calls).toEqual([]);
  });
});
