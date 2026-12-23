/* Fiche d'une adresse. */

import { html, icon } from '../html.js';
import { formatDistance, formatMonth } from '../format.js';
import { ASPECTS, favoriteToggles } from '../favorites.js';
import { distanceTo } from '../geo.js';
import { mapsUrl, shortAddress } from '../model.js';
import { MAX_PHOTOS } from '../photos.js';
import { metaLine, topLabel } from './list.js';

function gallery(r) {
  const { photos } = r;
  if (photos.length === 0) return null;
  return html`<div class="gallery">
    <div class="gallery-main">
      <div class="slides" tabindex="0" role="group" aria-label="Photos de ${r.name}">
        ${photos.map((p, i) => html`<figure>
          <img src="${p.url}" alt="${p.comment || `${r.name}, photo ${i + 1}`}" decoding="async">
          ${(p.comment || photos.length > 1) && html`<figcaption>${photos.length > 1 && html`<span>${i + 1}/${photos.length}</span> `}${p.comment}</figcaption>`}
        </figure>`)}
      </div>
    </div>
    ${photos.length > 1 && html`<div class="thumbs">
      ${photos.map((p, i) => html`<button type="button" data-slide="${i}" aria-label="Voir la photo ${i + 1}"><img src="${p.url}" alt="" loading="lazy"></button>`)}
    </div>`}
  </div>`;
}

/** Pour le lecteur, ce qui a plu ; pour le propriétaire, de quoi le changer d'un appui. */
function loves(r, canEdit) {
  if (r.status !== 'tested' || (!canEdit && r.favorites.length === 0)) return null;
  return html`<section class="detail-loves">
    <h3>${icon('heart')}Mes coups de cœur</h3>
    ${canEdit ? favoriteToggles(r) : html`<ul class="wrap">${ASPECTS.filter(({ key }) => r.favorites.includes(key)).map(({ label }) => html`<li>${label}</li>`)}</ul>`}
  </section>`;
}

export function detailContent(r, { canEdit, position }) {
  const km = distanceTo(position, r);
  const visited = r.status === 'tested' ? formatMonth(r.dateVisited) : null;
  return html`
    <button type="button" class="icon-btn solid close" data-close aria-label="Fermer">${icon('x')}</button>
    ${gallery(r)}
    <div class="detail-text">
      <div>
        <p class="status">${icon(r.status === 'tested' ? 'check' : 'bookmark')}${r.status === 'tested' ? 'Testé' : 'Pas encore testé, sur ma liste d\'envies'}</p>
        ${topLabel(r)}
        <h2 id="detail-title">${r.name}</h2>
        <p class="meta">${metaLine(r)}${km !== null && ` · ${formatDistance(km)}`}</p>
      </div>
      ${r.comment && html`<p class="quote comment">${r.comment}</p>`}
      ${loves(r, canEdit)}
      ${r.reason && html`<p class="quote"><span class="label">Pourquoi j'ai envie d'y aller</span>${r.reason}</p>`}
      ${(r.address || visited) && html`<div class="muted">
        ${r.address && html`<p>${shortAddress(r)}</p>`}
        ${visited && html`<p>Visité en ${visited}</p>`}
      </div>`}
      <div class="actions">
        <a class="btn primary" href="${mapsUrl(r)}" target="_blank" rel="noopener">${icon('navigation')}Horaires et trajet</a>
        ${r.coordinates && html`<button type="button" class="btn" data-action="map">${icon('map')}Sur la carte</button>`}
        <button type="button" class="btn" data-action="share">${icon('share-2')}Partager</button>
      </div>
      ${canEdit && html`<div class="actions owner">
        ${r.photos.length < MAX_PHOTOS && html`<label class="btn file"><input type="file" accept="image/*" multiple data-upload>${icon('image')}<span role="status">Ajouter des photos</span></label>`}
        ${r.status === 'wishlist' && html`<button type="button" class="btn" data-action="tested">${icon('check')}Je l'ai testé</button>`}
        ${r.status === 'tested' && !r.rank && html`<button type="button" class="btn" data-action="top">${icon('plus')}Mon top 5</button>`}
        <button type="button" class="btn" data-action="edit">${icon('pencil')}Modifier</button>
        <button type="button" class="btn danger-text" data-action="delete">${icon('trash-2')}Supprimer</button>
      </div>`}
    </div>`;
}
