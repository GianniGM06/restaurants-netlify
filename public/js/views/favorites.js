/* Tous les restos testés sur une page, pour poser les coups de cœur à la suite. */

import { html } from '../html.js';
import { favoriteToggles } from '../favorites.js';
import { metaLine } from './list.js';

export function favoritesList(tested) {
  return html`${[...tested]
    .sort((a, b) => a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }))
    .map((r) => html`<li><h3>${r.name}</h3><p class="meta">${metaLine(r)}</p>${favoriteToggles(r)}</li>`)}`;
}
