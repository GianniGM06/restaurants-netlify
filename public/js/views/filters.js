/* Filtres actifs et panneau complet. Les deux sont redessinés à
   partir de l'état : aucun risque de décalage entre l'affichage et le filtre. */

import { html, icon } from '../html.js';
import { facet } from '../filters.js';
import { UNCLASSIFIED } from '../model.js';
import { formatArea, formatNote } from '../format.js';

const PRICES = ['€', '€€', '€€€', '€€€€'];
const MIN_RATINGS = [3, 4, 4.5];
const noteLabel = (n) => `${Number.isInteger(n) ? n : formatNote(n)} et plus`;

/** Le bouton du panneau, puis les seuls filtres actifs : un appui les retire. */
export function quickChips(filters, view) {
  const chip = (field, value, label) => html`<button type="button" class="chip on" data-field="${field}" data-value="${value}" aria-label="Retirer le filtre ${label}">${label}${icon('x')}</button>`;
  return html`
    <button type="button" class="chip" data-open="filters">${icon('sliders-horizontal')}Filtres</button>
    ${view !== 'wishlist' && filters.minRating && chip('minRating', filters.minRating, noteLabel(filters.minRating))}
    ${filters.prices.map((p) => chip('prices', p, p))}
    ${filters.cuisines.map((c) => chip('cuisines', c, c))}
    ${filters.locations.map((l) => chip('locations', l, formatArea(l)))}`;
}

export function filterForm(filters, restaurants, { view }) {
  const option = (field, value, label, on, count) => html`<label class="chip"><input type="checkbox" name="${field}" value="${value}"${on && html` checked`}>${label}${count && html` <small>${count}</small>`}</label>`;
  const group = (title, options) => html`<fieldset><legend>${title}</legend><div class="wrap">${options}</div></fieldset>`;
  const facetGroup = (title, field, options, label = (v) => v) => options.length > 0
    && group(title, options.map(({ value, count }) => option(field, value, label(value), filters[field].includes(value), count)));
  // Les fiches sans cuisine ferment la marche ; les lieux suivent l'ordre des arrondissements
  const cuisines = facet(restaurants, 'cuisine').sort((a, b) => (a.value === UNCLASSIFIED) - (b.value === UNCLASSIFIED));
  const areas = facet(restaurants, 'area').sort((a, b) => a.value.localeCompare(b.value, 'fr', { numeric: true }));
  return html`
    ${view !== 'wishlist' && group('Note', MIN_RATINGS.map((n) => option('minRating', n, noteLabel(n), filters.minRating === n)))}
    ${group('Prix', PRICES.map((p) => option('prices', p, p, filters.prices.includes(p))))}
    ${facetGroup('Cuisine', 'cuisines', cuisines)}
    ${facetGroup('Lieu', 'locations', areas, formatArea)}`;
}
