/* GET /r/<id> — l'adresse à partager. C'est l'appli elle-même, avec le resto dans les
   balises que lisent WhatsApp, iMessage et les autres : ce qui suit un « # » ne leur
   parvient jamais. L'appli remplace ensuite l'adresse par /#resto-<id>. */

import 'pg'; // sans cette ligne, Netlify ne l'embarque pas : il ne voit pas le require() de lib/db.js
import notebook from './get-restaurants.js';
import { escapeHtml, isStoredPhoto, thumb } from '../../public/js/html.js';
import { formatArea } from '../../public/js/format.js';
import { UNCLASSIFIED, fromApi } from '../../public/js/model.js';

/** Les balises de public/index.html à remplacer. */
const HEAD = /<title>[\s\S]*<meta property="og:type"[^>]*>/;
const PASSED_ON = ['content-security-policy', 'permissions-policy', 'referrer-policy', 'x-content-type-options', 'x-frame-options'];

/** Les messageries montrent deux lignes au plus : testé ou pas, puis les mots de Gianni. */
function summary(r) {
  const words = (r.status === 'tested' ? r.comment : r.reason || r.comment)?.replace(/\s+/g, ' ').trim();
  const status = r.status === 'tested' ? 'Testé par Gianni.' : 'Sur la liste d\'envies de Gianni, pas encore testé.';
  return [status, words && `« ${words} »`].filter(Boolean).join(' ');
}

export function previewTags(r, origin) {
  const title = [r.name, r.cuisine !== UNCLASSIFIED && r.cuisine.charAt(0).toUpperCase() + r.cuisine.slice(1), formatArea(r.area)].filter(Boolean).join(' · ');
  const [photo] = r.photos;
  // WhatsApp demande une adresse complète et moins de 600 Ko
  const image = !photo ? `${origin}/icons/icon-512.png` : isStoredPhoto(photo.url) ? `${origin}${thumb(photo.url)}&fm=jpg` : photo.url;
  const meta = (key, name, value) => `<meta ${key}="${name}" content="${escapeHtml(value)}">`;
  return [
    `<title>${escapeHtml(title)}</title>`,
    meta('name', 'description', summary(r)),
    meta('property', 'og:title', title),
    meta('property', 'og:description', summary(r)),
    meta('property', 'og:url', `${origin}/r/${r.id}`),
    meta('property', 'og:image', image),
    meta('name', 'twitter:card', photo ? 'summary_large_image' : 'summary'),
    meta('property', 'og:type', 'website'),
  ].join('\n  ');
}

export default async (request, context) => {
  const { origin } = new URL(request.url);
  const { id } = context.params;
  // Fiche inconnue ou panne : l'appli s'ouvre quand même, et explique
  const toApp = () => new Response(null, { status: 302, headers: { Location: `/#resto-${encodeURIComponent(id)}`, 'Cache-Control': 'no-store' } });
  try {
    const [page, data] = await Promise.all([
      fetch(origin, { signal: AbortSignal.timeout(5000) }),
      notebook.handler({ httpMethod: 'GET' }),
    ]);
    if (!page.ok || data.statusCode !== 200) return toApp();
    const restaurant = fromApi(JSON.parse(data.body)).find((r) => r.id === id);
    const html = await page.text();
    if (!restaurant || !HEAD.test(html)) return toApp();

    const headers = new Headers({
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'public, max-age=0, must-revalidate',
      'Netlify-CDN-Cache-Control': 'public, max-age=300', // un lien envoyé à un groupe s'ouvre dix fois d'affilée
    });
    for (const name of PASSED_ON) if (page.headers.has(name)) headers.set(name, page.headers.get(name));
    // Fonction de remplacement : un « $& » dans un commentaire serait interprété
    return new Response(html.replace(HEAD, () => previewTags(restaurant, origin)), { headers });
  } catch (error) {
    console.error('Erreur page resto:', error.message);
    return toApp();
  }
};

export const config = { path: '/r/:id', method: 'GET' };
