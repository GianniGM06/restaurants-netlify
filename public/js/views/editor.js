/* Formulaire unique : ajouter, modifier, ou passer une envie en « testé ».
   Il ne se ferme qu'une fois l'enregistrement confirmé par le serveur : en cas
   d'échec, rien de ce qui a été saisi n'est perdu. */

import { html, icon, isPhotoUrl, isSafeHttpUrl, isStoredPhoto } from '../html.js';
import { formatNote, today } from '../format.js';
import { CRITERIA, calculateRating } from '../rating.js';
import { buildRestaurant, needsGeocoding } from '../model.js';
import { facet } from '../filters.js';
import { geocodeAddress } from '../api.js';
import { confirmDialog } from '../dialogs.js';
import { MAX_PHOTOS } from '../photos.js';

const PRICES = [['€', 'moins de 20 €'], ['€€', '20 à 40 €'], ['€€€', '40 à 80 €'], ['€€€€', 'plus de 80 €']];
const DEFAULT_NOTE = 4;

function template(r, { title, status, suggestions, remaining }) {
  // Une fiche importée sans note le reste tant qu'on ne la note pas vraiment
  const existingUnrated = r.status === 'tested' && !r.ratings;
  const note = (key) => r.ratings?.[key] ?? DEFAULT_NOTE;
  const list = (id, values) => html`<datalist id="${id}">${values.map((v) => html`<option value="${v}"></option>`)}</datalist>`;
  const radio = (name, value, label, on, hint) => html`<label class="chip"><input type="radio" name="${name}" value="${value}"${on && html` checked`}>${label}${hint && html` <small>${hint}</small>`}</label>`;
  return html`
    <div class="sheet-head">
      <h2 id="editor-title">${title}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button>
    </div>
    <form class="sheet-body" id="editor-form" novalidate>
      <fieldset><legend class="visually-hidden">Statut</legend><div class="wrap">
        ${radio('status', 'tested', 'Testé', status === 'tested')}
        ${radio('status', 'wishlist', 'Envie', status === 'wishlist')}
      </div></fieldset>
      <label class="field">Nom<input name="name" required maxlength="255" value="${r.name}"></label>
      <div class="pair">
        <label class="field">Cuisine<input name="type" required maxlength="100" list="types" autocomplete="off" autocapitalize="none" value="${r.type}"></label>
        <label class="field">Quartier<input name="location" required maxlength="255" list="places" autocomplete="off" placeholder="Paris 11e" value="${r.location}"></label>
      </div>
      ${list('types', suggestions.types)}${list('places', suggestions.places)}
      <fieldset><legend>Prix par personne</legend><div class="wrap prices">
        ${PRICES.map(([value, hint]) => radio('priceRange', value, value, (r.priceRange || '€€') === value, hint))}
      </div></fieldset>
      <label class="field">Adresse<input name="address" autocomplete="off" placeholder="12 rue Oberkampf, Paris" value="${r.address}"><small>Sert à placer le resto sur la carte.</small></label>
      <label class="field">Lien Google Maps<input name="googleMapsUrl" type="url" inputmode="url" placeholder="https://maps.app.goo.gl/…" value="${r.googleMapsUrl}"></label>

      <section data-for="tested" class="rate">
        <div class="rate-head"><h3>Notes</h3><p><output id="final-note"></output> sur 5</p></div>
        <label class="check"><input type="checkbox" name="unrated"${existingUnrated && html` checked`}> Noter plus tard</label>
        ${CRITERIA.map(({ key, label }) => html`<label class="slider" data-rated><span>${label}</span>
          <input type="range" name="${key}" min="1" max="5" step="0.5" value="${note(key)}"><output data-note="${key}"></output></label>`)}
        <label class="check" data-rated><input type="checkbox" name="winesNotTested"${r.winesNotTested && html` checked`}> Je n'ai pas goûté les vins</label>
        <label class="field">Date de la visite<input type="date" name="dateVisited" max="${today()}" value="${(r.dateVisited || '').slice(0, 10)}"></label>
      </section>
      <label class="field" data-for="wishlist">Pourquoi y aller<textarea name="reason" rows="2" placeholder="Recommandé par un ami">${r.reason}</textarea></label>
      <label class="field">Commentaire<textarea name="comment" rows="4">${r.comment}</textarea></label>

      <fieldset><legend>Photos</legend>
        <div id="photo-rows"></div>
        <div class="photo-add" id="photo-add">
          <label class="btn file"><input type="file" accept="image/*" multiple id="photo-files">${icon('image')}<span role="status">Ajouter des photos</span></label>
          <button type="button" class="link" id="add-photo">ou coller un lien</button>
        </div>
      </fieldset>
      <p class="form-error" id="editor-error" role="alert" hidden></p>
    </form>
    <div class="sheet-foot">
      <button type="button" class="btn" data-close>${remaining === undefined ? 'Annuler' : 'Arrêter'}</button>
      ${remaining > 0 && html`<button type="button" class="btn" id="editor-skip">Passer</button>`}
      <button type="submit" class="btn primary" form="editor-form" id="editor-save">Enregistrer</button>
    </div>`;
}

