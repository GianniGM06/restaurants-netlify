/* Point d'entrée : état, navigation par l'adresse (#testes, #envies, #carte,
   #resto-<id>) et branchement des vues. */

import * as api from './api.js';
import { auth } from './auth.js';
import { applyFilters, countActiveFilters, emptyFilters, hasActiveFilters, sortRestaurants, toggleValue } from './filters.js';
import { fromApi, prepare } from './model.js';
import { plural, today } from './format.js';
import { toast } from './toast.js';
import { setupDialogs, confirmDialog } from './dialogs.js';
import { card, emptyState, errorState, skeleton } from './views/list.js';
import { detailContent } from './views/detail.js';
import { filterForm, quickChips } from './views/filters.js';
import { openEditor } from './views/editor.js';
import { MapView, mapKey, nearList } from './views/map.js';
import { MAX_PHOTOS, sendPhotos } from './photos.js';
import { importPhotos } from './import-photos.js';

const $ = (id) => document.getElementById(id);
const CACHE_KEY = 'carnet';
const VIEWS = { '#testes': 'tested', '#envies': 'wishlist', '#carte': 'map' };
const TITLES = { tested: 'Testés', wishlist: 'Envies', map: 'Carte' };
const HASHES = { tested: '#testes', wishlist: '#envies', map: '#carte' };

const state = {
  restaurants: null, // null = pas encore chargé
  raw: null, // dernière réponse de l'API, pour l'export
  view: 'tested',
  filters: emptyFilters(),
  sort: null, // null = le tri habituel de la vue
  queue: [], // fiches à compléter à la suite
  position: null,
  canEdit: false,
  error: null,
};
const map = new MapView();
let pendingFocus = null; // adresse à montrer dès que la carte est prête

/* ===== Données ===== */

function setData(json) {
  state.raw = json;
  state.restaurants = fromApi(json);
  state.error = null;
}

async function load() {
  try {
    const json = await api.fetchRestaurants();
    setData(json);
    $('notice').hidden = true;
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(json)); } catch { /* stockage plein ou bloqué */ }
    return true;
  } catch (error) {
    if (state.restaurants) {
      $('notice').textContent = 'Pas de connexion : voici le carnet tel qu\'il était à ta dernière visite.';
      $('notice').hidden = false;
    } else {
      state.error = error.message;
    }
    return false;
  }
}

/** Affiche tout de suite le carnet de la dernière visite, puis le met à jour. */
function loadCache() {
  try {
    const json = JSON.parse(localStorage.getItem(CACHE_KEY));
    if (json) setData(json);
  } catch {
    localStorage.removeItem(CACHE_KEY);
  }
}

const find = (id) => state.restaurants?.find((r) => r.id === id);

/** Tri en cours : les testés s'ouvrent sur les mieux notés, une envie n'a pas de note. */
function currentSort() {
  const sort = state.sort || (state.view === 'tested' ? 'rating' : 'recent');
  return sort === 'rating' && state.view === 'wishlist' ? 'recent' : sort;
}

/** Fiches de la vue en cours. La note minimale n'a pas de sens pour les envies. */
function visible() {
  const wish = state.view === 'wishlist';
  const pool = state.view === 'map' ? state.restaurants : state.restaurants.filter((r) => r.status === state.view);
  const filters = wish ? { ...state.filters, minRating: null } : state.filters;
  return { pool, filters, list: sortRestaurants(applyFilters(pool, filters), currentSort(), state.position) };
}

/* ===== Affichage ===== */

