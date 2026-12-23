/* Point d'entrée : état, navigation par l'adresse (#testes, #envies, #carte,
   #resto-<id>) et branchement des vues. */

import * as api from './api.js';
import { auth } from './auth.js';
import { applyFilters, countActiveFilters, emptyFilters, hasActiveFilters, sortRestaurants, toggleValue } from './filters.js';
import { fromApi, prepare } from './model.js';
import { plural, today } from './format.js';
import { toast } from './toast.js';
import { setupDialogs, confirmDialog } from './dialogs.js';
import { card, elsewhere, emptyState, errorState, skeleton } from './views/list.js';
import { detailContent } from './views/detail.js';
import { filterForm, quickChips } from './views/filters.js';
import { openEditor } from './views/editor.js';
import { favoritesList } from './views/favorites.js';
import { openTop, topSection } from './views/top.js';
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
  signedIn: false,
  fresh: false, // le serveur a répondu au moins une fois : avant, l'écran peut dater
  get canEdit() { return this.signedIn && this.fresh; },
  error: null,
};
const map = new MapView();
/** Coups de cœur touchés mais pas encore confirmés par le serveur : id -> Map(clé -> posé ou non). */
const pending = new Map();
let writes = 0; // écritures terminées, pour repérer une lecture partie avant l'une d'elles
let pendingFocus = null; // adresse à montrer dès que la carte est prête

/* ===== Données ===== */

function setData(json) {
  state.raw = json;
  state.restaurants = fromApi(json).map((r) => ({ ...r, favorites: withPending(r.id, r.favorites) }));
  state.error = null;
}

async function load() {
  try {
    const before = writes;
    const json = await api.fetchRestaurants();
    if (writes !== before) return load(); // lu avant une écriture : déjà périmé
    setData(json);
    state.fresh = true;
    $('notice').hidden = true;
    remember();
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

/** Garde le carnet affiché pour la prochaine ouverture, changements compris. */
function remember() {
  const only = (status) => state.restaurants.filter((r) => r.status === status);
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ ...state.raw, tested: only('tested'), wishlist: only('wishlist') }));
  } catch { /* stockage plein ou bloqué */ }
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

/** Tri en cours : les testés s'ouvrent sur le top et les coups de cœur, une envie n'en a pas. */
function currentSort() {
  const sort = state.sort || (state.view === 'tested' ? 'loved' : 'recent');
  return sort === 'loved' && state.view === 'wishlist' ? 'recent' : sort;
}

/** Fiches de la vue en cours. Les coups de cœur n'ont pas de sens pour les envies. */
function visible() {
  const wish = state.view === 'wishlist';
  const pool = state.view === 'map' ? state.restaurants : state.restaurants.filter((r) => r.status === state.view);
  const filters = wish ? { ...state.filters, favorites: [] } : state.filters;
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
  $('menu-login').hidden = state.signedIn;
  $('menu-logout').hidden = !state.signedIn;
  $('logout-label').textContent = `Se déconnecter (${auth.login})`;

  const ready = restaurants !== null;
  $('toolbar').hidden = !ready;
  $('grid').hidden = view === 'map' && ready;
  $('top').hidden = true;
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
  $('sort').querySelector('[value="loved"]').disabled = view === 'wishlist';
  $('complete-btn').hidden = !state.canEdit || filters.gaps.length === 0 || list.length === 0;
  $('complete-btn').textContent = `Compléter ${plural(list.length, 'fiche')} à la suite`;
  $('count').innerHTML = view === 'map' ? String(mapKey(list)) : plural(list.length, 'adresse');
  if (view === 'map') renderMap(list);
  else {
    // Le top passe devant dans l'affichage habituel ; un tri ou un filtre mélange tout
    const showTop = view === 'tested' && currentSort() === 'loved' && !hasActiveFilters(filters) && list.length > 0;
    const top = showTop ? list.filter((r) => r.rank) : [];
    const rest = list.filter((r) => !top.includes(r));
    $('top').hidden = !showTop;
    $('top').innerHTML = String(topSection(top, { canEdit: state.canEdit, noFavorites: pool.every((r) => r.favorites.length === 0), others: rest.length > 0 }) || '');
    $('grid').innerHTML = list.length > 0
      ? rest.map((r) => card(r, state.position)).join('')
      : String(emptyState({ view, filtered: hasActiveFilters(filters), query: active === 0 && filters.query.trim(), canEdit: state.canEdit }));
    $('grid').insertAdjacentHTML('beforeend', String(elsewhere(view, otherMatches(view)) || ''));
  }
}

