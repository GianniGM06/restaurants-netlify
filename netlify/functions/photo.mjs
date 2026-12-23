/* Photos du carnet, rangées dans Netlify Blobs.
   POST /api/photo (token) — corps : une image JPEG. Rend { url }, à mettre dans la fiche.
   GET  /api/photo?id=<uuid> — l'image. Public, comme le reste du carnet.

   L'espace de stockage est commun au site en ligne et aux aperçus : rien ici
   n'efface de photo, un aperçu ne peut donc pas en retirer au site. */

import { randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import auth from './lib/auth.js';
import validate from './lib/validate.js';

const MAX_BYTES = 4 * 1024 * 1024; // l'appli envoie environ 300 Ko
const YEAR = 'public, max-age=31536000, immutable'; // une photo ne change jamais d'adresse

const reply = (status, payload) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
// Lecture stricte : une photo tout juste envoyée doit s'afficher aussitôt
const photos = () => getStore({ name: 'photos', consistency: 'strong' });

async function read(request) {
  const url = new URL(request.url);
  const id = url.searchParams.get('id');
  if (!validate.isStoredPhoto(`/api/photo?id=${id}`)) return reply(400, { message: 'Photo inconnue' });
  const image = await photos().get(id, { type: 'arrayBuffer' });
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
  // Signature JPEG : le type annoncé par le client ne prouve rien
  const [a, b, c] = new Uint8Array(image);
  if (a !== 0xff || b !== 0xd8 || c !== 0xff) return reply(415, { message: 'Ce fichier n\'est pas une photo JPEG' });
  const id = randomUUID();
  await photos().set(id, image);
  return reply(200, { url: `/api/photo?id=${id}` });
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
