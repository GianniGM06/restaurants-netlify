/* Validation et normalisation d'un restaurant, communes à l'écriture unitaire
   et à la restauration en bloc. Les messages sont affichés tels quels dans l'appli. */

const PRICES = ['€', '€€', '€€€', '€€€€'];
const MAX_PHOTOS = 10;
const TOP_SIZE = 5;
/** Les coups de cœur possibles, dans l'ordre d'affichage (voir public/js/favorites.js). */
const ASPECTS = ['nourriture', 'boissons', 'accueil', 'lieu', 'prix'];

/** Seules les URLs http(s) sont acceptées (bloque javascript:, data:, etc.). */
function isSafeHttpUrl(value) {
  return value == null || value === '' || (typeof value === 'string' && /^https?:\/\//i.test(value.trim()));
}

/** Photo envoyée depuis l'appli (voir photo.mjs). */
const isStoredPhoto = (value) => /^\/api\/photo\?id=[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(value);

function isValidId(value) {
  if (value == null || value === '' || typeof value === 'boolean') return false;
  const n = Number(value);
  return Number.isSafeInteger(n) && n > 0;
}

/** 'AAAA-MM-JJ' (l'heure d'un horodatage ISO est ignorée), null si vide, undefined si invalide. */
function normalizeDate(value) {
  if (value == null || value === '') return null;
  const day = typeof value === 'string' ? value.slice(0, 10) : '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return undefined;
  const parsed = new Date(`${day}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(day) ? day : undefined;
}

const text = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null);

/** Coups de cœur sans doublon et dans l'ordre, null si la liste est invalide. */
function normalizeFavorites(value) {
  if (!Array.isArray(value) || value.some((key) => !ASPECTS.includes(key))) return null;
  return ASPECTS.filter((key) => value.includes(key));
}

/**
 * @param {object} r restaurant reçu du client
 * @param {'tested'|'wishlist'} status
 * @param {{ restoring?: boolean }} [options] restoring : restauration d'un export.
 *   Le top 5 est repris, et un testé sans coups de cœur est accepté (export d'avant leur arrivée)
 * @returns {{ error: string } | { restaurant: object }}
 */
function validateRestaurant(r, status, { restoring = false } = {}) {
  if (status !== 'tested' && status !== 'wishlist') {
    return { error: '"status" doit être "tested" ou "wishlist"' };
  }
  if (!r || typeof r !== 'object') return { error: '"restaurant" manquant' };
  if (!isValidId(r.id)) return { error: `ID manquant ou invalide pour "${r.name || '?'}"` };

  const name = text(r.name);
  if (!name) return { error: `Nom manquant pour le restaurant id=${r.id}` };
  const type = text(r.type);
  if (!type) return { error: `Type de cuisine manquant pour "${name}"` };

  const location = text(r.location);
  if (name.length > 255) return { error: 'Nom trop long (255 caractères maximum)' };
  if (type.length > 100) return { error: `Type de cuisine trop long pour "${name}" (100 caractères maximum)` };
  if (location && location.length > 255) return { error: `Lieu trop long pour "${name}" (255 caractères maximum)` };

  const priceRange = r.priceRange || '€€';
  if (!PRICES.includes(priceRange)) return { error: `Gamme de prix invalide pour "${name}"` };

  if (!isSafeHttpUrl(r.googleMapsUrl)) return { error: `Lien Google Maps invalide pour "${name}" (http/https uniquement)` };
  if (!isSafeHttpUrl(r.photo)) return { error: `URL de photo invalide pour "${name}" (http/https uniquement)` };
  if (r.photos != null && !Array.isArray(r.photos)) return { error: `Galerie de photos invalide pour "${name}"` };
  const photos = (r.photos || []).filter((p) => p?.url);
  if (photos.length > MAX_PHOTOS) return { error: `${MAX_PHOTOS} photos maximum pour "${name}"` };
  if (photos.some((p) => !isSafeHttpUrl(p.url) && !isStoredPhoto(p.url))) {
    return { error: `URL de photo de galerie invalide pour "${name}" (http/https uniquement)` };
  }

  let coordinates = null;
  if (r.coordinates) {
    const { lat, lng } = r.coordinates;
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return { error: `Coordonnées invalides pour "${name}"` };
    }
    coordinates = { lat, lng };
  }

  const dateAdded = normalizeDate(r.dateAdded);
  const dateVisited = normalizeDate(r.dateVisited);
  if (dateAdded === undefined || dateVisited === undefined) return { error: `Date invalide pour "${name}"` };

  // null = liste absente : l'écriture unitaire garde alors les coups de cœur enregistrés
  let favorites = status === 'wishlist' || restoring ? [] : null;
  if (status === 'tested' && r.favorites !== undefined) {
    favorites = normalizeFavorites(r.favorites);
    if (!favorites) return { error: `Coups de cœur invalides pour "${name}"` };
  }
  const ranked = restoring && status === 'tested' && Number.isInteger(r.topRank) && r.topRank >= 1 && r.topRank <= TOP_SIZE;

  return {
    restaurant: {
      id: Number(r.id),
      name,
      type: type.toLowerCase(), // évite les doublons de casse ("Français" et "français")
      location,
      address: text(r.address),
      coordinates,
      priceRange,
      photo: text(r.photo),
      googleMapsUrl: text(r.googleMapsUrl),
      comment: text(r.comment),
      photos: photos.map((p) => ({ url: p.url.trim(), comment: text(p.comment) || '' })),
      reason: status === 'wishlist' ? text(r.reason) : null,
      status,
      dateAdded: dateAdded || new Date().toISOString().slice(0, 10),
      dateVisited: status === 'tested' ? dateVisited : null,
      favorites,
      topRank: ranked ? r.topRank : null,
    },
  };
}

module.exports = { validateRestaurant, isValidId, isStoredPhoto, ASPECTS, TOP_SIZE };