/** Une recherche ne porte que sur l'onglet ouvert : combien de résultats dans l'autre ? */
function otherMatches(view) {
  if (!hasActiveFilters({ ...state.filters, favorites: [], gaps: [] })) return 0;
  const other = view === 'tested' ? 'wishlist' : 'tested';
  const filters = other === 'wishlist' ? { ...state.filters, favorites: [] } : state.filters;
  return applyFilters(state.restaurants.filter((r) => r.status === other), filters).length;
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

let settled = false; // le premier chargement est terminé, réussi ou non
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
    } else focusTile();
    return;
  }
  if (!state.restaurants) return; // reprise après le chargement
  const restaurant = find(id);
  if (!restaurant) {
    if (!settled) return; // la copie gardée sur l'appareil peut dater : attendre le serveur
    if (dialog.open) dialog.close();
    if (!state.fresh) { // l'adresse reste en place : recharger avec du réseau l'ouvrira
      toast('Ce resto n\'est pas dans la copie gardée sur ton appareil. Recharge la page avec du réseau.', { duration: 8000 });
      return;
    }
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
  // L'entrée d'arrivée n'a rien du carnet derrière elle, même si on y revient plus tard
  if (openedFromApp && !history.state?.arrival) history.back();
  else {
    history.replaceState(null, '', HASHES[state.view]);
    openedFromApp = true;
    focusTile();
  }
}

/** Fiche fermée : le focus revient à sa tuile, même si la liste a été redessinée entre-temps. */
function focusTile() {
  if (document.activeElement !== document.body) return;
  $('contenu').querySelector(`a[href="#resto-${$('detail').dataset.id}"]`)?.focus({ preventScroll: true });
}

function goTo(view) {
  window.location.hash = HASHES[view];
}

/* ===== Position ===== */

function setPosition(position, label) {
  $('map-view').classList.add('located');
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
    $('map-view').classList.remove('located');
    if (state.sort === 'distance') state.sort = null;
    return render();
  }
  const position = await api.geocodeAddress(query, { nearParis: true });
  if (position) setPosition(position);
  else toast('Adresse introuvable. Ajoute la ville ou le code postal.', { type: 'error' });
}

/** « bastille » ne trouve aucun nom : la recherche devient un lieu, et la liste se trie autour. */
async function aroundQuery(button) {
  const query = state.filters.query.trim();
  button.disabled = true;
  const position = await api.geocodeAddress(query, { nearParis: true });
  button.disabled = false;
  if (state.filters.query.trim() !== query) return;
  if (!position) return toast('Je ne trouve pas ce lieu. Essaie avec une rue ou une station.', { type: 'error' });
  state.filters = { ...state.filters, query: '' };
  $('search').value = '';
  setPosition(position, query);
  toast(`Les plus proches de « ${query} » d'abord.`);
}

/* ===== Écritures (propriétaire) ===== */

/** Un refus d'accès en pleine édition ramène à la lecture, avec un message clair. */
async function write(operation) {
  try {
    const result = await operation();
    writes++;
    return result;
  } catch (error) {
    if (error.status === 401 || error.status === 403) {
      auth.signOut();
      state.signedIn = false;
      render();
      error.message = 'Ta connexion a expiré. Reconnecte-toi, puis recommence.';
      if ($('detail').open) drawDetail(find($('detail').dataset.id)); // sans les boutons d'édition
      if (!$('login').open) $('login').showModal(); // par-dessus la fenêtre en cours, qui garde sa saisie
    }
    throw error;
  }
}