const photoRow = (p, i) => html`<div class="photo-row" data-index="${i}">
  <div class="photo-thumb">${isPhotoUrl(p.url) && html`<img src="${p.url}" alt="">`}</div>
  <div class="photo-fields">
    ${!isStoredPhoto(p.url) && html`<input type="url" inputmode="url" data-key="url" value="${p.url}" placeholder="https://…" aria-label="Lien de la photo ${i + 1}">`}
    <input data-key="comment" value="${p.comment}" placeholder="Légende (facultatif)" aria-label="Légende de la photo ${i + 1}">
    <div class="photo-actions">
      ${i === 0 ? html`<small>Photo de couverture</small>` : html`<button type="button" class="link" data-photo="first">Mettre en couverture</button>`}
      <button type="button" class="link danger-text" data-photo="remove">Retirer</button>
    </div>
  </div></div>`;

/**
 * @param {object|null} existing fiche modifiée, null pour un ajout
 * @param {{ status: string, restaurants: object[], save: (r: object) => Promise<void>, send: (files: File[], onProgress: (text: string) => void) => Promise<{ uploaded: object[], error: Error|null }>, onSaved: (r: object, info: { unplaced: boolean }) => void, remaining?: number, onSkip?: () => void, focus?: string }} options
 *   remaining, onSkip, focus : fiches complétées à la suite
 */
