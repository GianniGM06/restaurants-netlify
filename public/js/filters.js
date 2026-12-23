/* Logique pure des filtres et du tri, sans dépendance au DOM. */

import { distanceTo } from './geo.js';
import { GAPS } from './model.js';

/**
 * @typedef {{ cuisines: string[], prices: string[], locations: string[], favorites?: string[], gaps?: string[], query?: string }} Filters
 */

/** Minuscules sans accents : « thai » trouve « Thaï ». */
export function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/œ/g, 'oe');
}

/**
 * Arrondissement voulu par un mot : « 5e », « paris 5 », « italien 5 ». Sans ça, le 5 se
 * trouverait dans tous les « 750… ». Dans « 5 rue Daguerre », c'est un numéro : null.
 */
function districtWanted(word, i, words) {
  const [, number, suffix] = word.match(/^([1-9]|1\d|20)(er|e|eme)?$/) || [];
  const streetNumber = !suffix && words[i - 1] !== 'paris' && ![undefined, 'paris'].includes(words[i + 1]);
  return number && !streetNumber ? number : null;
}
const districtOf = (r) => normalize(r.area ?? r.location).match(/^(?:paris )?(\d{1,2})(?:er|e|eme)\b/)?.[1];

/**
 * Filtre selon les critères actifs (un critère vide laisse tout passer).
 * `query` : chaque mot doit se trouver dans le nom, la cuisine, le lieu,
 * l'adresse, le commentaire ou la raison. `favorites` : tous les coups de cœur
 * demandés, pour trouver par exemple un beau lieu où l'on boit bien.
 */
export function applyFilters(restaurants, filters) {
  const words = normalize(filters.query).split(/\s+/).filter(Boolean);
  const loved = filters.favorites || [];
  const gaps = GAPS.filter(({ key }) => filters.gaps?.includes(key));

  return restaurants.filter((r) => {
    if (filters.cuisines.length > 0 && !filters.cuisines.includes(r.cuisine ?? r.type)) return false;
    if (filters.prices.length > 0 && !filters.prices.includes(r.priceRange || '€€')) return false;
    if (filters.locations.length > 0 && !filters.locations.includes(r.area ?? r.location)) return false;
    if (gaps.length > 0 && !gaps.some(({ missing }) => missing(r))) return false;
    if (!loved.every((key) => r.favorites?.includes(key))) return false;
    if (words.length === 0) return true;
    const haystack = normalize([r.name, r.type, r.location, r.area, r.address, r.comment, r.reason].filter(Boolean).join(' '));
    return words.every((word, i) => {
      const district = districtWanted(word, i, words);
      return district ? districtOf(r) === district || normalize(r.name).split(/\s+/).includes(word) : haystack.includes(word);
    });
  });
}

/** Ajoute la valeur si elle est absente, la retire sinon (nouveau tableau). */
export function toggleValue(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Nombre de critères actifs, recherche exclue (elle est visible dans son champ). */
export function countActiveFilters(filters) {
  return filters.cuisines.length + filters.prices.length + filters.locations.length + (filters.favorites?.length || 0) + (filters.gaps?.length || 0);
}

export function hasActiveFilters(filters) {
  return countActiveFilters(filters) > 0 || (filters.query || '').trim() !== '';
}

/** @returns {Filters} */
export function emptyFilters() {
  return { cuisines: [], prices: [], locations: [], favorites: [], gaps: [], query: '' };
}

/** Valeurs d'un champ avec leur nombre de fiches, les plus fréquentes d'abord. */
export function facet(restaurants, field) {
  const counts = new Map();
  for (const r of restaurants) {
    if (r[field]) counts.set(r[field], (counts.get(r[field]) || 0) + 1);
  }
  return [...counts]
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value, 'fr', { numeric: true }));
}

/**
 * Trie (nouveau tableau). 'recent' : date d'ajout décroissante ; 'loved' : le top 5 dans
 * l'ordre, puis les plus de coups de cœur, et à égalité les fiches commentées puis avec photo ; 'name' : A→Z ;
 * 'distance' : depuis `position`, non-situés en fin, et retombe sur 'recent' sans position.
 */
export function sortRestaurants(restaurants, sortKey = 'recent', position = null) {
  const recent = (a, b) =>
    (Date.parse(b.dateAdded) || 0) - (Date.parse(a.dateAdded) || 0) ||
    (Number(b.id) || 0) - (Number(a.id) || 0); // ids Date.now() = ordre de création

  const comparators = {
    recent,
    loved: (a, b) => (a.rank ?? Number.MAX_VALUE) - (b.rank ?? Number.MAX_VALUE)
      || (b.favorites?.length || 0) - (a.favorites?.length || 0)
      || Boolean(b.comment) - Boolean(a.comment)
      || (b.photos?.length > 0) - (a.photos?.length > 0) || recent(a, b),
    name: (a, b) => (a.name || '').localeCompare(b.name || '', 'fr', { sensitivity: 'base' }),
    distance: (a, b) => {
      const da = distanceTo(position, a) ?? Infinity;
      const db = distanceTo(position, b) ?? Infinity;
      return da === db ? recent(a, b) : da - db;
    },
  };
  return [...restaurants].sort(comparators[sortKey] || recent);
}