const uploadPhoto = (jpeg) => write(() => api.uploadPhoto(jpeg, auth.token));

function replaceLocal(restaurant) {
  state.restaurants = prepare([restaurant, ...state.restaurants.filter((r) => r.id !== restaurant.id)]);
  remember();
}

/** Enregistre une partie de fiche (photos, position) sans renvoyer ses coups de cœur, qui ont pu changer entre-temps. */
async function savePart(id, part) {
  const { favorites, ...restaurant } = { ...find(id), ...part };
  await write(() => api.upsertRestaurant(restaurant, auth.token));
  replaceLocal({ ...find(id), ...part });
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
    send: (files, onProgress) => sendPhotos(files, uploadPhoto, onProgress),
    expand: async (link) => (await write(() => api.expandMapsLink(link, auth.token))).link,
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

const GAP_FIELDS = { cuisine: 'type', address: 'address', photo: 'photos' };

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
  const { uploaded, error } = await sendPhotos(files, uploadPhoto, (text) => { label.textContent = text; });
  try {
    if (uploaded.length > 0) {
      await savePart(id, { photos: [...find(id).photos, ...uploaded] });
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
    text: 'La fiche, son commentaire et ses photos quitteront le carnet.',
    action: 'Supprimer',
  });
  if (!confirmed) return;
  try {
    await write(() => api.deleteRestaurant(restaurant.id, auth.token));
  } catch (error) {
    toast(error.message, { type: 'error', duration: 8000 });
    return;
  }
  const topBefore = topIds();
  state.restaurants = prepare(state.restaurants.filter((r) => r.id !== restaurant.id));
  remember();
  $('detail').close();
  render();
  toast(`${restaurant.name} est supprimé.`, {
    duration: 10000,
    action: {
      label: 'Annuler',
      async onClick() {
        try {
          await saveRestaurant({ ...restaurant, topRank: null });
          if (restaurant.rank) await saveTop(topBefore, topIds());
          render();
          toast(`${restaurant.name} est de retour.`, { type: 'success' });
        } catch (error) {
          toast(error.message, { type: 'error', duration: 8000 });
        }
      },
    },
  });
}

/** Coups de cœur du serveur, plus ceux qui viennent d'être touchés. */
function withPending(id, favorites) {
  return [...(pending.get(id) || [])].reduce(
    (list, [key, on]) => (list.includes(key) === on ? list : toggleValue(list, key)), favorites);
}

/** Pose ou retire un coup de cœur. L'écran répond tout de suite ; les appuis rapprochés partent l'un après l'autre. */
async function toggleFavorite(id, key) {
  let saved = find(id).favorites;
  const sending = pending.has(id);
  const changes = pending.get(id) || new Map();
  pending.set(id, changes.set(key, !saved.includes(key)));
  showFavorites(id, withPending(id, saved));
  if (sending) return; // la boucle en cours enverra ce changement
  try {
    while (changes.size > 0) {
      const [aspect, on] = changes.entries().next().value;
      saved = (await write(() => api.saveFavorite(id, aspect, on, auth.token))).favorites;
      if (changes.get(aspect) === on) changes.delete(aspect);
      showFavorites(id, withPending(id, saved));
    }
  } catch (error) {
    changes.clear();
    showFavorites(id, saved);
    // Connexion expirée : la fiche n'a plus de boutons à remettre en place, on la redessine
    if (!state.canEdit && $('detail').open && $('detail').dataset.id === id) drawDetail(find(id));
    toast(`Coup de cœur pas enregistré. ${error.message}`, { type: 'error', duration: 8000 });
  } finally {
    pending.delete(id);
    remember();
  }
}

