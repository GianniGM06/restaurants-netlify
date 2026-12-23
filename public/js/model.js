/* Passage entre le format de l'API et celui de l'appli. */

import { isPhotoUrl, isSafeHttpUrl } from './html.js';
import { TOP_SIZE } from './favorites.js';

/** Cuisines posées par défaut lors des imports : elles n'apprennent rien au lecteur. */
export const UNCLASSIFIED = 'à classer';
const PLACEHOLDER_TYPES = [UNCLASSIFIED, 'restaurant'];

/** Arrondissement lu dans l'adresse (« 75011 Paris » ou « Paris 11e Arrondissement »), null sinon. */
export function parisDistrict(address) {
  const text = String(address || '');
  const n = Number((text.match(/\b75[01](\d{2})\b/) || text.match(/Paris (\d{1,2})er? Arrondissement/i))?.[1]);
  return n >= 1 && n <= 20 ? `${n}${n === 1 ? 'er' : 'ème'} arrondissement` : null;
}

/**
 * Adresse lisible. Les imports OpenStreetMap répètent le nom, le quartier et la
 * région : on garde la rue et la ville.
 */
export function shortAddress(r) {
  const parts = r.address.split(',').map((part) => part.trim()).filter(Boolean);
  const quarter = parts.findIndex((part, i) => i > 0 && /arrondissement$/i.test(part));
  if (quarter === -1) return r.address.replace(/, France$/, '');
  const street = parts.slice(1, quarter).filter((part) => !/^quartier /i.test(part));
  if (street.length === 0) return r.address;
  // Le quartier est parfois écrit sans son préfixe (« Bonne-Nouvelle ») : il suit toujours la rue
  const end = street.findIndex((part) => !/^\d+\s?(bis|ter)?$/i.test(part)) + 1;
  return `${street.slice(0, end || 1).join(' ')}, ${parts[quarter].replace(/^(Paris \d+)(er|e) Arrondissement$/i, '$1$2')}`;
}

/** Ajoute ce que l'affichage et les filtres utilisent : `cuisine` et `area`. Rien n'est écrit en base. */
export function enrich(r) {
  const vague = !r.location || r.location.trim().toLowerCase() === 'paris';
  return {
    ...r,
    cuisine: !r.type || PLACEHOLDER_TYPES.includes(r.type) ? UNCLASSIFIED : r.type,
    area: (vague && parisDistrict(r.address)) || r.location || null,
  };
}

/**
 * Prépare la liste entière. Tant que toutes les fiches ont le même prix, c'est la
 * valeur par défaut : `price` reste vide et ne s'affiche pas.
 * `rank` est la place affichée dans le top : sans trou, même si un des cinq a quitté le carnet.
 */
export function prepare(restaurants) {
  const varied = new Set(restaurants.map((r) => r.priceRange || '€€')).size > 1;
  const top = restaurants.filter((r) => r.topRank).sort((a, b) => a.topRank - b.topRank).slice(0, TOP_SIZE).map((r) => r.id);
  return restaurants.map((r) => ({ ...enrich(r), price: varied ? r.priceRange : null, rank: top.indexOf(r.id) + 1 || null }));
}

/** Ce qui manque à une fiche, pour la passer en revue (propriétaire). */
export const GAPS = [
  { key: 'cuisine', label: 'Sans cuisine', missing: (r) => r.cuisine === UNCLASSIFIED },
  { key: 'address', label: 'Sans adresse', missing: (r) => !r.address },
  { key: 'photo', label: 'Sans photo', missing: (r) => r.photos.length === 0 },
];

/** Aplatit la réponse de l'API : chaque fiche porte son statut et une seule galerie. */
export function fromApi(json) {
  const adopt = (status) => (r) => {
    const photos = (r.photos || []).filter((p) => isPhotoUrl(p?.url));
    // Ancien champ « photo » isolé : il devient la première image de la galerie
    if (isSafeHttpUrl(r.photo) && !photos.some((p) => p.url === r.photo)) {
      photos.unshift({ url: r.photo, comment: '' });
    } else if (r.photo) {
      photos.sort((a, b) => (b.url === r.photo) - (a.url === r.photo));
    }
    return { ...r, id: String(r.id), status, photo: null, photos, favorites: r.favorites || [], topRank: r.topRank || null };
  };
  return prepare([
    ...(json.tested || []).map(adopt('tested')),
    ...(json.wishlist || []).map(adopt('wishlist')),
  ]);
}

/**
 * Fiche à enregistrer à partir des valeurs du formulaire.
 * `existing` est la fiche modifiée (null pour un ajout) : ce que le formulaire
 * ne montre pas (date d'ajout, position, place dans le top) en est repris.
 */
export function buildRestaurant(values, existing, { id, today }) {
  const tested = values.status === 'tested';
  const restaurant = {
    id: existing?.id ?? id,
    status: values.status,
    name: values.name.trim(),
    type: values.type.trim().toLowerCase(),
    location: values.location.trim(),
    address: values.address.trim(),
    priceRange: values.priceRange,
    googleMapsUrl: values.googleMapsUrl.trim(),
    comment: values.comment.trim(),
    photo: null,
    photos: values.photos
      .map((p) => ({ url: p.url.trim(), comment: p.comment.trim() }))
      .filter((p) => p.url),
    coordinates: existing?.coordinates ?? null,
    dateAdded: existing?.dateAdded ?? today,
  };
  if (tested) {
    restaurant.dateVisited = values.dateVisited || null;
    restaurant.favorites = values.favorites;
    restaurant.topRank = existing?.topRank ?? null;
  } else {
    restaurant.favorites = [];
    restaurant.topRank = null;
    restaurant.reason = values.reason.trim();
  }
  return restaurant;
}

/** Faut-il (re)chercher la position ? Seulement si l'adresse est nouvelle ou jamais située. */
export function needsGeocoding(restaurant, existing) {
  if (!restaurant.address) return false;
  return restaurant.address !== (existing?.address || '').trim() || !restaurant.coordinates;
}

/** Lien Google Maps de la fiche, ou une recherche par nom et adresse à défaut. */
export function mapsUrl(r) {
  if (isSafeHttpUrl(r.googleMapsUrl)) return r.googleMapsUrl;
  const query = [r.name, r.address || r.location].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
