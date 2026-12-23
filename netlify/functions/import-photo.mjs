/* POST /api/import-photo (token) — corps : { id, key }.
   Copie une fois pour toutes la photo de couverture Google Maps d'une fiche sans photo.
   200 { photo } | 404 pas de photo chez Google | 409 la fiche a déjà une photo
   422 clé refusée | 429 plafond Google atteint

   La clé vient du formulaire et ne sert qu'à cet appel : elle n'est ni enregistrée ni journalisée. */

import 'pg'; // sans cette ligne, Netlify ne l'embarque pas : il ne voit pas le require() de lib/db.js
import auth from './lib/auth.js';
import db from './lib/db.js';
import validate from './lib/validate.js';
import { MAX_BYTES, savePhoto } from './lib/photos.mjs';

const API = 'https://places.googleapis.com/v1';

const reply = (status, payload) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });

class GoogleError extends Error {
  constructor(status) {
    super(`Google Places a répondu ${status}`);
    this.status = status;
  }
}

/** Client de l'API Places (New) pour une clé donnée. */
const googleClient = (key) => async (path, { fields, body } = {}) => {
  const response = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Goog-Api-Key': key,
      ...(fields && { 'X-Goog-FieldMask': fields }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new GoogleError(response.status);
  return response.json();
};

/**
 * Les liens importés de Google Maps portent le lieu exact sous la forme
 * « 0x…:0x… ». L'identifiant de l'API contient les deux mêmes nombres, en
 * base64 : pas besoin de chercher par nom, donc pas de confusion possible.
 */
export function placeIdFromUrl(url) {
  const match = /0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})/i.exec(url || '');
  if (!match) return null;
  const bytes = Buffer.alloc(20);
  bytes.set([0x0a, 0x12, 0x09], 0);
  bytes.writeBigUInt64LE(BigInt(`0x${match[1]}`), 3);
  bytes[11] = 0x11;
  bytes.writeBigUInt64LE(BigInt(`0x${match[2]}`), 12);
  return bytes.toString('base64url');
}

async function placePhotos(google, { name, address, location, google_maps_url: url }) {
  const exact = placeIdFromUrl(url);
  if (exact) {
    try {
      return (await google(`places/${exact}`, { fields: 'photos' })).photos || [];
    } catch (error) {
      // Lieu fermé ou identifiant changé : on retente par le nom
      if (error.status !== 400 && error.status !== 404) throw error;
    }
  }
  const { places } = await google('places:searchText', {
    fields: 'places.id',
    body: { textQuery: [name, address || location || 'Paris'].join(', '), pageSize: 1 },
  });
  if (!places?.[0]) return [];
  return (await google(`places/${places[0].id}`, { fields: 'photos' })).photos || [];
}

async function copyPhoto(google, row) {
  // Les cadres sont horizontaux : la première photo en largeur, sinon la première
  const photos = await placePhotos(google, row);
  const photo = photos.find((p) => p.widthPx >= p.heightPx) || photos[0];
  if (!photo) return null;
  const { photoUri } = await google(`${photo.name}/media?maxWidthPx=1200&skipHttpRedirect=true`);
  const response = await fetch(photoUri, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error(`Image illisible (${response.status})`);
  const image = await response.arrayBuffer();
  const url = image.byteLength <= MAX_BYTES && await savePhoto(image);
  if (!url) throw new Error('Image trop lourde ou pas en JPEG');
  // L'auteur reste écrit avec la photo, dans sa légende
  const author = photo.authorAttributions?.[0]?.displayName;
  return { url, comment: ['Photo', author, 'Google Maps'].filter(Boolean).join(' · ') };
}

export default async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Méthode non autorisée' });
  const access = await auth.authenticateRequest({ headers: { authorization: request.headers.get('authorization') || '' } });
  if (!access.ok) return reply(access.status, { message: access.message });

  const { id, key } = await request.json().catch(() => ({})) || {};
  if (!validate.isValidId(id)) return reply(400, { message: 'ID invalide' });
  // Une clé avec un espace ou un retour à la ligne ferait échouer l'en-tête
  if (typeof key !== 'string' || !/^[\w-]{20,200}$/.test(key)) return reply(422, { message: 'Cette clé Google n\'a pas la bonne forme.' });

  try {
    const pool = db.getPool();
    const { rows: [row] } = await pool.query('SELECT name, address, location, google_maps_url, photo_url, photos FROM restaurants WHERE id = $1', [Number(id)]);
    if (!row) return reply(404, { message: 'Fiche introuvable' });
    if (row.photo_url || row.photos?.length > 0) return reply(409, { message: 'Cette fiche a déjà une photo' });

    const photo = await copyPhoto(googleClient(key), row);
    if (!photo) return reply(404, { message: 'Pas de photo chez Google' });
    // La fiche a pu recevoir une photo entre-temps : celle de Gianni passe devant
    const { rowCount } = await pool.query(
      "UPDATE restaurants SET photos = $2 WHERE id = $1 AND COALESCE(photos, '[]') = '[]'",
      [Number(id), JSON.stringify([photo])],
    );
    return rowCount === 1 ? reply(200, { photo }) : reply(409, { message: 'Cette fiche a déjà une photo' });
  } catch (error) {
    if (error.status === 429) return reply(429, { message: 'Le plafond de Google est atteint. Reprends demain, ou relève-le.' });
    if (error instanceof GoogleError && [400, 401, 403].includes(error.status)) {
      return reply(422, { message: 'Google refuse cette clé. Vérifie que « Places API (New) » est activée, que la clé y donne droit et que la facturation est en place.' });
    }
    console.error('Erreur import photo:', error.message);
    return reply(502, { message: 'Photo indisponible' });
  }
};
