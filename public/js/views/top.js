/* Le top 5 : son affichage en tête des testés, et la fenêtre où il se compose. */

import { html, icon, thumb } from '../html.js';
import { TOP_SIZE } from '../favorites.js';
import { normalize } from '../filters.js';
import { formatArea } from '../format.js';
import { guardUnsaved } from '../dialogs.js';
import { metaLine } from './list.js';

function tile(r) {
  const [photo] = r.photos;
  return html`<li><a class="top-tile" href="#resto-${r.id}">
    ${photo && html`<img class="cover" src="${thumb(photo.url, 600)}" data-full="${photo.url}" alt="" decoding="async">`}
    <span class="rank">${r.rank}</span>
    <h3>${r.name}</h3>
    <p class="meta">${formatArea(r.area)}</p>
  </a></li>`;
}

/** Pour le propriétaire, tant qu'il n'a pas commencé : ce qu'il lui reste à choisir. */
const invite = (noTop, noFavorites) => html`<div class="invite">
  <h2>${noTop ? 'Mon top 5' : 'Mes coups de cœur'}</h2>
  <p>${noTop ? 'Tes cinq adresses préférées s\'afficheront ici, en premier.' : 'Dis ce qui t\'a marqué dans chaque resto.'}</p>
  <div class="wrap">
    ${noTop && html`<button type="button" class="btn primary" data-action="top">Choisir mon top 5</button>`}
    ${noFavorites && html`<button type="button" class="btn${noTop ? '' : ' primary'}" data-action="favorites">Poser mes coups de cœur</button>`}
  </div>
</div>`;

/** @param {{ canEdit: boolean, noFavorites: boolean, others: boolean }} options others : d'autres adresses suivent */
export function topSection(top, { canEdit, noFavorites, others }) {
  if (top.length === 0) return canEdit && invite(true, noFavorites);
  return html`
    <div class="section-head"><h2>Mon top ${TOP_SIZE}</h2>${canEdit && html`<button type="button" class="link" data-action="top">Modifier</button>`}</div>
    <ol class="top-list">${top.map(tile)}</ol>
    ${canEdit && noFavorites && invite(false, true)}
    ${others && html`<div class="section-head"><h2>Les autres adresses</h2></div>`}`;
}

const chosenRow = (r, i, list) => html`<li data-id="${r.id}">
  <span class="rank">${i + 1}</span>
  <span class="pick-text"><strong>${r.name}</strong></span>
  <button type="button" class="icon-btn" data-move="up"${i === 0 && html` disabled`} aria-label="Monter ${r.name}">${icon('arrow-up')}</button>
  <button type="button" class="icon-btn" data-move="down"${i === list.length - 1 && html` disabled`} aria-label="Descendre ${r.name}">${icon('arrow-down')}</button>
  <button type="button" class="icon-btn" data-move="out" aria-label="Retirer ${r.name}">${icon('x')}</button>
</li>`;

const candidateRow = (r) => html`<li><button type="button" data-add="${r.id}">
  <span class="pick-text"><strong>${r.name}</strong><small>${metaLine(r)}</small></span>${icon('plus')}</button></li>`;

/**
 * @param {object[]} tested les restos testés
 * @param {{ save: (ids: string[]) => Promise<void>, onSaved: () => void, add?: string }} options
 *   add : fiche à ajouter d'emblée, s'il reste une place
 */
