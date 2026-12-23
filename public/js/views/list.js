/* Tuiles de la liste et états vides. */

import { html, thumb } from '../html.js';
import { formatArea, formatDistance } from '../format.js';
import { favoritesLine } from '../favorites.js';
import { distanceTo } from '../geo.js';
import { UNCLASSIFIED } from '../model.js';

export const metaLine = (r) => [r.cuisine !== UNCLASSIFIED && r.cuisine, formatArea(r.area), r.price].filter(Boolean).join(' · ');

/** « N° 2 du top 5 » : sur les tuiles, quand le top n'est pas déjà affiché au-dessus. */
export const topLabel = (r) => r.rank && html`<p class="top-label">N° ${r.rank} de mon top 5</p>`;

export function card(r, position) {
  const [photo] = r.photos;
  const km = distanceTo(position, r);
  const excerpt = r.status === 'wishlist' ? r.reason || r.comment : r.comment;
  return html`<article class="${photo ? 'card has-photo' : 'card'}">
    <a href="#resto-${r.id}">
      ${photo && html`<img class="cover" src="${thumb(photo.url)}" data-full="${photo.url}" alt="" loading="lazy" decoding="async">`}
      <div class="card-text">
        ${topLabel(r)}
        <h2>${r.name}</h2>
        <p class="meta">${metaLine(r)}${km !== null && ` · ${formatDistance(km)}`}</p>
        ${favoritesLine(r)}
        ${excerpt && html`<p class="excerpt">${excerpt}</p>`}
      </div>
    </a>
  </article>`;
}

export const skeleton = () => html`${Array.from({ length: 8 }, () => html`<div class="card skeleton" aria-hidden="true">
  <i></i><i></i></div>`)}`;

/** @param {{ query: string|false }} options query : les mots cherchés, quand aucun filtre n'est actif */
export function emptyState({ view, filtered, query, canEdit }) {
  if (filtered) {
    return html`<div class="empty"><h2>Aucune adresse ne correspond</h2>
      <p>${query ? 'Si c\'est un quartier ou une rue, je peux chercher autour.' : 'Essaie avec moins de filtres ou un autre mot.'}</p>
      <div class="wrap">
        ${query && html`<button type="button" class="btn primary" data-action="around">Autour de « ${query} »</button>`}
        <button type="button" class="btn${query ? '' : ' primary'}" data-action="clear">${query ? 'Effacer la recherche' : 'Effacer les filtres'}</button>
      </div></div>`;
  }
  const wish = view === 'wishlist';
  return html`<div class="empty"><h2>${wish ? 'Pas encore d\'envie' : 'Pas encore d\'adresse testée'}</h2>
    <p>${wish ? 'Les restos à essayer apparaîtront ici.' : 'Les restos testés apparaîtront ici.'}</p>
    ${canEdit && html`<button type="button" class="btn primary" data-action="add">${wish ? 'Ajouter une envie' : 'Ajouter un resto'}</button>`}</div>`;
}

/** Sous les résultats d'une recherche : ceux de l'autre onglet, sans mélanger testés et envies. */
export const elsewhere = (view, count) => count > 0 && html`<a class="btn elsewhere" href="${view === 'tested' ? '#envies' : '#testes'}">${
  view === 'tested' ? `Aussi dans mes envies : ${count}` : `Aussi dans mes testés : ${count}`}</a>`;

export const errorState = (message) => html`<div class="empty"><h2>Le carnet ne s'ouvre pas</h2>
  <p>${message}</p><button type="button" class="btn primary" data-action="retry">Réessayer</button></div>`;
