/* Ce qu'un lien Google Maps dit d'un resto. Aucun appel réseau ici. */

const parse = (link) => { try { return new URL(link); } catch { return null; } };
const GOOGLE = /^(www\.|maps\.)?google\.(com|fr|co\.uk|be|ch|es|it|de)$/;

/** Le lien contenu dans un texte partagé (« Mazali https://maps… »), null si ce n'est pas du Google Maps. */
export function findMapsLink(text) {
  const [found] = String(text || '').match(/https?:\/\/\S+/) || [];
  const url = found && parse(found);
  if (!url) return null;
  const maps = isShortLink(url.href) || (GOOGLE.test(url.hostname) && (url.hostname.startsWith('maps.') || url.pathname.startsWith('/maps')));
  return maps ? url.href : null;
}

/** Lien du bouton « Partager » : il ne dit rien tant que Google ne l'a pas développé. */
export function isShortLink(link) {
  const { protocol, hostname, pathname = '' } = parse(link) || {};
  return protocol === 'https:' && ((hostname === 'maps.app.goo.gl' && pathname.length > 5) || (hostname === 'goo.gl' && pathname.startsWith('/maps/')));
}

/** Identifiant du lieu chez Google (« 0x…:0x… »), le même dans tous ses liens. */
export const placeKey = (link) => String(link || '').match(/0x[0-9a-f]+(?::|%3A)0x[0-9a-f]+/i)?.[0].toLowerCase().replace('%3a', ':') ?? null;

/**
 * Nom, adresse et position écrits dans un lien développé ; null si le nom n'y est pas.
 * Deux formes : /maps/place/Mazali/@…!3d48.84!4d2.38 depuis un ordinateur,
 * ?q=Mazali, 12 rue Crozatier, 75012 Paris&ftid=… depuis certains téléphones.
 */
export function parseMapsLink(link) {
  const url = new URL(link);
  const segment = url.pathname.match(/\/maps\/place\/([^/@]+)/)?.[1];
  let text;
  try {
    text = segment ? decodeURIComponent(segment.replace(/\+/g, ' ')) : url.searchParams.get('q');
  } catch {
    return null; // lien coupé au milieu d'un caractère
  }
  const parts = (text || '').split(',').map((part) => part.trim());
  const street = parts.findIndex((part, i) => i > 0 && /\d/.test(part)); // « Chez Paul, bar à vin » est un nom
  const name = (street === -1 ? parts : parts.slice(0, street)).join(', ');
  if (!name || /^-?\d+\.\d+$/.test(name) || /°/.test(name)) return null; // un point sur la carte, pas un lieu

  const at = link.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  const key = placeKey(link);
  return {
    name,
    address: street === -1 ? '' : parts.slice(street).filter((part) => part !== 'France').join(', '),
    coordinates: at ? { lat: Number(at[1]), lng: Number(at[2]) } : null,
    // Sans les paramètres de suivi ; la même forme que les autres fiches du carnet
    url: key ? `https://www.google.com/maps/place/${encodeURIComponent(name).replace(/%20/g, '+')}/data=!4m2!3m1!1s${key}` : link,
  };
}
