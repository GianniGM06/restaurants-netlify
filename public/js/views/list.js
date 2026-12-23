/* Cartes de la liste, favoris de l'en-tête et états vides. */

import { html, icon } from '../html.js';
import { formatNote, formatDistance } from '../format.js';
import { ratingOf } from '../rating.js';
import { distanceTo } from '../geo.js';
import { UNCLASSIFIED } from '../model.js';
import { clothClass, hash, plate } from '../plate.js';

/** Image de couverture : la photo si elle existe, l'assiette de l'adresse sinon (et dessous). */
export function cover(r, rating) {
  const photo = r.photos[0];
  return html`<div class="${clothClass(r)}">
    ${plate(r, rating)}
    ${photo && html`<img src="${photo.url}" alt="" loading="lazy" decoding="async">`}
  </div>`;
}

export const metaLine = (r) => [r.cuisine !== UNCLASSIFIED && r.cuisine, r.priceRange, r.area].filter(Boolean).join(' · ');

/** Sans photo, la note se lit déjà dans l'assiette : le badge ne sert qu'aux fiches avec photo. */
export function card(r, position) {
  const rating = ratingOf(r);
  const km = distanceTo(position, r);
  const excerpt = r.status === 'wishlist' ? r.reason || r.comment : r.comment;
  return html`<article class="card">
    <a href="#resto-${r.id}">
      ${cover(r, rating)}
      <div class="card-text">
        <h2>${r.name}</h2>
        <p class="meta">${metaLine(r)}</p>
        ${excerpt && html`<p class="excerpt">${excerpt}</p>`}
        <p class="facts">
          ${rating !== null && html`<span class="${r.photos.length > 0 ? 'note' : 'visually-hidden'}">${formatNote(rating)}<span class="visually-hidden"> sur 5</span></span>`}
          ${r.status === 'tested' && rating === null && html`<span>Pas encore noté</span>`}
          ${km !== null && html`<span class="km">${icon('map-pin')}${formatDistance(km)}</span>`}
        </p>
      </div>
    </a>
  </article>`;
}

/**
 * Trois adresses à mettre en avant : les mieux notées. Quand plusieurs se
 * disputent la dernière place, on ne prétend pas les départager : on en tire
 * trois parmi elles, différentes chaque jour.
 */
export function pickFavorites(restaurants, day) {
  const rated = restaurants
    .filter((r) => r.status === 'tested' && r.ratings)
    .sort((a, b) => ratingOf(b) - ratingOf(a));
  if (rated.length < 3) return { picks: [], tied: false };
  const cut = formatNote(ratingOf(rated[2]));
  const group = rated.filter((r) => formatNote(ratingOf(r)) === cut);
  const above = rated.filter((r) => ratingOf(r) > ratingOf(group[0]));
  const missing = 3 - above.length;
  const tied = group.length > missing;
  if (tied) group.sort((a, b) => hash(day + a.id) - hash(day + b.id));
  return { picks: [...above, ...group.slice(0, missing)], tied };
}

export const favorites = (picks) => html`${picks.map((r) => html`<a href="#resto-${r.id}">
  ${plate(r, ratingOf(r))}
  <span>${r.name}<span class="visually-hidden">, ${formatNote(ratingOf(r))} sur 5</span></span>
</a>`)}`;

export const skeleton = () => html`${Array.from({ length: 6 }, () => html`<div class="card skeleton" aria-hidden="true">
  <div class="cloth"></div><div class="card-text"><i></i><i></i></div></div>`)}`;

export function emptyState({ view, filtered, canEdit }) {
  if (filtered) {
    return html`<div class="empty"><h2>Aucune adresse ne correspond</h2>
      <p>Essaie avec moins de filtres ou un autre mot.</p>
      <button type="button" class="btn primary" data-action="clear">Effacer les filtres</button></div>`;
  }
  const wish = view === 'wishlist';
  return html`<div class="empty"><h2>${wish ? 'Pas encore d\'envie notée' : 'Pas encore d\'adresse testée'}</h2>
    <p>${wish ? 'Les restos à essayer apparaîtront ici.' : 'Les restos testés et notés apparaîtront ici.'}</p>
    ${canEdit && html`<button type="button" class="btn primary" data-action="add">${wish ? 'Ajouter une envie' : 'Ajouter un resto'}</button>`}</div>`;
}

export const errorState = (message) => html`<div class="empty"><h2>Le carnet ne s'ouvre pas</h2>
  <p>${message}</p><button type="button" class="btn primary" data-action="retry">Réessayer</button></div>`;
