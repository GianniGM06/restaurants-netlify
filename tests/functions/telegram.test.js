import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import handler from '../../netlify/functions/telegram.mjs';
import { around, cuisinesOf } from '../../netlify/functions/lib/nearby.mjs';

// Même instance que celle du require() de get-restaurants.js
const db = createRequire(import.meta.url)('../../netlify/functions/lib/db.js');

const TOKEN = '123:jeton';
const SECRET = createHash('sha256').update(`webhook:${TOKEN}`).digest('hex');
const BASTILLE = { latitude: 48.8532, longitude: 2.3692 };
const PHOTO = '/api/photo?id=00000000-0000-4000-8000-000000000001';

/** Une fiche à `km` kilomètres au nord de Bastille. */
const row = (id, name, km, more = {}) => ({
  id: String(id), name, type: 'français', location: '11ème arrondissement', address: '1 rue A, 75011 Paris', status: 'tested',
  latitude: String(48.8532 + km / 111.19), longitude: '2.3692', favorites: [], photos: [], ...more,
});

let rows;
let calls; // appels à Telegram : [méthode, contenu]
let failing; // méthodes que Telegram refuse
let place; // réponse de Nominatim
let webhook;
let timeout; // méthode sans réponse à temps
beforeEach(() => {
  process.env.TELEGRAM_BOT_TOKEN = TOKEN;
  process.env.URL = 'https://site';
  rows = [
    row(1, 'Loin <b>', 1.2, { comment: 'Très bon & copieux', favorites: ['lieu', 'nourriture'], top_rank: 1, photos: [{ url: PHOTO, comment: '' }] }),
    row(2, 'Envie', 0.9, { status: 'wishlist', type: 'coréen' }),
    row(3, 'Près', 0.4),
    row(4, 'Quatrième', 2),
    row(5, 'Hors zone', 9, { type: 'grec' }),
  ];
  calls = [];
  failing = [];
  timeout = null;
  place = [{ lat: '48.8532', lon: '2.3692', name: 'Place de la Bastille' }];
  webhook = { url: '', pending_update_count: 0 };
  db.setPoolForTesting({ query: async (sql) => ({ rows: /FROM restaurants r/.test(sql) ? rows : [] }) });
  vi.stubGlobal('fetch', async (url, options) => {
    if (url.startsWith('https://nominatim')) { calls.push(['nominatim', url]); return Response.json(place); }
    const [, method] = url.match(/^https:\/\/api\.telegram\.org\/bot123:jeton\/(\w+)$/);
    calls.push([method, JSON.parse(options.body)]);
    if (method === timeout) throw new DOMException('trop long', 'TimeoutError');
    if (failing.includes(method)) return Response.json({ ok: false, description: 'refusé' }, { status: 400 });
    return Response.json({ ok: true, result: { getMe: { username: 'resto_bot' }, getWebhookInfo: webhook }[method] || true });
  });
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

let nextId = 0;
const post = (update, secret = SECRET) => handler(new Request('https://site/api/telegram', {
  method: 'POST', body: JSON.stringify({ update_id: nextId++, ...update }), headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
}));
const chat = { id: 42, type: 'private' };
const message = (content) => post({ message: { chat, ...content } });
const press = (data) => post({ callback_query: { id: 'q', data, message: { chat } } });
const sent = (method) => calls.filter(([m]) => m === method).map(([, payload]) => payload);
const buttons = (payload) => payload.reply_markup.inline_keyboard.flat();

describe('conversation', () => {
  it('/start demande la position, avec le bouton de Telegram', async () => {
    await message({ text: '/start' });
    expect(sent('sendMessage')[0].reply_markup.keyboard[0][0].request_location).toBe(true);
  });

  it('une position : propose les cuisines présentes autour', async () => {
    expect((await message({ location: BASTILLE })).status).toBe(200);
    expect(buttons(sent('sendMessage')[0])).toEqual([
      { text: 'Peu importe', callback_data: '48.8532,2.3692|0|*' },
      { text: 'Français (3)', callback_data: '48.8532,2.3692|0|français' },
      { text: 'Coréen (1)', callback_data: '48.8532,2.3692|0|coréen' },
    ]);
  });

  it('peu importe : trois restos, testés et envies clairement distingués', async () => {
    await press('48.8532,2.3692|0|*');
    expect(sent('answerCallbackQuery')).toHaveLength(1);
    const texts = calls.filter(([m]) => m.startsWith('send')).map(([, p]) => p.caption || p.text);
    expect(texts[0]).toMatch(/^<b>Près<\/b>\nFrançais · Paris 11e · à 400 m\nTesté par Gianni$/);
    // L'envie est plus proche, mais le testé passe devant : moins de 500 m d'écart
    expect(texts[1]).toBe('<b>Loin &lt;b&gt;</b>\nFrançais · Paris 11e · à 1,2 km\nTesté par Gianni, n° 1 de son top 5\n♥ Nourriture, lieu\n\n« Très bon &amp; copieux »');
    expect(texts[2]).toContain('pas encore testé');
    const last = sent('sendMessage').at(-1);
    expect(buttons(last).map((b) => b.text)).toEqual(['Encore un', 'Une autre cuisine']);
    expect(buttons(last)[0].callback_data).toBe('48.8532,2.3692|1|*');
  });

  it('photo réduite, et liens vers la fiche et Google Maps', async () => {
    await press('48.8532,2.3692|0|français');
    const [photo] = sent('sendPhoto');
    expect(photo.photo).toBe(`https://site/.netlify/images?url=${encodeURIComponent(PHOTO)}&w=800&fm=jpg`);
    expect(buttons(photo)[0].url).toBe('https://site/#resto-1');
    expect(buttons(photo)[1].url).toMatch(/^https:\/\/www\.google\.com\/maps/);
  });

  it('photo refusée par Telegram : le resto part quand même', async () => {
    failing = ['sendPhoto'];
    await press('48.8532,2.3692|0|*');
    expect(sent('sendMessage').some((m) => m.text.startsWith('<b>Loin'))).toBe(true);
  });

  it('photo trop lente : pas de doublon, la suite arrive', async () => {
    timeout = 'sendPhoto';
    await press('48.8532,2.3692|0|*');
    expect(sent('sendMessage').some((m) => m.text.startsWith('<b>Loin'))).toBe(false);
    expect(sent('sendMessage').at(-1).text).toBe('Ça te va ?');
  });

  it('lien Google Maps mal formé : remplacé par une recherche', async () => {
    rows[2].google_maps_url = 'https://maps.app.goo.gl:abc/x';
    await press('48.8532,2.3692|0|*');
    expect(buttons(sent('sendMessage')[0])[1].url).toContain('/maps/search/');
  });

  it('dernière page, puis retour aux cuisines', async () => {
    await press('48.8532,2.3692|1|*');
    expect(buttons(sent('sendMessage').at(-1)).map((b) => b.text)).toEqual(['Une autre cuisine']);
    await press('48.8532,2.3692|0|?');
    expect(sent('sendMessage').at(-1).text).toBe('Tu as envie de quoi ?');
  });

  it('un quartier écrit vaut une position', async () => {
    await message({ text: 'bastille' });
    expect(calls[0][1]).toContain('q=bastille');
    expect(sent('sendMessage')[0].text).toBe('Autour de <b>Place de la Bastille</b>.\n\nTu as envie de quoi ?');
    place = [];
    await message({ text: 'zzz' });
    expect(sent('sendMessage').at(-1).text).toContain('ne trouve pas');
  });

  it('recherche de lieu en panne : propose d\'envoyer la position', async () => {
    place = null;
    await message({ text: 'bastille' });
    expect(sent('sendMessage')[0].text).toContain('Envoie-moi plutôt ta position');
  });

  it('peu de choix autour : dit qu\'il a cherché plus loin', async () => {
    rows = [row(1, 'A', 1), row(2, 'B', 12)];
    await message({ location: BASTILLE });
    expect(sent('sendMessage')[0].text).toContain('cherché plus loin');
  });

  it('trop loin de tout : le dit', async () => {
    await message({ location: { latitude: 45.76, longitude: 4.84 } });
    expect(sent('sendMessage')[0].text).toContain('rien par ici');
  });

  it('une cuisine au nom trop long pour un bouton est laissée de côté', async () => {
    rows[1].type = 'é'.repeat(40);
    await message({ location: BASTILLE });
    expect(buttons(sent('sendMessage')[0]).map((b) => b.text)).toEqual(['Peu importe', 'Français (3)']);
  });
});

describe('robustesse', () => {
  it('refuse ce qui ne vient pas de Telegram', async () => {
    expect((await post({ message: { chat, text: '/start' } }, 'faux')).status).toBe(401);
    expect(calls).toEqual([]);
  });

  it('carnet en panne : prévient, et répond 200 pour ne pas boucler', async () => {
    db.setPoolForTesting({ query: async () => { throw new Error('panne'); } });
    expect((await message({ location: BASTILLE })).status).toBe(200);
    expect(sent('sendMessage')[0].text).toContain('ne répond pas');
  });

  it.each([
    { message: { chat: { id: 1, type: 'group' }, text: '/start' } },
    { edited_message: { chat } },
    { callback_query: { id: 'q', data: 'n\'importe quoi', message: { chat } } },
  ])('ignore groupes, autres événements et boutons inconnus', async (update) => {
    expect((await post(update)).status).toBe(200);
    expect(sent('sendMessage')).toEqual([]);
  });

  it('même message reçu deux fois : une seule réponse', async () => {
    const twice = { update_id: 9999, message: { chat, text: '/start' } };
    await post(twice);
    await post(twice);
    expect(sent('sendMessage')).toHaveLength(1);
  });

  it('sans token : 503, rien ne part', async () => {
    delete process.env.TELEGRAM_BOT_TOKEN;
    expect((await post({ message: { chat, text: '/start' } })).status).toBe(503);
    expect(calls).toEqual([]);
  });
});

describe('liaison du bot', () => {
  const get = () => handler(new Request('https://site/api/telegram'));

  it('enregistre l\'adresse avec le secret, sans le montrer', async () => {
    const text = await (await get()).text();
    expect(JSON.parse(text).bot).toBe('https://t.me/resto_bot');
    expect(sent('setWebhook')[0]).toMatchObject({ url: expect.stringMatching(/^https:\/\/site\/api\/telegram\?v=[0-9a-f]{8}$/), secret_token: SECRET });
    expect(text).not.toContain(SECRET);
    expect(text).not.toContain(TOKEN);
  });

  it('déjà relié : ne change rien ; token renouvelé : se relie de nouveau', async () => {
    await get();
    webhook.url = sent('setWebhook')[0].url;
    calls = [];
    await get();
    expect(sent('setWebhook')).toEqual([]);
    webhook.url = 'https://site/api/telegram?v=ancien00';
    await get();
    expect(sent('setWebhook')).toHaveLength(1);
  });
});

describe('choix autour d\'un point', () => {
  let id = 0;
  const at = (km, more) => ({ id: `n${id++}`, status: 'tested', cuisine: 'grec', coordinates: { lat: 48.85 + km / 111.19, lng: 2.35 }, ...more });

  it('élargit le rayon s\'il y a trop peu de choix, sans dépasser 30 km', () => {
    const here = { lat: 48.85, lng: 2.35 };
    expect(around([at(1), at(2), at(8), at(400), { id: 'x', status: 'tested' }], here)).toHaveLength(3);
    expect(around([at(1), at(2), at(2.5), at(8)], here)).toHaveLength(3);
  });

  it('enseigne remplacée à la même adresse : seule la nouvelle se propose', () => {
    const googleMapsUrl = 'https://www.google.com/maps/place/X/data=!4m2!3m1!1s0x47e6:0xdbfe';
    const list = around([
      at(1, { id: '1', name: 'Lesar', googleMapsUrl, dateAdded: '2025-09-22' }),
      at(1, { id: '2', name: 'Bascule', googleMapsUrl, dateAdded: '2026-12-23' }),
    ], { lat: 48.85, lng: 2.35 });
    expect(list.map((r) => r.name)).toEqual(['Bascule']);
  });

  it('laisse de côté les fiches sans cuisine', () => {
    expect(cuisinesOf([at(1), at(1, { cuisine: 'à classer' })])).toEqual([{ name: 'grec', count: 1 }]);
  });
});
