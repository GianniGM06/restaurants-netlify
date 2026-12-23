/* Calcul de la note finale d'un restaurant. */

export const CRITERIA = [
  { key: 'plats', label: 'Plats', weight: 2 },
  { key: 'vins', label: 'Vins', weight: 1.5 },
  { key: 'accueil', label: 'Accueil', weight: 1.5 },
  { key: 'lieu', label: 'Lieu', weight: 1 },
];

/**
 * Moyenne pondérée des critères. Si les vins n'ont pas été testés (drapeau ou
 * vins null), le critère est retiré : la note n'est pas pénalisée.
 *
 * @param {{ plats: number, vins: number|null, accueil: number, lieu: number }} ratings
 * @param {boolean} [winesNotTested=false]
 * @returns {number} note sur 5
 */
export function calculateRating(ratings, winesNotTested = false) {
  const used = CRITERIA.filter(({ key }) => key !== 'vins' || (!winesNotTested && ratings.vins != null));
  const total = used.reduce((sum, { key, weight }) => sum + ratings[key] * weight, 0);
  return total / used.reduce((sum, { weight }) => sum + weight, 0);
}

/** Note finale d'un restaurant, null s'il n'est pas noté. */
export const ratingOf = (r) => (r.ratings ? calculateRating(r.ratings, r.winesNotTested) : null);
