/* Carte Leaflet, chargée seulement à la première ouverture. */

import { html, icon } from '../html.js';
import { formatDistance, plural } from '../format.js';
import { favoritesLine } from '../favorites.js';
import { distanceTo, mainArea } from '../geo.js';
import { metaLine, topLabel } from './list.js';

/** Le numéro pour le top 5, sinon le même symbole que l'onglet. */
const symbol = (r) => r.rank || icon(r.status === 'tested' ? 'utensils' : 'bookmark');

let loading;
function loadLeaflet() {
  loading ??= new Promise((resolve, reject) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = '/vendor/leaflet/leaflet.css';
    // Avant styles.css, pour que nos réglages gardent la priorité
    document.head.querySelector('link[rel="stylesheet"]').before(link);
    const script = document.createElement('script');
    script.src = '/vendor/leaflet/leaflet.js';
    script.onload = resolve;
    script.onerror = () => {
      loading = undefined;
      link.remove();
      script.remove();
      reject(new Error('La carte ne se charge pas. Vérifie ta connexion.'));
    };
    document.head.append(script);
  });
  return loading;
}

export class MapView {
  #map = null;
  #layer = null;
  #markers = new Map();
  #me = null;
  #framed = null;

  async open(element) {
    await loadLeaflet();
    if (!this.#map) {
      this.#map = L.map(element, { zoomControl: false }).setView([48.8566, 2.3522], 12);
      this.#map.attributionControl.setPrefix(false);
      L.control.zoom({ position: 'bottomright', zoomInTitle: 'Zoomer', zoomOutTitle: 'Dézoomer' }).addTo(this.#map);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19,
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      }).addTo(this.#map);
      this.#layer = L.layerGroup().addTo(this.#map);
      // De loin, les repères deviennent des points : à cent adresses, ils se cachaient
      const setScale = () => element.classList.toggle('far', this.#map.getZoom() < 14);
      this.#map.on('zoomend', setScale);
      setScale();
    }
    this.#map.invalidateSize();
  }

  /** Redessine les repères ; ne recadre que si les adresses affichées ont changé. */
  show(restaurants, position) {
    if (!this.#map) return;
    this.#layer.clearLayers();
    this.#markers.clear();
    const placed = restaurants.filter((r) => r.coordinates);

    for (const r of placed) {
      const km = distanceTo(position, r);
      const marker = L.marker(r.coordinates, {
        title: r.name,
        alt: r.name,
        zIndexOffset: r.rank ? 1000 : 0,
        icon: L.divIcon({ className: `pin ${r.status}${r.rank ? ' top' : ''}`, html: String(html`<span>${symbol(r)}</span>`), iconSize: [36, 36], iconAnchor: [18, 18], popupAnchor: [0, -18] }),
      });
      marker.bindPopup(String(html`<a class="pop" href="#resto-${r.id}">${topLabel(r)}<strong>${r.name}</strong><small>${metaLine(r)}${km !== null && ` · ${formatDistance(km)}`}</small>${favoritesLine(r)}</a>`), { closeButton: false });
      marker.addTo(this.#layer);
      this.#markers.set(r.id, marker);
    }

    this.#me?.remove();
    this.#me = position && L.marker(position, {
      icon: L.divIcon({ className: 'pin-me', iconSize: [20, 20] }), interactive: false, keyboard: false,
    }).addTo(this.#map);

    const frame = JSON.stringify([placed.map((r) => r.id).sort(), position]);
    if (frame === this.#framed) return;
    this.#framed = frame;
    if (position) this.#map.setView(position, 14);
    else if (placed.length > 0) {
      this.#map.fitBounds(mainArea(placed.map((r) => r.coordinates)).map((p) => [p.lat, p.lng]), { padding: [48, 48], maxZoom: 15 });
    }
  }

  focus(id) {
    const marker = this.#markers.get(id);
    if (!marker) return;
    this.#map.setView(marker.getLatLng(), 16);
    marker.openPopup();
  }
}

/** Le compte des adresses affichées, qui sert aussi de légende aux repères. */
export function mapKey(restaurants) {
  const tested = restaurants.filter((r) => r.status === 'tested').length;
  return html`<span class="key"></span>${plural(tested, 'testé')} <span class="key wishlist"></span>${plural(restaurants.length - tested, 'envie')}`;
}

export function nearList(restaurants, position) {
  return html`${restaurants.filter((r) => r.coordinates).map((r) => {
    const km = distanceTo(position, r);
    return html`<li><button type="button" data-focus="${r.id}">
      <span class="dot ${r.status}">${symbol(r)}</span>
      <span class="near-text"><strong>${r.name}</strong><small>${metaLine(r)}</small></span>
      ${km !== null && html`<span class="km">${formatDistance(km)}</span>`}
    </button></li>`;
  })}`;
}
