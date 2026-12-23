/* Fiche d'une adresse. */

import { html, icon } from '../html.js';
import { formatNote, formatDistance, formatMonth } from '../format.js';
import { CRITERIA, ratingOf } from '../rating.js';
import { distanceTo } from '../geo.js';
import { mapsUrl } from '../model.js';
import { clothClass, plate } from '../plate.js';
import { metaLine } from './list.js';

function gallery(r, rating) {
  return html`<div class="gallery">
    <div class="${clothClass(r)} gallery-main">
      ${plate(r, rating)}
      ${r.photos.length > 0 && html`<div class="slides" tabindex="0" role="group" aria-label="Photos de ${r.name}">
        ${r.photos.map((p, i) => html`<figure>
          <img src="${p.url}" alt="${p.comment || `${r.name}, photo ${i + 1}`}" decoding="async">
          ${p.comment && html`<figcaption>${p.comment}</figcaption>`}
        </figure>`)}
      </div>`}
    </div>
    ${r.photos.length > 1 && html`<div class="thumbs">
      ${r.photos.map((p, i) => html`<button type="button" data-slide="${i}" aria-label="Voir la photo ${i + 1}"><img src="${p.url}" alt="" loading="lazy"></button>`)}
    </div>`}
  </div>`;
}

function notes(r, rating) {
  if (rating === null) return html`<p class="muted">Pas encore noté.</p>`;
  return html`<section class="notes" aria-label="Notes">
    <p class="big-note"><strong>${formatNote(rating)}</strong> sur 5</p>
    <dl>${CRITERIA.map(({ key, label }) => {
      const value = key === 'vins' && r.winesNotTested ? null : r.ratings[key];
      return html`<div><dt>${label}</dt>
        <dd>${value == null
          ? html`<span class="muted">pas goûtés</span>`
          : html`<svg class="bar" viewBox="0 0 100 8" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="8"/><rect class="on" width="${value * 20}" height="8"/></svg>${formatNote(value)}`}</dd></div>`;
    })}</dl>
  </section>`;
}

export function detailContent(r, { canEdit, position }) {
  const rating = ratingOf(r);
  const km = distanceTo(position, r);
  const visited = r.status === 'tested' ? formatMonth(r.dateVisited) : null;
  return html`
    <button type="button" class="icon-btn solid close" data-close aria-label="Fermer">${icon('x')}</button>
    ${gallery(r, rating)}
    <div class="detail-text">
      <h2 id="detail-title">${r.name}</h2>
      <p class="meta">${metaLine(r)}</p>
      ${(r.address || km !== null) && html`<p class="address">${icon('map-pin')}<span>${r.address || r.location}${km !== null && ` (à ${formatDistance(km)})`}</span></p>`}
      ${r.status === 'tested' && notes(r, rating)}
      ${r.reason && html`<p class="quote"><span class="label">Pourquoi j'ai envie d'y aller</span>${r.reason}</p>`}
      ${r.comment && html`<p class="quote">${r.comment}</p>`}
      ${visited && html`<p class="muted">Visité en ${visited}</p>`}
      <div class="actions">
        <a class="btn primary" href="${mapsUrl(r)}" target="_blank" rel="noopener">${icon('navigation')}Y aller</a>
        ${r.coordinates && html`<button type="button" class="btn" data-action="map">${icon('map')}Sur la carte</button>`}
        <button type="button" class="btn" data-action="share">${icon('share-2')}Partager</button>
      </div>
      ${canEdit && html`<div class="actions owner">
        ${r.status === 'wishlist' && html`<button type="button" class="btn primary" data-action="tested">${icon('check')}Je l'ai testé</button>`}
        <button type="button" class="btn" data-action="edit">${icon('pencil')}Modifier</button>
        <button type="button" class="btn danger-text" data-action="delete">${icon('trash-2')}Supprimer</button>
      </div>`}
    </div>`;
}