export function openEditor(existing, { status, restaurants, save, send, onSaved, remaining, onSkip, focus }) {
  const dialog = document.getElementById('editor');
  const becomesTested = existing?.status === 'wishlist' && status === 'tested';
  dialog.innerHTML = template(existing || {}, {
    status,
    remaining,
    title: becomesTested ? `Alors, ${existing.name} ?` : existing ? `Modifier ${existing.name}` : 'Ajouter un resto',
    suggestions: {
      types: facet(restaurants, 'type').map((f) => f.value),
      places: facet(restaurants, 'location').map((f) => f.value),
    },
  });

  const form = dialog.querySelector('form');
  const error = dialog.querySelector('#editor-error');
  const saveButton = dialog.querySelector('#editor-save');
  const rows = dialog.querySelector('#photo-rows');
  // Copie : retirer une photo puis annuler ne doit pas toucher la fiche affichée
  let photos = (existing?.photos || []).map((p) => ({ url: p.url, comment: p.comment || '' }));
  if (becomesTested || !existing) form.dateVisited.value = today();

  const values = () => ({
    ...Object.fromEntries(['status', 'name', 'type', 'location', 'address', 'priceRange', 'googleMapsUrl', 'comment', 'reason', 'dateVisited']
      .map((name) => [name, form.elements[name].value])),
    unrated: form.unrated.checked,
    winesNotTested: form.winesNotTested.checked,
    ratings: Object.fromEntries(CRITERIA.map(({ key }) => [key, Number(form.elements[key].value)])),
    photos,
  });

  const refresh = () => {
    const v = values();
    dialog.querySelectorAll('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== v.status; });
    dialog.querySelectorAll('[data-rated]').forEach((el) => { el.hidden = v.unrated; });
    form.vins.disabled = v.winesNotTested;
    for (const { key } of CRITERIA) {
      const skipped = key === 'vins' && v.winesNotTested;
      dialog.querySelector(`[data-note="${key}"]`).textContent = skipped ? '–' : formatNote(v.ratings[key]);
    }
    dialog.querySelector('#final-note').textContent = v.unrated ? '–' : formatNote(calculateRating(v.ratings, v.winesNotTested));
  };
  const drawPhotos = () => {
    rows.innerHTML = photos.map(photoRow).join('');
    dialog.querySelector('#photo-add').hidden = photos.length >= MAX_PHOTOS;
  };
  const fail = (message, field) => {
    error.textContent = message;
    error.hidden = false;
    if (field) field.focus();
    else error.scrollIntoView({ block: 'center' });
  };

  form.addEventListener('input', refresh);
  rows.addEventListener('input', (e) => {
    photos[e.target.closest('[data-index]').dataset.index][e.target.dataset.key] = e.target.value;
  });
  rows.addEventListener('change', (e) => { if (e.target.dataset.key === 'url') drawPhotos(); });
  rows.addEventListener('click', (e) => {
    const action = e.target.closest('[data-photo]')?.dataset.photo;
    if (!action) return;
    const [photo] = photos.splice(Number(e.target.closest('[data-index]').dataset.index), 1);
    if (action === 'first') photos.unshift(photo);
    drawPhotos();
  });
  dialog.querySelector('#add-photo').addEventListener('click', () => {
    photos.push({ url: '', comment: '' });
    drawPhotos();
    rows.querySelector('.photo-row:last-child input').focus();
  });

  dialog.querySelector('#photo-files').addEventListener('change', async (e) => {
    const input = e.target;
    const files = [...input.files].slice(0, MAX_PHOTOS - photos.length);
    if (files.length === 0) return;
    const label = input.parentElement.querySelector('span');
    error.hidden = true;
    input.disabled = true;
    saveButton.disabled = true;
    const result = await send(files, (text) => { label.textContent = text; });
    photos.push(...result.uploaded);
    drawPhotos();
    label.textContent = 'Ajouter des photos';
    input.value = '';
    input.disabled = false;
    saveButton.disabled = false;
    if (result.error) fail(result.error.message);
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (saveButton.disabled) return;
    error.hidden = true;
    const v = values();
    for (const [name, label] of [['name', 'le nom'], ['type', 'la cuisine'], ['location', 'le lieu']]) {
      if (!v[name].trim()) return fail(`Il manque ${label}.`, form.elements[name]);
    }
    if (v.googleMapsUrl.trim() && !isSafeHttpUrl(v.googleMapsUrl)) {
      return fail('Le lien Google Maps doit commencer par https://', form.googleMapsUrl);
    }
    const badPhoto = photos.findIndex((p) => p.url.trim() && !isPhotoUrl(p.url));
    if (badPhoto !== -1) {
      return fail(`Le lien de la photo ${badPhoto + 1} doit commencer par https://`, rows.querySelector(`[data-index="${badPhoto}"] [data-key="url"]`));
    }

    saveButton.disabled = true;
    saveButton.textContent = 'Enregistrement…';
    try {
      const restaurant = buildRestaurant(v, existing, { id: String(Date.now()), today: today() });
      const geocode = needsGeocoding(restaurant, existing);
      // Nouvelle adresse introuvable : mieux vaut aucune position que l'ancienne, devenue fausse
      if (geocode) restaurant.coordinates = await geocodeAddress(restaurant.address);
      await save(restaurant);
      dialog.close();
      onSaved(restaurant, { unplaced: geocode && !restaurant.coordinates });
    } catch (err) {
      fail(err.message);
    } finally {
      saveButton.disabled = false;
      saveButton.textContent = 'Enregistrer';
    }
  });

  drawPhotos();
  refresh();
  const initial = JSON.stringify(values());
  const changed = () => JSON.stringify(values()) !== initial;
  const confirmLeave = () => confirmDialog({
    title: 'Abandonner ta saisie ?',
    text: 'Ce que tu as écrit n\'est pas enregistré.',
    action: 'Abandonner',
  });
  dialog.oncancel = async (e) => {
    if (e.target !== dialog || !changed()) return;
    e.preventDefault();
    if (await confirmLeave()) dialog.close();
  };
  dialog.querySelector('#editor-skip')?.addEventListener('click', async () => {
    if (changed() && !await confirmLeave()) return;
    dialog.close();
    onSkip();
  });
  dialog.showModal();
  dialog.scrollTop = 0;
  if (!existing) form.elements.name.focus();
  const field = focus === 'photos' ? dialog.querySelector('#photo-files') : form.elements[focus];
  field?.focus();
  if (focus === 'type') field.select(); // « à classer » s'efface en tapant
}