/** Met à jour la fiche et ses boutons en place : le focus et le défilement ne bougent pas. */
function showFavorites(id, favorites) {
  state.restaurants = state.restaurants.map((r) => (r.id === id ? { ...r, favorites } : r));
  document.querySelectorAll(`[data-favorite][data-id="${id}"]`).forEach((button) => {
    button.setAttribute('aria-pressed', String(favorites.includes(button.dataset.favorite)));
  });
  render();
}

function openFavorites() {
  $('favorites-list').innerHTML = String(favoritesList(state.restaurants.filter((r) => r.status === 'tested')));
  $('favorites').showModal();
  $('favorites').scrollTop = 0;
}

const topIds = () => state.restaurants.filter((r) => r.rank).sort((a, b) => a.rank - b.rank).map((r) => r.id);

/** `before` : le top d'avant. Le serveur refuse si un autre écran l'a changé, et la liste se remet à jour. */
async function saveTop(ids, before) {
  try {
    await write(() => api.saveTop(ids, before, auth.token));
  } catch (error) {
    if (error.status === 409) refreshSilently();
    throw error;
  }
  state.restaurants = prepare(state.restaurants.map((r) => ({ ...r, topRank: ids.indexOf(r.id) + 1 || null })));
  remember();
}

function editTop(add) {
  const before = topIds();
  openTop(state.restaurants.filter((r) => r.status === 'tested'), {
    add,
    save: (ids) => saveTop(ids, before),
    onSaved() {
      render();
      if ($('detail').open) drawDetail(find($('detail').dataset.id));
      toast('Ton top 5 est enregistré.', { type: 'success' });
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
        await savePart(r.id, { coordinates });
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
  $('theme-btn').querySelector('use').setAttribute('href', `/icons/lucide.svg#${light ? 'moon' : 'sun'}`);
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
  top: () => editTop(),
  favorites: openFavorites,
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
    state.signedIn = false;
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
    state.signedIn = true;
    if (!state.fresh) await load();
    $('login-token').value = '';
    $('login').close();
    render();
    if ($('detail').open) drawDetail(find($('detail').dataset.id));
    for (const id of ['editor-error', 'top-error']) if ($(id)) $(id).hidden = true; // « connexion expirée » n'est plus vrai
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
  const url = `${window.location.origin}/r/${restaurant.id}`; // montre le resto dans la messagerie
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
  top: (r) => editTop(r.id),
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
  state.filters[field] = toggleValue(state.filters[field], value);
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

  $('top').addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action) MENU[action]();
  });
  document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-favorite]');
    if (button && state.canEdit) toggleFavorite(button.dataset.id, button.dataset.favorite);
  });
  $('grid').addEventListener('click', (e) => {
    const action = e.target.closest('[data-action]')?.dataset.action;
    if (action === 'clear') clearFilters();
    else if (action === 'around') aroundQuery(e.target.closest('button'));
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
    // La version réduite manque : l'original d'abord
    const { full } = e.target.dataset;
    if (full && e.target.getAttribute('src') !== full) { e.target.src = full; return; }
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
  settled = true;
  render();
  route();
}

// /r/<id> est l'adresse à partager ; dans l'appli, une fiche s'ouvre par #resto-<id>
const shared = window.location.pathname.match(/^\/r\/(\d+)$/)?.[1];
if (shared) history.replaceState(null, '', `/#resto-${shared}`);

setup();
setTheme(document.documentElement.dataset.theme);
state.view = VIEWS[window.location.hash] || 'tested';
openedFromApp = !window.location.hash.startsWith('#resto-');
if (!openedFromApp) history.replaceState({ arrival: true }, '');
loadCache();
if (state.restaurants) route();
start();
auth.restore().then((ok) => {
  if (!ok && auth.expired) toast('Ta connexion a expiré. Reconnecte-toi depuis le menu pour modifier le carnet.', { duration: 8000 });
  if (!ok) return;
  state.signedIn = true;
  render();
  if (state.canEdit && $('detail').open) drawDetail(find($('detail').dataset.id));
});