function render() {
  const { view, restaurants } = state;
  document.body.dataset.view = view;
  for (const tab of $('tabs').children) {
    if (tab.dataset.view === view) tab.setAttribute('aria-current', 'page');
    else tab.removeAttribute('aria-current');
  }
  document.querySelectorAll('[data-owner]').forEach((el) => { el.hidden = !state.canEdit; });
  $('menu-login').hidden = state.canEdit;
  $('menu-logout').hidden = !state.canEdit;
  $('logout-label').textContent = `Se déconnecter (${auth.login})`;

  const ready = restaurants !== null;
  $('toolbar').hidden = !ready;
  $('grid').hidden = view === 'map' && ready;
  $('sort-field').hidden = !ready || view === 'map';
  $('map-view').hidden = view !== 'map' || !ready;
  $('title').textContent = TITLES[view];

  if (!ready) {
    $('count').textContent = '';
    $('grid').innerHTML = String(state.error ? errorState(state.error) : skeleton());
    return;
  }

  const { pool, filters, list } = visible();
  const active = countActiveFilters(filters);
  $('chips').innerHTML = String(quickChips(filters, view));
  $('chips').hidden = active === 0;
  $('filters-count').hidden = active === 0;
  $('filters-count').textContent = active;
  $('sort').value = currentSort();
  $('sort').querySelector('[value="rating"]').disabled = view === 'wishlist';
  $('complete-btn').hidden = !state.canEdit || filters.gaps.length === 0 || list.length === 0;
  $('complete-btn').textContent = `Compléter ${plural(list.length, 'fiche')} à la suite`;
  $('count').innerHTML = view === 'map' ? String(mapKey(list)) : plural(list.length, 'adresse');
  if (view === 'map') renderMap(list);
  else {
    $('grid').innerHTML = list.length > 0
      ? list.map((r) => card(r, state.position)).join('')
      : String(emptyState({ view, filtered: hasActiveFilters(filters), searchOnly: active === 0, canEdit: state.canEdit }));
  }
}

async function renderMap(list) {
  $('near').innerHTML = String(nearList(list, state.position));
  const unplaced = list.filter((r) => !r.coordinates).length;
  $('unplaced').hidden = unplaced === 0;
  $('unplaced').textContent = `${plural(unplaced, 'adresse')} sans position ${unplaced > 1 ? 'n\'apparaissent' : 'n\'apparaît'} pas ici.`;
  $('geocode-btn').hidden = !state.canEdit || !state.restaurants.some((r) => !r.coordinates && r.address);
  try {
    await map.open($('map'));
  } catch (error) {
    toast(error.message, { type: 'error' });
    return;
  }
  if (state.view !== 'map') return;
  map.show(list, state.position);
  if (pendingFocus) {
    map.focus(pendingFocus);
    pendingFocus = null;
  }
}

/* ===== Navigation ===== */

let openedFromApp = false; // y a-t-il une page du carnet derrière la fiche ?

