/* Pastilles de filtre rapide et panneau complet. Les deux sont redessinés à
   partir de l'état : aucun risque de décalage entre l'affichage et le filtre. */

import { html, icon } from '../html.js';
import { countActiveFilters, facet } from '../filters.js';
import { UNCLASSIFIED } from '../model.js';
import { formatNote } from '../format.js';

const PRICES = ['€', '€€', '€€€', '€€€€'];
const MIN_RATINGS = [3, 4, 4.5];
const noteLabel = (n) => `${Number.isInteger(n) ? n : formatNote(n)} et plus`;

export function quickChips(filters, restaurants, { near, view }) {
  const active = countActiveFilters(filters);
  const top = (field, count) => facet(restaurants, field).map((f) => f.value).filter((v) => v !== UNCLASSIFIED).slice(0, count);
  const cuisines = [...new Set([...filters.cuisines, ...top('cuisine', 5)])];
  const areas = [...new Set([...filters.locations, ...top('area', 6)])];
  const chip = (field, value, label, on) => html`<button type="button" class="chip" data-field="${field}" data-value="${value}" aria-pressed="${String(on)}">${label}</button>`;
  return html`
    <button type="button" class="chip strong" data-open="filters">${icon('sliders-horizontal')}Filtres${active > 0 && html` <b>${active}</b>`}</button>
    <button type="button" class="chip strong" data-near aria-pressed="${String(near)}">${icon('locate-fixed')}Près de moi</button>
    ${view !== 'wishlist' && filters.minRating && chip('minRating', filters.minRating, noteLabel(filters.minRating), true)}
    ${filters.prices.map((p) => chip('prices', p, p, true))}
    ${cuisines.map((c) => chip('cuisines', c, c, filters.cuisines.includes(c)))}
    ${areas.map((a) => chip('locations', a, a, filters.locations.includes(a)))}`;
}

export function filterForm(filters, restaurants, { view }) {
  const option = (field, value, label, on, count) => html`<label class="chip"><input type="checkbox" name="${field}" value="${value}"${on && html` checked`}>${label}${count && html` <small>${count}</small>`}</label>`;
  const group = (title, options) => html`<fieldset><legend>${title}</legend><div class="wrap">${options}</div></fieldset>`;
  const facetGroup = (title, field, key) => {
    const options = facet(restaurants, key);
    return options.length > 0 && group(title, options.map(({ value, count }) => option(field, value, value, filters[field].includes(value), count)));
  };
  return html`
    ${view !== 'wishlist' && group('Note', MIN_RATINGS.map((n) => option('minRating', n, noteLabel(n), filters.minRating === n)))}
    ${group('Prix', PRICES.map((p) => option('prices', p, p, filters.prices.includes(p))))}
    ${facetGroup('Cuisine', 'cuisines', 'cuisine')}
    ${facetGroup('Lieu', 'locations', 'area')}`;
}
