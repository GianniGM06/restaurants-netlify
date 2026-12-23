/* Appels réseau : Netlify Functions et géocodage Nominatim. */

const API_BASE = '/api';

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status; // 0 = réseau injoignable
  }
}

async function request(path, { token, ...options } = {}) {
  const headers = { ...options.headers };
  if (token) headers.Authorization = `Bearer ${token}`;

  let response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...options, headers, signal: AbortSignal.timeout(20000) });
  } catch {
    throw new ApiError('Le serveur est injoignable. Vérifie ta connexion.', 0);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok || body === null) {
    throw new ApiError(body?.message || `Erreur du serveur (${response.status})`, response.status);
  }
  return body;
}

const post = (path, payload, token) => request(path, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
  token,
});

export const fetchRestaurants = () => request('/get-restaurants');
export const fetchSession = (token) => request('/session', { token });
export const upsertRestaurant = (restaurant, token) => post('/upsert-restaurant', { restaurant, status: restaurant.status }, token);
export const saveFavorite = (id, key, on, token) => post('/save-favorites', { id, key, on }, token);
export const saveTop = (ids, before, token) => post('/save-top', { ids, before }, token);
export const importPhoto = (id, key, token) => post('/import-photo', { id, key }, token);
export const uploadPhoto = (jpeg, token) => request('/photo', {
  method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg, token,
});
export const expandMapsLink = (link, token) => post('/expand-maps-link', { link }, token);
export const deleteRestaurant = (id, token) => post('/delete-restaurant', { id }, token);

async function nominatim(path, params) {
  try {
    const query = new URLSearchParams({ format: 'json', 'accept-language': 'fr', ...params });
    const response = await fetch(`https://nominatim.openstreetmap.org/${path}?${query}`, { signal: AbortSignal.timeout(8000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

/** Paris et sa proche banlieue. */
const PARIS = { viewbox: '2.10,49.00,2.60,48.70', bounded: 1 };

/** Adresse -> { lat, lng }, null si introuvable. `nearParis` : « bastille » est d'abord cherché à Paris. */
export async function geocodeAddress(address, { nearParis = false } = {}) {
  const search = async (where) => ((await nominatim('search', { q: address, limit: 1, ...where })) || [])[0];
  const hit = (nearParis && await search(PARIS)) || await search();
  return hit ? { lat: parseFloat(hit.lat), lng: parseFloat(hit.lon) } : null;
}

/** Position -> adresse courte (« Rue Oberkampf, Paris »), null en cas d'échec. */
export async function reverseGeocode({ lat, lng }) {
  const hit = await nominatim('reverse', { lat, lon: lng, zoom: 17 });
  const a = hit?.address;
  if (!a) return hit?.display_name || null;
  return [a.road || a.suburb || a.neighbourhood, a.city || a.town || a.village].filter(Boolean).join(', ') || hit.display_name;
}

/** Position exacte d'un resto -> { address: « 12 Rue Crozatier, 75012 Paris », city }, null si la rue est inconnue. */
export async function addressAt({ lat, lng }) {
  const a = (await nominatim('reverse', { lat, lon: lng, zoom: 18 }))?.address;
  if (!a?.road) return null;
  const city = a.city || a.town || a.village || '';
  return { city, address: [[a.house_number, a.road].filter(Boolean).join(' '), [a.postcode, city].filter(Boolean).join(' ')].filter(Boolean).join(', ') };
}
