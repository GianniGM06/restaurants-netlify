/* Formulaire unique : ajouter, modifier, ou passer une envie en « testé ».
   Il ne se ferme qu'une fois l'enregistrement confirmé par le serveur : en cas
   d'échec, rien de ce qui a été saisi n'est perdu. */

import { html, icon, isPhotoUrl, isSafeHttpUrl, isStoredPhoto } from '../html.js';
import { plural, today } from '../format.js';
import { ASPECTS } from '../favorites.js';
import { UNCLASSIFIED, buildRestaurant, needsGeocoding, parisDistrict } from '../model.js';
import { findMapsLink, isShortLink, parseMapsLink, placeKey } from '../maps-link.js';
import { facet } from '../filters.js';
import { addressAt, geocodeAddress } from '../api.js';
import { guardUnsaved } from '../dialogs.js';
import { MAX_PHOTOS } from '../photos.js';

const LINK_HINT = 'Colle le lien « Partager » du resto : la fiche se remplit toute seule.';
const alreadyThere = (r) => `${r.name} est déjà dans ton carnet, dans ${r.status === 'tested' ? 'les testés' : 'les envies'}.`;
/** « 12 bis rue Crozatier, Paris » -> « rue crozatier, paris » */
const streetOf = (address = '') => address.trim().toLowerCase().replace(/^\d+\s*(bis|ter|[a-d]\b)?[\s,]*/, '');
const PRICES = [['€', 'moins de 20 €'], ['€€', '20 à 40 €'], ['€€€', '40 à 80 €'], ['€€€€', 'plus de 80 €']];

