/* Photos Google Maps des fiches qui n'ont pas les leurs. Chaque photo compte
   dans un quota : elle n'est demandée que pour une tuile restée à l'écran, une
   seule fois par visite, et jamais gardée d'une visite à l'autre. */

import { fetchPlacePhoto } from './api.js';
import { isSafeHttpUrl } from './html.js';

export const LOADING = 'loading';
const DWELL_MS = 250; // une tuile survolée en défilant ne coûte rien

export class PlacePhotos {
  enabled = false; // annoncé par l'API quand la clé est en place
  #found = new Map(); // id -> photo, ou null si l'adresse n'en a pas
  #pending = new Map();
  #timers = new Map();
  #observer = null;
  #onLoad;

  /** @param {(id: string|null) => void} onLoad fiche à redessiner, null si toutes (quota atteint) */
  constructor(onLoad) { this.#onLoad = onLoad; }

  /** Couverture d'une fiche : ses photos d'abord, Google à défaut. */
  cover(r) {
    if (r.photos.length > 0) return r.photos[0];
    if (this.#found.has(r.id)) return this.#found.get(r.id);
    return this.enabled ? LOADING : null;
  }

  load(id) {
    if (!this.enabled || this.#found.has(id) || this.#pending.has(id)) return;
    this.#pending.set(id, fetchPlacePhoto(id).then(
      ({ url, credit }) => {
        this.#found.set(id, isSafeHttpUrl(url) ? { url, credit, google: true } : null);
        this.#onLoad(id);
      },
      ({ status }) => {
        if (status === 429 || status === 503) {
          // Plus de photos aujourd'hui : le carnet reprend sa forme compacte
          if (!this.enabled) return;
          this.enabled = false;
          this.#onLoad(null);
        } else {
          this.#found.set(id, null);
          this.#onLoad(id);
        }
      },
    ).finally(() => this.#pending.delete(id)));
  }

  /** Une image reçue mais illisible : la fiche repasse sans photo. */
  drop(id) { this.#found.set(id, null); }

  /** Surveille les tuiles sans photo de la liste qui vient d'être dessinée. */
  watch(root) {
    this.#observer?.disconnect();
    this.#timers.forEach(clearTimeout);
    this.#timers.clear();
    if (!this.enabled) return;
    this.#observer = new IntersectionObserver((entries) => {
      for (const { target, isIntersecting } of entries) {
        const { id } = target.dataset;
        clearTimeout(this.#timers.get(id));
        if (isIntersecting) this.#timers.set(id, setTimeout(() => this.load(id), DWELL_MS));
      }
    });
    root.querySelectorAll('[data-load]').forEach((el) => this.#observer.observe(el));
  }
}
