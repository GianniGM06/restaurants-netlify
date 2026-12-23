/* Quels restos proposer autour d'un point. Logique pure, sans réseau. */

import { distanceTo } from '../../../public/js/geo.js';
import { UNCLASSIFIED } from '../../../public/js/model.js';

export const SHOWN = 3; // restos proposés à la fois
export const NEAR_KM = 3; // médiane à Paris : une dizaine d'adresses à 2 km
const FAR_KM = 30; // au-delà, ce n'est plus « autour »
const MAX_CUISINES = 16;

/** Un resto testé passe devant une envie jusqu'à 500 m plus proche. */
const WISH_PENALTY_KM = 0.5;
const cost = (r) => r.km + (r.status === 'tested' ? 0 : WISH_PENALTY_KM);

/**
 * Deux fiches au même lieu Google : l'enseigne a changé. Seule la plus récente se
 * propose, sinon le bot enverrait devant un resto fermé.
 */
function withoutReplaced(restaurants) {
  const place = (r) => /0x[0-9a-f]+:0x[0-9a-f]+/i.exec(r.googleMapsUrl || '')?.[0] || r.id;
  const latest = new Map();
  for (const r of restaurants) {
    const other = latest.get(place(r));
    if (!other || (r.dateAdded || '') > (other.dateAdded || '')) latest.set(place(r), r);
  }
  return [...latest.values()];
}

/**
 * Adresses autour du point, les meilleures d'abord, avec leur distance `km`.
 * Le rayon s'élargit quand il y a trop peu de choix à côté.
 */
export function around(restaurants, position) {
  const placed = withoutReplaced(restaurants)
    .map((r) => ({ ...r, km: distanceTo(position, r) }))
    .filter((r) => r.km !== null && r.km <= FAR_KM)
    .sort((a, b) => cost(a) - cost(b));
  const near = placed.filter((r) => r.km <= NEAR_KM);
  return near.length >= SHOWN ? near : placed;
}

/** Cuisines présentes dans une liste, les plus fréquentes d'abord. */
export function cuisinesOf(list) {
  const counts = new Map();
  for (const { cuisine } of list) {
    if (cuisine !== UNCLASSIFIED) counts.set(cuisine, (counts.get(cuisine) || 0) + 1);
  }
  return [...counts]
    .sort(([a, x], [b, y]) => y - x || a.localeCompare(b, 'fr'))
    .slice(0, MAX_CUISINES)
    .map(([name, count]) => ({ name, count }));
}