/** `visitOnly` : au retour du resto, ce qui s'y est passé d'abord ; le reste est replié. */
export function template(r, { title, status, suggestions, remaining, visitOnly, isNew }) {
  const list = (id, values) => html`<datalist id="${id}">${values.map((v) => html`<option value="${v}"></option>`)}</datalist>`;
  const radio = (name, value, label, on, hint) => html`<label class="chip"><input type="radio" name="${name}" value="${value}"${on && html` checked`}>${label}${hint && html` <small>${hint}</small>`}</label>`;
  const mapsLink = html`<label class="field">Lien Google Maps<input name="googleMapsUrl" type="url" inputmode="url" autocomplete="off" placeholder="https://maps.app.goo.gl/…" value="${r.googleMapsUrl}"${isNew && html` aria-describedby="link-status"`}></label>`;
  const identity = html`
      ${isNew && html`<div>${mapsLink}<p class="hint" id="link-status" role="status">${LINK_HINT}</p></div>`}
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
      ${!isNew && mapsLink}`;
  const loves = html`<fieldset data-for="tested"><legend>Coups de cœur</legend><div class="wrap toggles">
        ${ASPECTS.map(({ key, label }) => html`<label class="chip"><input type="checkbox" name="favorites" value="${key}"${r.favorites?.includes(key) && html` checked`}>${label}</label>`)}
      </div><p class="hint">Seulement ce qui t'a vraiment marqué.</p></fieldset>`;
  const reason = html`<label class="field" data-for="wishlist">Pourquoi y aller<textarea name="reason" rows="2" placeholder="Recommandé par un ami">${r.reason}</textarea></label>`;
  const comment = (label, rows) => html`<label class="field">${label}<textarea name="comment" rows="${rows}">${r.comment}</textarea></label>`;
  const visit = html`<label class="field" data-for="tested">Date de la visite<input type="date" name="dateVisited" max="${today()}" value="${(r.dateVisited || '').slice(0, 10)}"></label>`;
  const addFiles = html`<label class="btn file"><input type="file" accept="image/*" multiple id="photo-files">${icon('image')}<span role="status">Ajouter des photos</span></label>`;
  const addLink = html`<button type="button" class="link" id="add-photo">${visitOnly ? 'Coller le lien d\'une photo' : 'ou coller un lien'}</button>`;
  return html`
    <div class="sheet-head">
      <h2 id="editor-title">${title}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button>
    </div>
    <form class="sheet-body" id="editor-form" novalidate>
      ${visitOnly ? html`${loves}${comment('Qu\'est-ce qu\'il faut y prendre ?', 3)}
      <div><div class="photo-add">${addFiles}</div><p class="hint" id="photo-count" role="status"></p></div>
      <details><summary>Le reste de la fiche</summary><div class="sheet-body">
        ${visit}${identity}${reason}
        <fieldset><legend>Photos</legend><div id="photo-rows"></div><div class="photo-add">${addLink}</div></fieldset>
      </div></details>` : html`${identity}
      ${loves}${reason}${comment('Commentaire', 4)}${visit}
      <fieldset><legend>Photos</legend>
        <div id="photo-rows"></div>
        <div class="photo-add">${addFiles}${addLink}</div>
      </fieldset>`}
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
 * @param {{ status: string, restaurants: object[], save: (r: object) => Promise<void>, send: (files: File[], onProgress: (text: string) => void) => Promise<{ uploaded: object[], error: Error|null }>, expand: (link: string) => Promise<string>, onSaved: (r: object, info: { unplaced: boolean }) => void, remaining?: number, onSkip?: () => void, focus?: string }} options
 *   remaining, onSkip, focus : fiches complétées à la suite
 */
export function openEditor(existing, { status, restaurants, save, send, expand, onSaved, remaining, onSkip, focus }) {
  const dialog = document.getElementById('editor');
  const becomesTested = existing?.status === 'wishlist' && status === 'tested';
  dialog.innerHTML = template(existing || {}, {
    status,
    remaining,
    isNew: !existing,
    visitOnly: becomesTested,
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
    favorites: new FormData(form).getAll('favorites'),
    photos,
  });

  const refresh = () => {
    dialog.querySelectorAll('[data-for]').forEach((el) => { el.hidden = el.dataset.for !== form.elements.status.value; });
  };
  const drawPhotos = () => {
    rows.innerHTML = photos.map(photoRow).join('');
    dialog.querySelectorAll('.photo-add').forEach((el) => { el.hidden = photos.length >= MAX_PHOTOS; });
    // Au retour du resto, la galerie est repliée : dire ce qu'elle contient
    const count = dialog.querySelector('#photo-count');
    if (count) count.textContent = photos.length > 0 ? `${plural(photos.length, 'photo')} dans la fiche` : '';
  };
  const fail = (message, field) => {
    error.textContent = message;
    error.hidden = false;
    const folded = field?.closest('details');
    if (folded) folded.open = true; // un champ replié ne peut pas prendre le focus
    if (field) field.focus();
    else error.scrollIntoView({ block: 'center' });
  };

  /* Ajout depuis un lien Google Maps : remplit ce que Gianni n'a pas écrit lui-même. */
  let place = null; // le resto du lien affiché
  let twin = null; // la fiche qui porte déjà ce lieu
  let reading = 0;
  let lookup = null; // la lecture en cours
  const filled = {};
  const linkStatus = dialog.querySelector('#link-status');
  const say = (text) => { linkStatus.textContent = text; };
  const fill = (name, value) => {
    const field = form.elements[name];
    if (field.value.trim() && field.value !== filled[name]) return;
    field.value = value || '';
    filled[name] = field.value;
  };
  const readLink = async (link, turn) => {
    say('Je lis le lien…');
    try {
      const found = parseMapsLink(isShortLink(link) ? await expand(link) : link);
      if (turn !== reading) return;
      if (!found) return say('Ce lien ne donne pas le nom du resto. Remplis la fiche à la main.');
      const near = !found.address && found.coordinates ? await addressAt(found.coordinates) : null;
      if (turn !== reading) return;
      place = { ...found, address: found.address || near?.address || '' };
      const field = form.elements.googleMapsUrl;
      field.value = place.url;
      fill('name', place.name);
      fill('address', place.address);
      fill('location', parisDistrict(place.address) || near?.city || place.address.match(/\b\d{5} ([^,]+)/)?.[1]);
      fill('type', UNCLASSIFIED);
      error.hidden = true;
      const key = placeKey(place.url);
      twin = key && restaurants.find((r) => placeKey(r.googleMapsUrl) === key);
      if (twin) return say(alreadyThere(twin));
      const missing = [['address', 'l\'adresse'], ['location', 'le quartier'], ['type', 'la cuisine']]
        .filter(([name]) => ['', UNCLASSIFIED].includes(form.elements[name].value.trim())).map(([, label]) => label);
      say([
        near ? 'C\'est rempli. Le numéro de rue est à vérifier, il est déduit de la position.' : 'C\'est rempli.',
        missing.length > 0 && `Il reste ${new Intl.ListFormat('fr').format(missing)}.`,
      ].filter(Boolean).join(' '));
      if (document.activeElement === field) form.elements.type.select();
    } catch (err) {
      if (turn === reading) say(err.message);
    }
  };
  /** Le lien a changé : rien de l'ancien ne doit rester, puis le nouveau est lu. */
  const linkChanged = (delay) => {
    const turn = ++reading;
    place = null;
    twin = null;
    for (const name of Object.keys(filled)) fill(name, '');
    const text = form.elements.googleMapsUrl.value.trim();
    const link = findMapsLink(text);
    if (!link) {
      lookup = null;
      return say(text ? 'Ce n\'est pas un lien Google Maps.' : LINK_HINT);
    }
    const mine = new Promise((resolve) => { setTimeout(resolve, delay); })
      .then(() => (turn === reading ? readLink(link, turn) : null))
      .finally(() => { if (lookup === mine) lookup = null; });
    lookup = mine;
  };
  if (!existing) {
    form.elements.googleMapsUrl.addEventListener('input', () => linkChanged(300));
    form.elements.googleMapsUrl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') e.preventDefault(); // le lien se lit déjà, la fiche n'est pas prête à partir
    });
  }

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
    if (lookup) {
      saveButton.disabled = true;
      while (lookup) await lookup;
      saveButton.disabled = false;
      if (twin) return fail(alreadyThere(twin)); // vu trop tard pour être lu : un second appui l'enregistre
    }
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
      // La position du lien est exacte, même si le numéro est corrigé ; une autre rue, c'est un autre endroit
      const exact = place?.coordinates && streetOf(v.address) === streetOf(filled.address);
      if (exact) restaurant.coordinates = place.coordinates;
      const geocode = !exact && needsGeocoding(restaurant, existing);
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
  const mayLeave = guardUnsaved(dialog, () => JSON.stringify(values()) !== initial);
  dialog.querySelector('#editor-skip')?.addEventListener('click', async () => {
    if (!await mayLeave()) return;
    dialog.close();
    onSkip();
  });
  dialog.showModal();
  dialog.scrollTop = 0;
  if (!existing) form.elements.googleMapsUrl.focus();
  const field = focus === 'photos' ? dialog.querySelector('#photo-files') : form.elements[focus];
  field?.focus();
  if (focus === 'type') field.select(); // « à classer » s'efface en tapant
}
