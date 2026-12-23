/* Ce qui remplace les notes : un top 5 choisi à la main et des coups de cœur
   par aspect. Tous les restos du carnet sont bons : rien ici ne les départage de force. */

import { html, icon } from './html.js';

export const TOP_SIZE = 5;

/** Mêmes clés et même ordre que netlify/functions/lib/validate.js. */
export const ASPECTS = [
  { key: 'nourriture', label: 'Nourriture' },
  { key: 'boissons', label: 'Boissons' },
  { key: 'accueil', label: 'Accueil' },
  { key: 'lieu', label: 'Lieu' },
  { key: 'prix', label: 'Prix' },
];

/** ['lieu', 'nourriture'] -> « Nourriture, lieu » ; vide sans coup de cœur. */
export function favoritesText(favorites = []) {
  const text = ASPECTS.filter(({ key }) => favorites.includes(key)).map(({ label }) => label.toLowerCase()).join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Ligne « ♥ Nourriture, lieu », rien sans coup de cœur. */
export function favoritesLine(r) {
  const text = favoritesText(r.favorites);
  return text && html`<p class="loves">${icon('heart')}<span class="visually-hidden">Coups de cœur : </span>${text}</p>`;
}

/** Boutons du propriétaire : un appui pose ou retire un coup de cœur, enregistré aussitôt. */
export function favoriteToggles(r) {
  return html`<div class="wrap toggles" role="group" aria-label="Coups de cœur pour ${r.name}">
    ${ASPECTS.map(({ key, label }) => html`<button type="button" class="chip" data-favorite="${key}" data-id="${r.id}" aria-pressed="${String(r.favorites.includes(key))}">${label}</button>`)}
  </div>`;
}
