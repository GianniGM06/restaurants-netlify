/* Mise en forme française des notes, distances et dates. */

/** 4.43 -> « 4,4 » */
export const formatNote = (value) => value.toFixed(1).replace('.', ',');

/** 0.35 -> « 350 m », 2.44 -> « 2,4 km » */
export function formatDistance(km) {
  return km >= 1 ? `${km.toFixed(1).replace('.', ',')} km` : `${Math.round(km * 1000)} m`;
}

/** '2025-07-14' -> « juillet 2025 » ; null si la date manque ou est illisible. */
export function formatMonth(date) {
  const day = typeof date === 'string' ? date.slice(0, 10) : '';
  const parsed = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(parsed);
}

/** « 11ème arrondissement » -> « Paris 11e » ; les autres lieux restent tels quels. */
export const formatArea = (area) => (area || '').replace(/^(\d{1,2})(er|e|ème) arrondissement$/, (_, n) => `Paris ${n}${n === '1' ? 'er' : 'e'}`);

export const plural = (count, one, many = `${one}s`) => `${count} ${count > 1 ? many : one}`;

/** Date du jour à l'heure locale, au format AAAA-MM-JJ. */
export function today(now = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}
