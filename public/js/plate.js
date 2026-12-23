/* L'assiette : la signature visuelle du carnet. Chaque adresse a la sienne,
   toujours la même (motif tiré de son identifiant, nappe de sa cuisine).
   La note est servie dedans ; une adresse à essayer a l'assiette vide. */

import { html } from './html.js';
import { formatNote } from './format.js';
import { UNCLASSIFIED } from './model.js';

export function hash(value) {
  let h = 5381;
  for (const char of String(value)) h = ((h << 5) + h + char.codePointAt(0)) | 0;
  // Mélange final : deux identifiants voisins doivent donner deux motifs différents
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  return (h ^ (h >>> 12)) >>> 0;
}

/** Classes CSS de la nappe : couleur selon la cuisine, ou selon l'adresse si elle n'est pas classée. */
export const clothClass = (r) => `cloth c${hash(r.cuisine === UNCLASSIFIED ? r.id : r.cuisine) % 6} p${hash(r.id) % 3}`;

const RIMS = [
  html`<circle cx="60" cy="60" r="50" stroke-width="2.5"/>`,
  html`<circle cx="60" cy="60" r="49" stroke-width="8"/>`,
  html`<circle cx="60" cy="60" r="49" stroke-width="5.5" stroke-linecap="round" stroke-dasharray="0 10.264"/>`,
  html`<circle cx="60" cy="60" r="49" stroke-width="9" stroke-dasharray="2.4 7.864"/>`,
  html`<circle cx="60" cy="60" r="52" stroke-width="1.8"/><circle cx="60" cy="60" r="46" stroke-width="1.8"/>`,
  html`<circle cx="60" cy="60" r="51" stroke-width="4"/><circle cx="60" cy="60" r="44" stroke-width="3" stroke-linecap="round" stroke-dasharray="0 9.215"/>`,
];

/** SVG décoratif : la note est toujours écrite aussi en texte à côté. */
export function plate(r, rating) {
  return html`<svg class="plate" viewBox="0 0 120 124" aria-hidden="true">
    <circle class="plate-shadow" cx="60" cy="64" r="57"/>
    <circle class="plate-body" cx="60" cy="60" r="57"/>
    <g fill="none" stroke="currentColor">${RIMS[hash(r.id) % RIMS.length]}</g>
    <circle class="plate-well" cx="60" cy="60" r="38"/>
    ${rating === null
      ? html`<g class="plate-cutlery" fill="none" stroke="currentColor" transform="translate(39 39) scale(1.75)"><use href="icons/lucide.svg#utensils" width="24" height="24"/></g>`
      : html`<text x="60" y="60" text-anchor="middle" dominant-baseline="central" fill="currentColor">${formatNote(rating)}</text>`}
  </svg>`;
}
