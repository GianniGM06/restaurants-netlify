/* Filtres actifs et panneau complet. Les deux sont redessinés à
   partir de l'état : aucun risque de décalage entre l'affichage et le filtre. */

import { html, icon } from '../html.js';
import { facet } from '../filters.js';
import { GAPS, UNCLASSIFIED } from '../model.js';
import { formatArea } from '../format.js';
import { ASPECTS } from '../favorites.js';

const PRICES = ['€', '€€', '€€€', '€€€€'];

/** Les seuls filtres actifs : un appui les retire. */
export function quickChips(filters, view) {
  const chip = (field, value, label) => html`<button type="button" class="chip on" data-field="${field}" data-value="${value}" aria-label="Retirer le filtre ${label}">${label}${icon('x')}</button>`;
  return html`
    ${view !== 'wishlist' && ASPECTS.filter(({ key }) => filters.favorites?.includes(key)).map(({ key, label }) => chip('favorites', key, label))}
    ${filters.prices.map((p) => chip('prices', p, p))}
    ${filters.cuisines.map((c) => chip('cuisines', c, c))}
    ${filters.locations.map((l) => chip('locations', l, formatArea(l)))}
    ${GAPS.filter(({ key }) => filters.gaps?.includes(key)).map(({ key, label }) => chip('gaps', key, label))}`;
}

export function filterForm(filters, restaurants, { view, canEdit }) {
  const option = (field, value, label, on, count) => html`<label class="chip"><input type="checkbox" name="${field}" value="${value}"${on && html` checked`}>${label}${count && html` <small>${count}</small>`}</label>`;
  const group = (title, options) => html`<fieldset><legend>${title}</legend><div class="wrap">${options}</div></fieldset>`;
  const facetGroup = (title, field, options, label = (v) => v) => options.length > 0
    && group(title, options.map(({ value, count }) => option(field, value, label(value), filters[field].includes(value), count)));
  // « À classer » n'apprend rien au lecteur ; les quartiers suivent l'ordre des arrondissements
  const loved = ASPECTS.map(({ key, label }) => ({ key, label, count: restaurants.filter((r) => r.favorites?.includes(key)).length })).filter(({ count }) => count > 0);
  const cuisines = facet(restaurants, 'cuisine').filter(({ value }) => value !== UNCLASSIFIED);
  const gaps = GAPS.map(({ key, label, missing }) => ({ key, label, count: restaurants.filter(missing).length })).filter(({ count }) => count > 0);
  const areas = facet(restaurants, 'area').sort((a, b) => a.value.localeCompare(b.value, 'fr', { numeric: true }));
  return html`
    ${view !== 'wishlist' && loved.length > 0 && group('Coup de cœur', loved.map(({ key, label, count }) => option('favorites', key, label, filters.favorites?.includes(key), count)))}
    ${restaurants.some((r) => r.price) && group('Prix', PRICES.map((p) => option('prices', p, p, filters.prices.includes(p))))}
    ${facetGroup('Cuisine', 'cuisines', cuisines)}
    ${facetGroup('Quartier', 'locations', areas, formatArea)}
    ${canEdit && gaps.length > 0 && group('À compléter', gaps.map(({ key, label, count }) => option('gaps', key, label, filters.gaps?.includes(key), count)))}`;
}
