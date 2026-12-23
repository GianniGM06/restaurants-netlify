import { describe, it, expect, vi, beforeEach } from 'vitest';
import handler from '../../netlify/functions/expand-maps-link.mjs';

const SHORT = 'https://maps.app.goo.gl/kKGzGDsbVrE2vjZH9';
const LONG = 'https://www.google.com/maps/place/Mazali/@48.84,2.38,17z/data=!3d48.84!4d2.38';
const to = (location) => new Response(null, { status: 302, headers: { location } });

let google;
let asked;
beforeEach(() => {
  asked = [];
  google = { [SHORT]: () => to(LONG) };
  vi.stubGlobal('fetch', async (url) => {
    if (url.startsWith('https://api.github.com')) return Response.json({ login: 'GianniGM06' });
    asked.push(url);
    return google[url]();
  });
});

const send = (link, token = 'good') => handler(new Request('https://site/api/expand-maps-link', {
  method: 'POST', body: JSON.stringify({ link }), headers: token ? { authorization: `Bearer ${token}` } : {},
}));

describe('POST /api/expand-maps-link', () => {
  it('rend le lien développé, sans ouvrir la page', async () => {
    const response = await send(SHORT);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ link: LONG });
    expect(asked).toEqual([SHORT]);
  });

  it('passe la page de cookies de Google', async () => {
    google[SHORT] = () => to(`https://consent.google.com/ml?continue=${encodeURIComponent(LONG)}&gl=FR`);
    expect(await (await send(SHORT)).json()).toEqual({ link: LONG });
  });

  it('n\'ouvre rien d\'autre qu\'un lien court, et rien sans connexion', async () => {
    expect((await send('https://exemple.fr/')).status).toBe(422);
    expect((await send(undefined)).status).toBe(422);
    expect((await send(SHORT, null)).status).toBe(401);
    expect(asked).toEqual([]);
  });

  it('ne sort pas de Google, ne tourne pas en rond, et le dit', async () => {
    for (const answer of [() => to('http://169.254.169.254/'), () => to(SHORT), () => new Response('', { status: 404 }), () => { throw new Error('panne'); }]) {
      google[SHORT] = answer;
      expect((await send(SHORT)).status).toBe(502);
    }
  });
});