export function openTop(tested, { save, onSaved, add }) {
  const dialog = document.getElementById('top-editor');
  const initial = tested.filter((r) => r.rank).sort((a, b) => a.rank - b.rank).map((r) => r.id);
  let ids = [...initial];
  let waiting = ids.includes(add) ? null : add; // entre dès qu'il y a une place
  const letIn = () => {
    if (!waiting || ids.length >= TOP_SIZE) return;
    ids.push(waiting);
    waiting = null;
  };
  letIn();
  const byId = new Map(tested.map((r) => [r.id, r]));

  dialog.innerHTML = html`
    <div class="sheet-head">
      <h2 id="top-title">Mon top ${TOP_SIZE}</h2>
      <button type="button" class="icon-btn" data-close aria-label="Fermer">${icon('x')}</button>
    </div>
    <div class="sheet-body">
      <div><ol class="picks" id="top-chosen"></ol><p class="muted" id="top-left" role="status"></p></div>
      <div id="top-candidates">
        <div class="search">${icon('search')}<input type="search" id="top-search" placeholder="Ajouter un resto testé" aria-label="Ajouter un resto testé" autocomplete="off"></div>
        <ul class="picks" id="top-results"></ul>
      </div>
      <p class="form-error" id="top-error" role="alert" hidden></p>
    </div>
    <div class="sheet-foot">
      <button type="button" class="btn" data-close>Annuler</button>
      <button type="button" class="btn primary" id="top-save">Enregistrer</button>
    </div>`;
  const $ = (id) => dialog.querySelector(`#${id}`);
  const search = $('top-search');
  const error = $('top-error');

  const draw = () => {
    const free = TOP_SIZE - ids.length;
    $('top-chosen').innerHTML = ids.map((id, i) => chosenRow(byId.get(id), i, ids)).join('');
    $('top-left').textContent = free === 0
      ? `Ton top est complet. Retire une adresse pour ${waiting ? `faire entrer ${byId.get(waiting).name}` : 'en mettre une autre'}.`
      : `Encore ${free} ${free > 1 ? 'places' : 'place'}.`;
    $('top-candidates').hidden = free === 0;
    const query = normalize(search.value.trim());
    $('top-results').innerHTML = tested
      .filter((r) => !ids.includes(r.id) && normalize(`${r.name} ${r.type} ${formatArea(r.area)}`).includes(query))
      .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
      .map(candidateRow).join('') || String(html`<li class="muted">Aucun resto testé ne correspond.</li>`);
  };

  search.addEventListener('input', draw);
  $('top-results').addEventListener('click', (e) => {
    const id = e.target.closest('[data-add]')?.dataset.add;
    if (!id) return;
    ids.push(id);
    search.value = '';
    draw();
    // Le bouton touché a disparu : le focus passe à l'adresse ajoutée
    $('top-chosen').querySelector(`[data-id="${id}"] [data-move="out"]`).focus({ preventScroll: true });
    dialog.scrollTop = 0;
  });
  $('top-chosen').addEventListener('click', (e) => {
    const button = e.target.closest('[data-move]');
    if (!button) return;
    const { id } = button.closest('[data-id]').dataset;
    const { move } = button.dataset;
    const from = ids.indexOf(id);
    ids.splice(from, 1);
    if (move === 'out') letIn();
    else ids.splice(from + (move === 'up' ? -1 : 1), 0, id);
    draw();
    const row = $('top-chosen').querySelector(`[data-id="${id}"]`);
    if (row) (row.querySelector(`[data-move="${move}"]:enabled`) || row.querySelector('[data-move]:enabled')).focus();
    else if (ids.length < TOP_SIZE) search.focus({ preventScroll: true });
    else $('top-save').focus();
  });
  $('top-save').addEventListener('click', async (e) => {
    const button = e.currentTarget;
    error.hidden = true;
    button.disabled = true;
    button.textContent = 'Enregistrement…';
    const body = dialog.querySelector('.sheet-body');
    body.inert = true;
    try {
      await save(ids);
      dialog.close();
      onSaved();
    } catch (err) {
      error.textContent = err.message;
      error.hidden = false;
      error.scrollIntoView({ block: 'center' });
    } finally {
      body.inert = false;
      button.disabled = false;
      button.textContent = 'Enregistrer';
    }
  });

  guardUnsaved(dialog, () => ids.join() !== initial.join());
  draw();
  dialog.showModal();
  dialog.scrollTop = 0;
}
