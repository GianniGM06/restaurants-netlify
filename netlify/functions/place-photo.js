/* GET /api/place-photo?id=<fiche> — la photo Google Maps d'une adresse du carnet.
   200 { url, credit } | 404 pas de photo | 429 quota du jour atteint | 503 clé absente

   La clé reste côté serveur. Rien n'est gardé en base ni en cache HTTP : les
   conditions de Google n'autorisent à conserver que l'identifiant du lieu. */

const { getPool } = require('./lib/db.js');
const { isValidId } = require('./lib/validate.js');

const API = 'https://places.googleapis.com/v1';
const placeIds = new Map(); // id de fiche -> identifiant Google, le temps que la fonction reste chaude

class GoogleError extends Error {
  constructor(status) {
    super(`Google Places a répondu ${status}`);
    this.status = status;
  }
}

async function google(path, { fields, body } = {}) {
  const response = await fetch(`${API}/${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      'X-Goog-Api-Key': process.env.GOOGLE_PLACES_API_KEY,
      ...(fields && { 'X-Goog-FieldMask': fields }),
      ...(body && { 'Content-Type': 'application/json' }),
    },
    body: body && JSON.stringify(body),
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new GoogleError(response.status);
  return response.json();
}

/**
 * Les liens importés de Google Maps portent le lieu exact sous la forme
 * « 0x…:0x… ». L'identifiant de l'API contient les deux mêmes nombres, en
 * base64 : pas besoin de chercher par nom, donc pas de confusion possible.
 */
function placeIdFromUrl(url) {
  const match = /0x([0-9a-f]{1,16}):0x([0-9a-f]{1,16})/i.exec(url || '');
  if (!match) return null;
  const bytes = Buffer.alloc(20);
  bytes.set([0x0a, 0x12, 0x09], 0);
  bytes.writeBigUInt64LE(BigInt(`0x${match[1]}`), 3);
  bytes[11] = 0x11;
  bytes.writeBigUInt64LE(BigInt(`0x${match[2]}`), 12);
  return bytes.toString('base64url');
}

async function searchPlaceId({ name, address, location }) {
  const { places } = await google('places:searchText', {
    fields: 'places.id',
    body: { textQuery: [name, address || location || 'Paris'].join(', '), pageSize: 1 },
  });
  return places?.[0]?.id || null;
}

async function findPhoto(row) {
  const exact = placeIds.get(row.id) || placeIdFromUrl(row.google_maps_url);
  let place;
  let placeId = exact;
  if (exact) {
    try {
      place = await google(`places/${exact}`, { fields: 'photos' });
    } catch (error) {
      // Lieu fermé ou identifiant changé : on retente par le nom
      if (error.status !== 400 && error.status !== 404) throw error;
    }
  }
  if (!place) {
    placeId = await searchPlaceId(row);
    if (!placeId) return null;
    place = await google(`places/${placeId}`, { fields: 'photos' });
  }
  placeIds.set(row.id, placeId);

  // Les cadres sont horizontaux : la première photo en largeur, sinon la première
  const photos = place.photos || [];
  const photo = photos.find((p) => p.widthPx >= p.heightPx) || photos[0];
  if (!photo) return null;
  const { photoUri } = await google(`${photo.name}/media?maxWidthPx=1000&skipHttpRedirect=true`);
  const author = photo.authorAttributions?.[0];
  return {
    url: photoUri,
    credit: author?.displayName
      ? { name: author.displayName, url: author.uri?.replace(/^\/\//, 'https://') || null }
      : null,
  };
}

exports.handler = async (event) => {
  const reply = (statusCode, payload) => ({
    statusCode,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(payload),
  });

  if (event.httpMethod !== 'GET') return reply(405, { message: 'Méthode non autorisée' });
  if (!process.env.GOOGLE_PLACES_API_KEY) return reply(503, { message: 'Photos Google non configurées' });
  const id = event.queryStringParameters?.id;
  if (!isValidId(id)) return reply(400, { message: 'ID invalide' });

  try {
    const { rows } = await getPool().query('SELECT id, name, address, location, google_maps_url FROM restaurants WHERE id = $1', [Number(id)]);
    const photo = rows[0] && await findPhoto(rows[0]);
    return photo ? reply(200, photo) : reply(404, { message: 'Pas de photo pour cette adresse' });
  } catch (error) {
    if (error.status === 429) return reply(429, { message: 'Quota de photos du jour atteint' });
    console.error('Erreur photo Google:', error);
    return reply(502, { message: 'Photo indisponible' });
  }
};
exports.placeIdFromUrl = placeIdFromUrl;