function route() {
  const { hash } = window.location;
  const id = hash.match(/^#resto-(\d+)$/)?.[1];
  const dialog = $('detail');

  if (!id) {
    openedFromApp = true;
    const view = VIEWS[hash] || 'tested';
    if (dialog.open) dialog.close();
    if (view !== state.view) {
      state.view = view;
      render();
      window.scrollTo(0, 0);
    }
    return;
  }
  if (!state.restaurants) return; // reprise après le chargement
  const restaurant = find(id);
  if (!restaurant) {
    if (dialog.open) dialog.close();
    toast('Cette adresse n\'est plus dans le carnet.');
    history.replaceState(null, '', HASHES[state.view]);
    return;
  }
  if (!openedFromApp && state.view !== 'map') {
    state.view = restaurant.status;
    render();
  }
  drawDetail(restaurant);
  if (!dialog.open) dialog.showModal();
  dialog.scrollTop = 0;
}

function drawDetail(restaurant) {
  $('detail').dataset.id = restaurant.id;
  // Les messages s'affichent dans la fenêtre ouverte : redessiner la fiche ne doit pas les emporter
  const messages = $('detail').querySelector('#toasts');
  $('detail').innerHTML = String(detailContent(restaurant, state));
  if (messages) $('detail').append(messages);
}

/** Fermer la fiche ramène à la page d'avant, comme le bouton Retour. */
function leaveDetail() {
  if (!window.location.hash.startsWith('#resto-')) return;
  if (openedFromApp) history.back();
  else {
    history.replaceState(null, '', HASHES[state.view]);
    openedFromApp = true;
  }
}

function goTo(view) {
  window.location.hash = HASHES[view];
}

/* ===== Position ===== */

function setPosition(position, label) {
  state.position = position;
  state.sort = 'distance';
  if (label) $('around').value = label;
  render();
}

function locate() {
  if (!navigator.geolocation) return toast('Ce navigateur ne donne pas ta position. Saisis une adresse sur la carte.', { type: 'error' });
  toast('Je cherche ta position…');
  navigator.geolocation.getCurrentPosition(
    async ({ coords }) => {
      const position = { lat: coords.latitude, lng: coords.longitude };
      setPosition(position, 'Ma position');
      const address = await api.reverseGeocode(position);
      // Ne pas écraser une adresse saisie entre-temps
      if (address && state.position === position) $('around').value = address;
    },
    (error) => {
      render(); // remet le tri affiché en accord avec l'état
      toast(error.code === 1
        ? 'Position refusée. Tu peux saisir une adresse sur la carte.'
        : 'Position introuvable. Tu peux saisir une adresse sur la carte.', { type: 'error' });
    },
    { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
  );
}

async function searchAround(event) {
  event.preventDefault();
  const query = $('around').value.trim();
  if (!query) {
    state.position = null;
    if (state.sort === 'distance') state.sort = null;
    return render();
  }
  const position = await api.geocodeAddress(query);
  if (position) setPosition(position);
  else toast('Adresse introuvable. Ajoute la ville ou le code postal.', { type: 'error' });
}

/* ===== Écritures (propriétaire) ===== */

/** Un refus d'accès en pleine édition ramène à la lecture, avec un message clair. */
async function write(operation) {
  try {
    return await operation();
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      auth.signOut();
      state.canEdit = false;
      render();
      error.message = 'Ta connexion a expiré. Reconnecte-toi depuis le menu.';
    }
    throw error;
  }
}

function replaceLocal(restaurant) {
  state.restaurants = prepare([restaurant, ...state.restaurants.filter((r) => r.id !== restaurant.id)]);
}

async function saveRestaurant(restaurant) {
  await write(() => api.upsertRestaurant(restaurant, auth.token));
  replaceLocal(restaurant);
}

/** Relit le serveur sans bloquer l'affichage, qui montre déjà le résultat. */
async function refreshSilently() {
  if (await load()) render();
}

function edit(existing, status, series = {}) {
  openEditor(existing, {
    ...series,
    status,
    restaurants: state.restaurants,
    save: saveRestaurant,
    send: (files, onProgress) => sendPhotos(files, auth.token, onProgress),
    onSaved(restaurant, { unplaced }) {
      if (!existing) state.sort = 'recent'; // une adresse ajoutée se voit tout de suite
      const { hash } = window.location;
      if (hash === `#resto-${restaurant.id}`) drawDetail(find(restaurant.id));
      else if (state.view !== 'map' && state.view !== restaurant.status) goTo(restaurant.status);
      render();
      toast(unplaced
        ? `${restaurant.name} est enregistré, mais son adresse est introuvable sur la carte.`
        : `${restaurant.name} est enregistré.`, { type: unplaced ? 'info' : 'success' });
      if (state.queue.length > 0) completeNext();
      else refreshSilently();
    },
  });
}

const GAP_FIELDS = { cuisine: 'type', note: 'unrated', address: 'address', photo: 'photos' };

/** Ouvre la fiche suivante de la file. Fermer le formulaire arrête la série. */
function completeNext() {
  const restaurant = find(state.queue.shift());
  if (restaurant) edit(restaurant, restaurant.status, { remaining: state.queue.length, onSkip: completeNext, focus: GAP_FIELDS[state.filters.gaps[0]] });
  else render();
}

/** Photos choisies depuis la fiche : envoyées puis enregistrées, sans passer par le formulaire. */
async function addPhotos(id, input) {
  const files = [...input.files].slice(0, MAX_PHOTOS - find(id).photos.length);
  const label = input.nextElementSibling.nextElementSibling;
  input.disabled = true;
  const { uploaded, error } = await sendPhotos(files, auth.token, (text) => { label.textContent = text; });
  try {
    if (uploaded.length > 0) {
      const restaurant = find(id); // relu : la fiche a pu changer pendant l'envoi
      await saveRestaurant({ ...restaurant, photos: [...restaurant.photos, ...uploaded] });
      render();
      toast(`${plural(uploaded.length, 'photo ajoutée', 'photos ajoutées')}.`, { type: 'success' });
    }
    if (error) throw error;
  } catch (err) {
    toast(err.message, { type: 'error', duration: 8000 });
  }
  if ($('detail').open && $('detail').dataset.id === id) drawDetail(find(id));
}

async function remove(restaurant) {
  const confirmed = await confirmDialog({
    title: `Supprimer ${restaurant.name} ?`,
    text: 'La fiche, ses notes et ses photos quitteront le carnet.',
    action: 'Supprimer',
  });
  if (!confirmed) return;
  try {
    await write(() => api.deleteRestaurant(restaurant.id, auth.token));
  } catch (error) {
    toast(error.message, { type: 'error', duration: 8000 });
    return;
  }
  state.restaurants = state.restaurants.filter((r) => r.id !== restaurant.id);
  $('detail').close();
  render();
  toast(`${restaurant.name} est supprimé.`, {
    duration: 10000,
    action: {
      label: 'Annuler',
      async onClick() {
        try {
          await saveRestaurant(restaurant);
          render();
          toast(`${restaurant.name} est de retour.`, { type: 'success' });
        } catch (error) {
          toast(error.message, { type: 'error', duration: 8000 });
        }
      },
    },
  });
}

/** Situe les fiches qui ont une adresse sans position. Nominatim : une requête par seconde au plus. */
async function geocodeMissing() {
  const button = $('geocode-btn');
  const targets = state.restaurants.filter((r) => !r.coordinates && r.address);
  button.disabled = true;
  let found = 0;
  try {
    for (const [i, r] of targets.entries()) {
      button.textContent = `Recherche ${i + 1} sur ${targets.length}…`;
      const coordinates = await api.geocodeAddress(r.address);
      if (coordinates) {
        await saveRestaurant({ ...r, coordinates });
        found++;
      }
      if (i < targets.length - 1) await new Promise((resolve) => setTimeout(resolve, 1100));
    }
    toast(`${plural(found, 'adresse située', 'adresses situées')} sur ${targets.length}.`, { type: found ? 'success' : 'info' });
  } catch (error) {
    toast(error.message, { type: 'error', duration: 8000 });
  } finally {
    button.disabled = false;
    button.textContent = 'Situer les adresses manquantes';
    render();
  }
}

/* ===== Menu ===== */

/** Sombre par défaut. Le bouton montre l'autre thème, celui qu'il active. */
function setTheme(theme) {
  const light = theme === 'light';
  window.applyTheme(theme);
  const label = light ? 'Passer en sombre' : 'Passer en clair';
  $('theme-btn').setAttribute('aria-label', label);
  $('theme-btn').title = label;
  $('theme-btn').querySelector('use').setAttribute('href', `icons/lucide.svg#${light ? 'moon' : 'sun'}`);
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === 'light' ? 'dark' : 'light';
  setTheme(next);
  localStorage.setItem('theme', next);
}

function exportData() {
  // « confirmReplace » : le fichier se renvoie tel quel à /api/save-restaurants
  const { tested, wishlist, cuisineTypes } = state.raw;
  const payload = { exportedAt: new Date().toISOString(), confirmReplace: true, tested, wishlist, cuisineTypes };
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  link.download = `restos-${today()}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
  toast(`Sauvegarde de ${plural(tested.length + wishlist.length, 'adresse')} téléchargée.`, { type: 'success' });
}

const MENU = {
  about: () => $('about').showModal(),
  async refresh() {
    const ok = await load();
    render();
    toast(ok ? 'Le carnet est à jour.' : 'Le serveur est injoignable.', { type: ok ? 'success' : 'error' });
  },
  async export() {
    // Une sauvegarde doit partir du serveur, pas d'une copie locale périmée
    if (await load()) { render(); exportData(); } else toast('Le serveur est injoignable : sauvegarde impossible pour le moment.', { type: 'error' });
  },
  import: openImport,
  login: () => $('login').showModal(),
  logout() {
    auth.signOut();
    state.canEdit = false;
    render();
    toast('Tu es déconnecté.');
  },
};

const withoutPhoto = () => state.restaurants.filter((r) => r.photos.length === 0);

function openImport() {
  const count = withoutPhoto().length;
  $('import-intro').textContent = count > 0
    ? `Une photo sera copiée pour ${plural(count, 'resto')} sans photo, avec le nom de son auteur. Elle reste ensuite dans le carnet.`
    : 'Tous les restos ont déjà une photo.';
  $('import-submit').disabled = count === 0;
  $('import-status').hidden = true;
  $('import-error').hidden = true;
  $('import').showModal();
}

/** Fermer la fenêtre arrête la copie ; la relancer reprend les restos encore sans photo. */
async function runImport(event) {
  event.preventDefault();
  const list = withoutPhoto();
  const key = $('import-key').value.trim();
  const status = $('import-status');
  const progress = (done) => { status.textContent = `${done} sur ${list.length}…`; };
  $('import-error').hidden = true;
  $('import-submit').disabled = true;
  status.hidden = false;
  progress(0);
  const { added, without, failed, error } = await importPhotos(
    list,
    async (id) => (await api.importPhoto(id, key, auth.token)).photo,
    {
      onPhoto: (id, photo) => { replaceLocal({ ...find(id), photos: [photo] }); },
      onProgress: progress,
      isStopped: () => !$('import').open,
    },
  );
  render();
  refreshSilently();
  const summary = [
    (added > 0 || !error) && `${plural(added, 'photo ajoutée', 'photos ajoutées')}.`,
    without.length > 0 && `Sans photo chez Google : ${without.join(', ')}.`,
    failed.length > 0 && `À réessayer : ${failed.join(', ')}.`,
  ].filter(Boolean).join(' ');
  $('import-submit').disabled = withoutPhoto().length === 0;
  if (!$('import').open) return toast(summary, { type: 'success' });
  status.textContent = summary;
  status.hidden = summary === '';
  if (error) {
    $('import-error').textContent = error.message;
    $('import-error').hidden = false;
  } else if (failed.length === 0) {
    $('import-key').value = '';
  }
}

async function signIn(event) {
  event.preventDefault();
  const button = $('login-submit');
  $('login-error').hidden = true;
  button.disabled = true;
  try {
    await auth.signIn($('login-token').value.trim(), $('login-remember').checked);
    state.canEdit = true;
    $('login-token').value = '';
    $('login').close();
    render();
    toast('Tu peux modifier le carnet.', { type: 'success' });
  } catch (error) {
    $('login-error').textContent = error.message;
    $('login-error').hidden = false;
  } finally {
    button.disabled = false;
  }
}

/* ===== Fiche ===== */

async function share(restaurant) {
  const url = `${window.location.origin}${window.location.pathname}#resto-${restaurant.id}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    await navigator.share({ title: restaurant.name, url }).catch(() => {}); // partage annulé
    return;
  }
  try {
    await navigator.clipboard.writeText(url);
    toast('Lien copié.', { type: 'success' });
  } catch {
    toast(url, { duration: 10000 });
  }
}

