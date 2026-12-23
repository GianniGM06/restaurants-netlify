/* Essai temporaire, sur aperçu seulement : que donne un lien court Google Maps vu du serveur ? */
const LINKS = ['ustELVthjR4tCBqg9', 'fV2qF5KLfBSczKDB8', 'exJ3dhRHkSZSRocQ7', '1uReE2iUVs8GoPZZ6', 'kKGzGDsbVrE2vjZH9', '8Be1zKkq9EDwrimUA', 'jfK9N7ZZBKnSBbo96', 'UqKUnhT3reL4CRfb6', '52E6wCStoFhiQUsS6', 'BLb38LqWcP7VyFbb8'];

async function follow(id) {
  let url = `https://maps.app.goo.gl/${id}`;
  const hops = [];
  try {
    for (let i = 0; i < 6; i++) {
      const res = await fetch(url, { redirect: 'manual', headers: { 'accept-language': 'fr' }, signal: AbortSignal.timeout(8000) });
      const next = res.headers.get('location');
      hops.push({ status: res.status, next: next?.slice(0, 500) });
      if (!next) {
        const page = await res.text();
        const metas = [...page.matchAll(/<meta[^>]*(?:og:|itemprop|description)[^>]*>/g)].map((m) => m[0].slice(0, 400));
        return { id, hops, size: page.length, title: page.match(/<title>[^<]*/)?.[0], metas };
      }
      url = new URL(next, url).href;
      if (!/(^|\.)(google\.[a-z.]+|goo\.gl)$/.test(new URL(url).hostname)) break;
    }
  } catch (error) { hops.push({ error: String(error) }); }
  return { id, hops };
}

export default async () => {
  if (process.env.CONTEXT === 'production') return new Response(null, { status: 404 });
  return Response.json({ region: process.env.AWS_REGION, results: await Promise.all(LINKS.map(follow)) });
};

export const config = { path: '/api/essai-liens' };
