/* Bot Telegram : une position, une cuisine, trois restos du carnet.
   POST /api/telegram — messages envoyés par Telegram (vérifiés par un en-tête secret).
   GET  /api/telegram — relie le bot au site. À ouvrir une fois après la mise en ligne.

   Rien n'est enregistré : la position voyage dans les boutons de la conversation. */

import 'pg'; // sans cette ligne, Netlify ne l'embarque pas : il ne voit pas le require() de lib/db.js
import { createHash, timingSafeEqual } from 'node:crypto';
import notebook from './get-restaurants.js';
import { NEAR_KM, SHOWN, around, cuisinesOf } from './lib/nearby.mjs';
import { escapeHtml, isStoredPhoto } from '../../public/js/html.js';
import { formatArea, formatDistance } from '../../public/js/format.js';
import { favoritesText } from '../../public/js/favorites.js';
import { UNCLASSIFIED, fromApi, mapsUrl } from '../../public/js/model.js';

const ANY = '*'; // « peu importe »
const ASK = '?'; // revenir au choix de la cuisine
const MAX_COMMENT = 300;

const site = () => process.env.URL || 'http://localhost:8888';
const token = () => process.env.TELEGRAM_BOT_TOKEN;
/** Prouve que l'appel vient de Telegram. Tiré du token : une seule variable à régler. */
const digest = (use) => createHash('sha256').update(`${use}:${token()}`).digest('hex');
const secret = () => digest('webhook');
/** Change avec le token : un token renouvelé se relie donc de nouveau, avec son nouveau secret. */
const webhookUrl = () => `${site()}/api/telegram?v=${digest('version').slice(0, 8)}`;

const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1);

/* ===== Telegram ===== */

async function telegram(method, payload = {}) {
  const response = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(8000), // cinq appels au plus par message : on reste sous les 60 s de Netlify
  });
  const body = await response.json().catch(() => null);
  // Le message ne contient jamais l'adresse appelée : elle porte le token
  if (!body?.ok) throw new Error(`Telegram ${method} : ${body?.description || response.status}`);
  return body.result;
}

const say = (chat, text, reply_markup) => telegram('sendMessage', {
  chat_id: chat, text, parse_mode: 'HTML', reply_markup, link_preview_options: { is_disabled: true },
});

const LOCATION_KEYBOARD = {
  keyboard: [[{ text: '📍 Envoyer ma position', request_location: true }]],
  resize_keyboard: true,
  is_persistent: true,
  input_field_placeholder: 'Ou écris un quartier',
};

/* ===== Données ===== */

async function loadRestaurants() {
  const response = await notebook.handler({ httpMethod: 'GET' });
  if (response.statusCode !== 200) throw new Error('Carnet illisible');
  return fromApi(JSON.parse(response.body));
}

/** Un lieu écrit -> { lat, lng, name }, null si introuvable. Paris et sa proche banlieue :
    ailleurs, « République » mènerait n'importe où. */
