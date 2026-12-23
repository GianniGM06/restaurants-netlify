/* Fiche d'une adresse. */

import { html, icon, isSafeHttpUrl } from '../html.js';
import { formatNote, formatDistance, formatMonth } from '../format.js';
import { CRITERIA, ratingOf } from '../rating.js';
import { distanceTo } from '../geo.js';
import { mapsUrl, shortAddress } from '../model.js';
import { MAX_PHOTOS } from '../photos.js';
import { LOADING } from '../place-photos.js';
import { creditText, metaLine } from './list.js';

function gallery(r, photos) {
  return html`<div class="gallery">
    <div class="gallery-main">
      <div class="slides" tabindex="0" role="group" aria-label="Photos de ${r.name}">
        ${photos.map((p, i) => html`<figure>
          <img src="${p.url}" alt="${p.comment || `${r.name}, photo ${i + 1}`}" decoding="async">
          ${(p.comment || photos.length > 1) && html`<figcaption>${photos.length > 1 && html`<span>${i + 1}/${photos.length}</span> `}${p.comment}</figcaption>`}
          ${p.google && html`<figcaption>${isSafeHttpUrl(p.credit?.url)
            ? html`<a href="${p.credit.url}" target="_blank" rel="noopener">${creditText(p)}</a>` : creditText(p)}</figcaption>`}
        </figure>`)}
      </div>
    </div>
    ${photos.length > 1 && html`<div class="thumbs">
      ${photos.map((p, i) => html`<button type="button" data-slide="${i}" aria-label="Voir la photo ${i + 1}"><img src="${p.url}" alt="" loading="lazy"></button>`)}
    </div>`}
  </div>`;
}

function notes(r) {
  return html`<dl class="notes">
    ${CRITERIA.map(({ key, label }) => {
      const value = key === 'vins' && r.winesNotTested ? null : r.ratings[key];
      return html`<div><dt>${label}</dt><dd>${value == null
        ? html`<span class="muted untested">pas goûtés</span>`
        : html`<svg class="bar" viewBox="0 0 100 3" preserveAspectRatio="none" aria-hidden="true"><rect width="100" height="3"/><rect class="on" width="${value * 20}" height="3"/></svg><span>${formatNote(value)}</span>`}</dd></div>`;
    })}
  </dl>`;
}

/** `photo` : la photo Google (ou LOADING), utilisée seulement si la fiche n'a pas les siennes. */
export function detailContent(r, { canEdit, position, photo = null }) {
  const photos = r.photos.length > 0 || !photo?.url ? r.photos : [photo];
  const rating = ratingOf(r);
  const km = distanceTo(position, r);
  const visited = r.status === 'tested' ? formatMonth(r.dateVisited) : null;
  return html`
    <button type="button" class="icon-btn solid close" data-close aria-label="Fermer">${icon('x')}</button>
    ${photos.length > 0 ? gallery(r, photos) : photo === LOADING && html`<div class="gallery"><div class="gallery-main"></div></div>`}
    <div class="detail-text">
      <div class="detail-head">
        <div>
          <h2 id="detail-title">${r.name}</h2>
          <p class="meta">${metaLine(r)}${km !== null && ` · ${formatDistance(km)}`}</p>
        </div>
        ${rating !== null && html`<p class="note">${formatNote(rating)}<span class="visually-hidden"> sur 5</span></p>`}
      </div>
      ${r.status === 'tested' && (rating === null ? html`<p class="muted">Pas encore noté.</p>` : notes(r))}
      ${r.reason && html`<p class="quote"><span class="label">Pourquoi j'ai envie d'y aller</span>${r.reason}</p>`}
      ${r.comment && html`<p class="quote">${r.comment}</p>`}
      ${(r.address || visited) && html`<div class="muted">
        ${r.address && html`<p>${shortAddress(r)}</p>`}
        ${visited && html`<p>Visité en ${visited}</p>`}
      </div>`}
      <div class="actions">
        <a class="btn primary" href="${mapsUrl(r)}" target="_blank" rel="noopener">${icon('navigation')}Y aller</a>
        ${r.coordinates && html`<button type="button" class="btn" data-action="map">${icon('map')}Sur la carte</button>`}
        <button type="button" class="btn" data-action="share">${icon('share-2')}Partager</button>
      </div>
      ${canEdit && html`<div class="actions owner">
        ${r.photos.length < MAX_PHOTOS && html`<label class="btn file"><input type="file" accept="image/*" multiple data-upload>${icon('image')}<span role="status">Ajouter des photos</span></label>`}
        ${r.status === 'wishlist' && html`<button type="button" class="btn" data-action="tested">${icon('check')}Je l'ai testé</button>`}
        <button type="button" class="btn" data-action="edit">${icon('pencil')}Modifier</button>
        <button type="button" class="btn danger-text" data-action="delete">${icon('trash-2')}Supprimer</button>
      </div>`}
      ${rating !== null && html`<button type="button" class="link how" data-action="about">Comment je note</button>`}
    </div>`;
}
