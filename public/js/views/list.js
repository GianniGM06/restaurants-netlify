/* Tuiles de la liste et états vides. */

import { html } from '../html.js';
import { formatArea, formatDistance, formatNote } from '../format.js';
import { ratingOf } from '../rating.js';
import { distanceTo } from '../geo.js';
import { UNCLASSIFIED } from '../model.js';
import { LOADING } from '../place-photos.js';

export const metaLine = (r) => [r.cuisine !== UNCLASSIFIED && r.cuisine, formatArea(r.area), r.price].filter(Boolean).join(' · ');

function note(r, rating) {
  if (r.status === 'wishlist') return null;
  return rating === null
    ? html`<span class="unrated">Pas encore noté</span>`
    : html`<span class="note">${formatNote(rating)}<span class="visually-hidden"> sur 5</span></span>`;
}

/** Auteur d'une photo Google : son affichage est exigé avec l'image. */
export const creditText = (photo) => ['Photo', photo.credit?.name, 'Google Maps'].filter(Boolean).join(' · ');

/** `photo` : { url, credit? }, LOADING si elle reste à demander, null s'il n'y en a pas. */
export function card(r, position, photo = r.photos[0] || null) {
  const km = distanceTo(position, r);
  const excerpt = r.status === 'wishlist' ? r.reason || r.comment : r.comment;
  return html`<article class="${photo ? 'card has-photo' : 'card'}" data-id="${r.id}"${photo === LOADING && html` data-load`}>
    <a href="#resto-${r.id}">
      ${photo?.url && html`<img class="cover" src="${photo.url}" alt="" loading="lazy" decoding="async">`}
      <div class="card-text">
        <h2>${r.name}</h2>
        <p class="meta">${metaLine(r)}${km !== null && ` · ${formatDistance(km)}`}</p>
        ${!photo && excerpt && html`<p class="excerpt">${excerpt}</p>`}
      </div>
      ${note(r, ratingOf(r))}
      ${photo?.google && html`<small class="credit">${creditText(photo)}</small>`}
    </a>
  </article>`;
}

export const skeleton = () => html`${Array.from({ length: 8 }, () => html`<div class="card skeleton" aria-hidden="true">
  <i></i><i></i></div>`)}`;

export function emptyState({ view, filtered, searchOnly, canEdit }) {
  if (filtered) {
    return html`<div class="empty"><h2>Aucune adresse ne correspond</h2>
      <p>${searchOnly ? 'Essaie un autre mot.' : 'Essaie avec moins de filtres ou un autre mot.'}</p>
      <button type="button" class="btn primary" data-action="clear">${searchOnly ? 'Effacer la recherche' : 'Effacer les filtres'}</button></div>`;
  }
  const wish = view === 'wishlist';
  return html`<div class="empty"><h2>${wish ? 'Pas encore d\'envie' : 'Pas encore d\'adresse testée'}</h2>
    <p>${wish ? 'Les restos à essayer apparaîtront ici.' : 'Les restos testés et notés apparaîtront ici.'}</p>
    ${canEdit && html`<button type="button" class="btn primary" data-action="add">${wish ? 'Ajouter une envie' : 'Ajouter un resto'}</button>`}</div>`;
}

export const errorState = (message) => html`<div class="empty"><h2>Le carnet ne s'ouvre pas</h2>
  <p>${message}</p><button type="button" class="btn primary" data-action="retry">Réessayer</button></div>`;
