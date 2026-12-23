/* POST /api/expand-maps-link (token) — corps : { link }, un lien court Google Maps.
   200 { link } le lien développé | 422 ce n'est pas un lien court | 502 Google ne répond pas

   Le navigateur ne peut pas le faire : Google interdit de lire sa redirection depuis un autre site. */

import auth from './lib/auth.js';
import { findMapsLink, isShortLink } from '../../public/js/maps-link.js';

const reply = (status, payload) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
const FAILED = 'Google n\'a pas voulu ouvrir ce lien. Remplis la fiche à la main.';

/** Suit les liens courts un par un, sans jamais sortir de Google. */
async function expand(link) {
  for (let hop = 0; hop < 3; hop++) {
    const response = await fetch(link, { redirect: 'manual', headers: { 'Accept-Language': 'fr' }, signal: AbortSignal.timeout(4000) });
    const next = new URL(response.headers.get('location') || '', link);
    // Google peut intercaler sa page de cookies : la vraie adresse est dedans
    link = findMapsLink(next.hostname === 'consent.google.com' ? next.searchParams.get('continue') : next.href);
    if (!link || !isShortLink(link)) return link;
  }
  return null;
}

export default async (request) => {
  if (request.method !== 'POST') return reply(405, { message: 'Méthode non autorisée' });
  const access = await auth.authenticateRequest({ headers: { authorization: request.headers.get('authorization') || '' } });
  if (!access.ok) return reply(access.status, { message: access.message });

  const { link } = await request.json().catch(() => ({})) || {};
  if (typeof link !== 'string' || !isShortLink(link)) return reply(422, { message: 'Ce n\'est pas un lien de partage Google Maps.' });
  try {
    const expanded = await expand(link);
    return expanded ? reply(200, { link: expanded }) : reply(502, { message: FAILED });
  } catch (error) {
    console.error('Erreur lien Maps:', error.message);
    return reply(502, { message: FAILED });
  }
};