const DETAIL_ACTIONS = {
  about: () => $('about').showModal(),
  map(r) {
    pendingFocus = r.id;
    state.filters = emptyFilters();
    $('search').value = '';
    if (state.view === 'map') { $('detail').close(); render(); } else goTo('map');
  },
  share,
  edit: (r) => edit(r, r.status),
  tested: (r) => edit(r, 'tested'),
  delete: remove,
};

/* ===== Filtres ===== */

function setFilter(field, value) {
  if (field === 'minRating') state.filters.minRating = state.filters.minRating === Number(value) ? null : Number(value);
  else state.filters[field] = toggleValue(state.filters[field], value);
  render();
}

function clearFilters() {
  state.filters = emptyFilters();
  $('search').value = '';
  render();
}

function drawFilterPanel() {
  const { pool, filters, list } = visible();
  $('filters-form').innerHTML = String(filterForm(filters, pool, state));
  $('filters-apply').textContent = `Voir ${plural(list.length, 'adresse')}`;
}

/* ===== Branchements (une seule fois, par délégation) ===== */

function setup() {
  setupDialogs();
  window.addEventListener('hashchange', route);

  $('skip-link').addEventListener('click', (e) => { e.preventDefault(); $('contenu').focus(); });
  $('search').addEventListener('input', (e) => { state.filters.query = e.target.value; render(); });
  $('sort').addEventListener('change', (e) => {
    if (e.target.value === 'distance' && !state.position) return locate();
    state.sort = e.target.value;
    render();
  });

  $('chips').addEventListener('click', (e) => {
    const button = e.target.closest('button');
    if (!button) return;
    setFilter(button.dataset.field, button.dataset.value);
    $('filters-btn').focus(); // la pastille a disparu avec son filtre
  });
  $('filters-btn').addEventListener('click', () => { drawFilterPanel(); $('filters').showModal(); });
  $('complete-btn').addEventListener('click', () => { state.queue = visible().list.map((r) => r.id); completeNext(); });

  $('filters-form').addEventListener('change', (e) => {
    const { name, value } = e.target;
    setFilter(name, value);
    drawFilterPanel();
    $('filters-form').querySelector(`[name="${name}"][value="${CSS.escape(value)}"]`)?.focus();
  });
  $('filters-clear').addEventListener('click', () => { clearFilters(); drawFilterPanel(); });

  $('grid').addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'clear') clearFilters();
    else if (action === 'add') edit(null, state.view);
    else if (action === 'retry') start();
  });

  $('detail').addEventListener('close', leaveDetail);
  $('detail').addEventListener('change', (e) => {
    if ('upload' in e.target.dataset && e.target.files.length > 0) addPhotos($('detail').dataset.id, e.target);
  });
  $('detail').addEventListener('click', (e) => {
    const slide = e.target.closest('[data-slide]');
    if (slide) {
      const slides = $('detail').querySelector('.slides');
      slides.scrollTo({ left: slides.clientWidth * Number(slide.dataset.slide) });
      return;
    }
    const action = e.target.closest('[data-action]')?.dataset.action;
    const restaurant = find($('detail').dataset.id);
    if (action && restaurant) DETAIL_ACTIONS[action](restaurant);
  });

  $('editor').addEventListener('close', () => { if (!$('editor').open) state.queue = []; });

  $('add-btn').addEventListener('click', () => edit(null, state.view === 'wishlist' ? 'wishlist' : 'tested'));
  $('theme-btn').addEventListener('click', toggleTheme);
  $('menu-btn').addEventListener('click', () => $('menu').showModal());
  $('menu').addEventListener('click', (e) => {
    const action = e.target.closest('[data-menu]')?.dataset.menu;
    if (!action) return;
    $('menu').close();
    MENU[action]();
  });
  $('login-form').addEventListener('submit', signIn);
  $('import-form').addEventListener('submit', runImport);

  $('locate-btn').addEventListener('click', locate);
  $('around-form').addEventListener('submit', searchAround);
  $('geocode-btn').addEventListener('click', geocodeMissing);
  $('near').addEventListener('click', (e) => {
    const id = e.target.closest('[data-focus]')?.dataset.focus;
    if (!id) return;
    map.focus(id);
    $('map').scrollIntoView({ block: 'nearest' });
  });

  // Photo introuvable : on la retire, et la galerie avec s'il n'en reste aucune.
  // En phase de capture, car l'événement error ne remonte pas.
  document.addEventListener('error', (e) => {
    if (!(e.target instanceof HTMLImageElement) || e.target.closest('.leaflet-container')) return;
    const tile = e.target.closest('.card');
    tile?.classList.remove('has-photo');
    const gallery = e.target.closest('.gallery');
    (e.target.closest('.slides figure, .thumbs button') || e.target).remove();
    if (gallery && !gallery.querySelector('.slides img')) gallery.remove();
  }, true);
}

async function start() {
  state.error = null;
  render();
  await load();
  render();
  route();
}

setup();
setTheme(document.documentElement.dataset.theme);
state.view = VIEWS[window.location.hash] || 'tested';
openedFromApp = !window.location.hash.startsWith('#resto-');
loadCache();
if (state.restaurants) route();
start();
auth.restore().then((ok) => {
  if (!ok) return;
  state.canEdit = true;
  render();
  if ($('detail').open) drawDetail(find($('detail').dataset.id));
});