async function geocode(text) {
  const query = new URLSearchParams({
    q: text, format: 'json', limit: '1', 'accept-language': 'fr', viewbox: '2.10,49.00,2.60,48.70', bounded: '1',
  });
  const response = await fetch(`https://nominatim.openstreetmap.org/search?${query}`, {
    headers: { 'User-Agent': 'carnet-de-restos/1.0' }, signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Nominatim a répondu ${response.status}`);
  const [hit] = await response.json();
  return hit ? { lat: Number(hit.lat), lng: Number(hit.lon), name: hit.name || hit.display_name.split(',')[0] } : null;
}

/* ===== Boutons =====
   Telegram rend au bot le texte du bouton touché, 64 octets au plus :
   « 48.8532,2.3692|0|coréen » = position, page, cuisine. */

const encode = ({ lat, lng }, page, cuisine) => `${lat.toFixed(4)},${lng.toFixed(4)}|${page}|${cuisine}`;
const fits = (data) => Buffer.byteLength(data) <= 64;

function decode(data) {
  const match = /^(-?\d{1,2}\.\d{4}),(-?\d{1,3}\.\d{4})\|(\d{1,3})\|(.+)$/s.exec(data || '');
  return match && { position: { lat: Number(match[1]), lng: Number(match[2]) }, page: Number(match[3]), cuisine: match[4] };
}

/** Range les boutons deux par deux. */
const inPairs = (buttons) => buttons.flatMap((_, i) => (i % 2 ? [] : [buttons.slice(i, i + 2)]));

/* ===== Conversation ===== */

const welcome = (chat) => say(
  chat,
  'Salut ! Dis-moi où tu es, je te propose trois restos du carnet de Gianni.\n\nTouche le bouton <b>Envoyer ma position</b>, ou écris un quartier ou une adresse à Paris.',
  LOCATION_KEYBOARD,
);

async function askCuisine(chat, position) {
  const list = around(await loadRestaurants(), position);
  if (list.length === 0) {
    return say(chat, 'Le carnet n\'a rien par ici. Il est surtout parisien : écris-moi un quartier de Paris pour voir.', LOCATION_KEYBOARD);
  }
  const choices = cuisinesOf(list)
    .map(({ name, count }) => ({ text: `${capitalize(name)} (${count})`, callback_data: encode(position, 0, name) }))
    .filter((button) => fits(button.callback_data));
  const intro = [
    position.name && `Autour de <b>${escapeHtml(position.name)}</b>.`,
    list.some((r) => r.km > NEAR_KM) && `J'ai très peu d'adresses à moins de ${NEAR_KM} km, alors j'ai cherché plus loin.`,
  ].filter(Boolean).join(' ');
  return say(chat, `${intro && `${intro}\n\n`}Tu as envie de quoi ?`, {
    inline_keyboard: [[{ text: 'Peu importe', callback_data: encode(position, 0, ANY) }], ...inPairs(choices)],
  });
}

/** À vol d'oiseau : inutile d'être plus précis que 50 m. */
const roughly = (km) => (km < 1 ? Math.max(1, Math.round(km * 20)) / 20 : km);

function describe(r) {
  const comment = [...(r.status === 'tested' ? r.comment : r.reason || r.comment)?.trim() || '']; // par caractères entiers : un emoji coupé serait refusé
  const loves = favoritesText(r.favorites);
  return [
    `<b>${escapeHtml(r.name)}</b>`,
    escapeHtml([r.cuisine !== UNCLASSIFIED && capitalize(r.cuisine), formatArea(r.area), `à ${formatDistance(roughly(r.km))}`].filter(Boolean).join(' · ')),
    r.status === 'tested' ? `Testé par Gianni${r.rank ? `, n° ${r.rank} de son top 5` : ''}` : 'Sur la liste d\'envies de Gianni, pas encore testé',
    loves && `♥ ${loves}`,
    comment.length > 0 && `\n« ${escapeHtml(comment.slice(0, MAX_COMMENT).join('').trimEnd())}${comment.length > MAX_COMMENT ? '…' : ''} »`,
  ].filter(Boolean).join('\n');
}

/** Les photos du carnet partent réduites : trois fois moins de données à servir. */
const photoFor = ({ url }) => (isStoredPhoto(url)
  ? `${site()}/.netlify/images?${new URLSearchParams({ url, w: '800', fm: 'jpg' })}`
  : url);

/** Un lien Maps mal formé ferait refuser tout le message : on cherche alors par nom. */
const directions = (r) => (URL.canParse(mapsUrl(r)) ? new URL(mapsUrl(r)).href : mapsUrl({ ...r, googleMapsUrl: null }));

async function sendRestaurant(chat, r) {
  const text = describe(r);
  const reply_markup = {
    inline_keyboard: [[
      { text: 'Voir la fiche', url: `${site()}/#resto-${r.id}` },
      { text: 'Horaires et trajet', url: directions(r) },
    ]],
  };
  const [photo] = r.photos;
  if (photo) {
    try {
      return await telegram('sendPhoto', { chat_id: chat, photo: photoFor(photo), caption: text, parse_mode: 'HTML', reply_markup });
    } catch (error) {
      if (error.name === 'TimeoutError') return null; // sans doute arrivée : la renvoyer ferait un doublon
      console.error('Photo refusée, envoi sans photo:', error.message);
    }
  }
  return say(chat, text, reply_markup);
}

async function sendResults(chat, { position, page, cuisine }) {
  const list = around(await loadRestaurants(), position).filter((r) => cuisine === ANY || r.cuisine === cuisine);
  const shown = list.slice(page * SHOWN, (page + 1) * SHOWN);
  for (const r of shown) await sendRestaurant(chat, r); // l'un après l'autre, pour garder l'ordre

  const left = list.length - (page + 1) * SHOWN;
  const next = { text: left === 1 ? 'Encore un' : `${Math.min(left, SHOWN)} autres`, callback_data: encode(position, page + 1, cuisine) };
  return say(chat, shown.length === 0 ? 'Je n\'ai plus rien par ici.' : left > 0 ? 'Ça te va ?' : 'C\'est tout ce que j\'ai par ici.', {
    inline_keyboard: [[...(left > 0 ? [next] : []), { text: 'Une autre cuisine', callback_data: encode(position, 0, ASK) }]],
  });
}

async function onMessage({ chat, text, location }) {
  if (location) return askCuisine(chat.id, { lat: location.latitude, lng: location.longitude });
  if (!text || text.startsWith('/')) return welcome(chat.id);
  let position;
  try {
    position = await geocode(text.slice(0, 200));
  } catch (error) {
    console.error('Lieu non cherché:', error.message);
    return say(chat.id, 'Je n\'arrive pas à chercher ce lieu pour le moment. Envoie-moi plutôt ta position.', LOCATION_KEYBOARD);
  }
  return position
    ? askCuisine(chat.id, position)
    : say(chat.id, 'Je ne trouve pas cet endroit à Paris. Essaie avec une rue ou un quartier, ou envoie ta position.', LOCATION_KEYBOARD);
}

async function onButton({ id, data, message }) {
  const choice = decode(data);
  // Sans cette réponse, le bouton reste en chargement. Son échec ne gêne rien d'autre.
  const answered = telegram('answerCallbackQuery', { callback_query_id: id }).catch((error) => console.error(error.message));
  if (choice) await (choice.cuisine === ASK ? askCuisine(message.chat.id, choice.position) : sendResults(message.chat.id, choice));
  await answered;
}

/** Derniers messages traités : Telegram renvoie celui dont la réponse a trop tardé. */
const seen = new Set();
function isRepeat(id) {
  if (seen.has(id)) return true;
  seen.add(id);
  if (seen.size > 200) seen.delete(seen.values().next().value);
  return false;
}

async function receive(request) {
  const given = Buffer.from(request.headers.get('x-telegram-bot-api-secret-token') || '');
  const expected = Buffer.from(secret());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return new Response(null, { status: 401 });

  const update = await request.json().catch(() => null);
  const chat = (update?.message || update?.callback_query?.message)?.chat;
  if (chat?.type === 'private' && !isRepeat(update.update_id)) {
    try {
      await (update.message ? onMessage(update.message) : onButton(update.callback_query));
    } catch (error) {
      console.error('Erreur bot:', error.message);
      await say(chat.id, 'Le carnet ne répond pas. Réessaie dans un instant.').catch(() => {});
    }
  }
  // Toujours 200 : sinon Telegram renvoie le même message en boucle
  return new Response(null, { status: 200 });
}

/** Sans effet si le bot est déjà relié : l'adresse est publique, elle ne doit rien pouvoir dérégler. */
async function connect() {
  const url = webhookUrl();
  const [{ username }, webhook] = await Promise.all([telegram('getMe'), telegram('getWebhookInfo')]);
  if (webhook.url !== url) {
    await telegram('setMyDescription', { description: 'Envoie ta position, choisis une cuisine : je te propose trois restos du carnet de Gianni.' });
    await telegram('setMyCommands', { commands: [{ command: 'start', description: 'Trouver un resto autour de moi' }] });
    await telegram('setWebhook', { url, secret_token: secret(), allowed_updates: ['message', 'callback_query'], max_connections: 5 });
  }
  return { bot: `https://t.me/${username}`, lastError: webhook.last_error_message || null };
}

export default async (request) => {
  const reply = (status, payload) => Response.json(payload, { status, headers: { 'Cache-Control': 'no-store' } });
  if (!token()) return reply(503, { message: 'TELEGRAM_BOT_TOKEN n\'est pas réglé' });
  if (request.method === 'POST') return receive(request);
  if (request.method !== 'GET') return reply(405, { message: 'Méthode non autorisée' });
  try {
    return reply(200, await connect());
  } catch (error) {
    console.error('Erreur liaison bot:', error.message);
    return reply(502, { message: 'Telegram ne répond pas ou refuse le token' });
  }
};
