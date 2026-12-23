import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import handler from '../../netlify/functions/restaurant-page.mjs';

// Même instance que celle du require() de get-restaurants.js
const db = createRequire(import.meta.url)('../../netlify/functions/lib/db.js');
const INDEX = readFileSync(new URL('../../public/index.html', import.meta.url), 'utf8');
const PHOTO = '/api/photo?id=00000000-0000-4000-8000-000000000001';

const row = {
  id: '7', name: 'Têt "&" fils', type: 'vietnamien', location: '11ème arrondissement', status: 'tested',
  comment: 'Super <script>\nRien à redire $& !', photos: [{ url: PHOTO, comment: '' }], favorites: [], latitude: null, longitude: null,
};
let rows;
let page;
beforeEach(() => {
  rows = [row];
  page = () => new Response(INDEX, { headers: { 'content-security-policy': "default-src 'self'" } });
  db.setPoolForTesting({ query: async (sql) => ({ rows: /FROM restaurants r/.test(sql) ? rows : [] }) });
  vi.stubGlobal('fetch', async () => page());
});
afterEach(() => vi.unstubAllGlobals());

const open = (id = '7') => handler(new Request(`https://site/r/${id}`), { params: { id } });
// Sans les commentaires : une balise qui s'y trouverait ne serait lue par personne
const tag = (html, name) => html.replace(/<!--[\s\S]*?-->/g, '').match(new RegExp(`<meta (?:name|property)="${name}" content="([^"]*)"`))?.[1];

describe('GET /r/<id>', () => {
  it('montre le resto dans l\'aperçu, et reste l\'appli', async () => {
    const response = await open();
    const html = await response.text();
    expect(response.headers.get('content-security-policy')).toBe("default-src 'self'");
    expect(html).toContain('<title>Têt &quot;&amp;&quot; fils · Vietnamien · Paris 11e</title>');
    expect(tag(html, 'og:description')).toBe('Testé par Gianni. « Super &lt;script&gt; Rien à redire $&amp; ! »');
    expect(tag(html, 'og:image')).toBe(`https://site/.netlify/images?url=${encodeURIComponent(PHOTO)}&amp;w=800&amp;fm=jpg`);
    expect(tag(html, 'og:url')).toBe('https://site/r/7');
    expect(tag(html, 'robots')).toBe('noindex');
    expect(html.match(/og:title/g)).toHaveLength(1);
    expect(html.match(/<title>/g)).toHaveLength(1);
    expect(html).toContain('<script type="module" src="/js/app.js">');
  });

  it('une envie ne passe pas pour une recommandation', async () => {
    rows = [{ ...row, status: 'wishlist', comment: null, reason: null, photos: [] }];
    const html = await (await open()).text();
    expect(tag(html, 'og:description')).toBe('Sur la liste d&#39;envies de Gianni, pas encore testé.');
    expect(tag(html, 'og:image')).toBe('https://site/icons/icon-512.png');
  });

  it.each([
    ['fiche inconnue', () => { rows = []; }],
    ['site injoignable', () => { page = () => { throw new Error('panne'); }; }],
    ['base en panne', () => { db.setPoolForTesting({ query: async () => { throw new Error('panne'); } }); }],
    ['page inattendue', () => { page = () => new Response('<html>'); }],
  ])('%s : ouvre l\'appli sur la fiche', async (_, arrange) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    arrange();
    const response = await open();
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe('/#resto-7');
  });

  it('la page d\'accueil n\'a que des chemins absolus : elle est aussi servie sous /r/', () => {
    const paths = [...INDEX.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]);
    expect(paths.filter((path) => !/^(\/|#|https:)/.test(path))).toEqual([]);
  });
});
