/* Calculs géographiques purs. */

const rad = (deg) => (deg * Math.PI) / 180;

/** Distance haversine en kilomètres. */
export function distanceKm(lat1, lon1, lat2, lon2) {
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lon2 - lon1) / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Distance entre une position et un restaurant, null si l'un des deux n'est pas situé. */
export function distanceTo(position, restaurant) {
  if (!position || !restaurant.coordinates) return null;
  return distanceKm(position.lat, position.lng, restaurant.coordinates.lat, restaurant.coordinates.lng);
}

const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];

/**
 * Points à cadrer à l'ouverture de la carte : le quartier où se trouve le gros
 * du carnet. Sans ça, une seule adresse à Marseille dézoomerait sur la France.
 */
export function mainArea(points, radiusKm = 25) {
  if (points.length === 0) return [];
  const center = { lat: median(points.map((p) => p.lat)), lng: median(points.map((p) => p.lng)) };
  const near = points.filter((p) => distanceKm(center.lat, center.lng, p.lat, p.lng) <= radiusKm);
  return near.length >= points.length / 2 ? near : points;
}
