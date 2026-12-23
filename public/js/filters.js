/* Logique pure des filtres et du tri, sans dépendance au DOM. */

import { ratingOf } from './rating.js';
import { distanceTo } from './geo.js';
import { GAPS } from './model.js';

/**
 * @typedef {{ cuisines: string[], prices: string[], locations: string[], gaps?: string[], query?: string, minRating?: number|null }} Filters
 */

/** Minuscules sans accents : « thai » trouve « Thaï ». */
export function normalize(value) {
  return String(value || '').toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/œ/g, 'oe');
}

/**
 * Filtre selon les critères actifs (un critère vide laisse tout passer).
 * `query` : chaque mot doit se trouver dans le nom, la cuisine, le lieu,
 * l'adresse, le commentaire ou la raison. `minRating` exclut les non-notés.
 */
export function applyFilters(restaurants, filters) {
  const words = normalize(filters.query).split(/\s+/).filter(Boolean);
  const minRating = filters.minRating || null;
  const gaps = GAPS.filter(({ key }) => filters.gaps?.includes(key));

  return restaurants.filter((r) => {
    if (filters.cuisines.length > 0 && !filters.cuisines.includes(r.cuisine ?? r.type)) return false;
    if (filters.prices.length > 0 && !filters.prices.includes(r.priceRange || '€€')) return false;
    if (filters.locations.length > 0 && !filters.locations.includes(r.area ?? r.location)) return false;
    if (gaps.length > 0 && !gaps.some(({ missing }) => missing(r))) return false;
    if (minRating !== null) {
      const rating = ratingOf(r);
      if (rating === null || rating < minRating) return false;
    }
    if (words.length === 0) return true;
    const haystack = normalize([r.name, r.type, r.location, r.area, r.address, r.comment, r.reason].filter(Boolean).join(' '));
    return words.every((word) => haystack.includes(word));
  });
}

/** Ajoute la valeur si elle est absente, la retire sinon (nouveau tableau). */
export function toggleValue(list, value) {
  return list.includes(value) ? list.filter((v) => v !== value) : [...list, value];
}

/** Nombre de critères actifs, recherche exclue (elle est visible dans son champ). */
export function countActiveFilters(filters) {
  return filters.cuisines.length + filters.prices.length + filters.locations.length + (filters.gaps?.length || 0) + (filters.minRating ? 1 : 0);
}

export function hasActiveFilters(filters) {
  return countActiveFilters(filters) > 0 || (filters.query || '').trim() !== '';
}

/** @returns {Filters} */
export function emptyFilters() {
  return { cuisines: [], prices: [], locations: [], gaps: [], query: '', minRating: null };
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
 * Trie (nouveau tableau). 'recent' : date d'ajout décroissante ; 'rating' : note
 * décroissante, non-notés en fin, et à égalité les fiches avec photo ; 'name' : A→Z ; 'distance' : depuis `position`,
 * non-situés en fin, et retombe sur 'recent' sans position.
 */
export function sortRestaurants(restaurants, sortKey = 'recent', position = null) {
  const recent = (a, b) =>
    (Date.parse(b.dateAdded) || 0) - (Date.parse(a.dateAdded) || 0) ||
    (Number(b.id) || 0) - (Number(a.id) || 0); // ids Date.now() = ordre de création

  const comparators = {
    recent,
    rating: (a, b) => (ratingOf(b) ?? -1) - (ratingOf(a) ?? -1)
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
