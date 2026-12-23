/* Photos du carnet, rangées dans Netlify Blobs.
   POST /api/photo (token) — corps : une image JPEG. Rend { url }, à mettre dans la fiche.
   GET  /api/photo?id=<uuid> — l'image. Public, comme le reste du carnet. */

import auth from './lib/auth.js';
import validate from './lib/validate.js';
import { MAX_BYTES, photoStore, savePhoto } from './lib/photos.mjs';

const YEAR = 'public, max-age=31536000, immutable'; // une photo ne change jamais d'adresse

const reply = (status, payload) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });

async function read(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!validate.isStoredPhoto(`/api/photo?id=${id}`)) return reply(400, { message: 'Photo inconnue' });
  const image = await photoStore().get(id, { type: 'arrayBuffer' });
  if (!image) return reply(404, { message: 'Photo introuvable' });
  return new Response(image, {
    headers: { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': YEAR, 'Netlify-CDN-Cache-Control': `${YEAR}, durable` },
  });
}

async function write(request) {
  const access = await auth.authenticateRequest({ headers: { authorization: request.headers.get('authorization') || '' } });
  if (!access.ok) return reply(access.status, { message: access.message });
  if (Number(request.headers.get('content-length')) > MAX_BYTES) return reply(413, { message: 'Photo trop lourde (4 Mo maximum)' });
  const image = await request.arrayBuffer();
  if (image.byteLength > MAX_BYTES) return reply(413, { message: 'Photo trop lourde (4 Mo maximum)' });
  const url = await savePhoto(image);
  return url ? reply(200, { url }) : reply(415, { message: 'Ce fichier n\'est pas une photo JPEG' });
}

export default async (request) => {
  try {
    if (request.method === 'GET') return await read(request);
    if (request.method === 'POST') return await write(request);
    return reply(405, { message: 'Méthode non autorisée' });
  } catch (error) {
    console.error('Erreur photo:', error);
    return reply(500, { message: 'La photo n\'a pas pu être enregistrée. Réessaie dans un instant.' });
  }
};
