/* Gabarits HTML sûrs par défaut : toute valeur interpolée est échappée, sauf
   si elle vient elle-même de html`` ou de raw(). */

export function escapeHtml(value) {
  if (value == null) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

class SafeHtml {
  constructor(value) { this.value = value; }
  toString() { return this.value; }
}

function render(value) {
  if (value == null || value === false || value === true) return '';
  if (value instanceof SafeHtml) return value.value;
  if (Array.isArray(value)) return value.map(render).join('');
  return escapeHtml(value);
}

export function html(strings, ...values) {
  return new SafeHtml(strings.reduce((out, part, i) => out + part + (i < values.length ? render(values[i]) : ''), ''));
}

/** Seules les URLs http(s) sont acceptées dans les liens et photos (bloque javascript: etc.). */
export function isSafeHttpUrl(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value.trim());
}

/** Une photo vient d'un lien http(s) ou de l'appli elle-même. */
export const isStoredPhoto = (value) => /^\/api\/photo\?id=[0-9a-f-]{36}$/.test(value);
export const isPhotoUrl = (value) => isSafeHttpUrl(value) || isStoredPhoto(value);

/** Version réduite d'une photo du carnet, pour les tuiles et les aperçus ; les autres liens restent tels quels. */
export const thumb = (url, width = 800) => (isStoredPhoto(url) ? `/.netlify/images?url=${encodeURIComponent(url)}&w=${width}` : url);

export const icon = (name) => html`<svg class="i" aria-hidden="true"><use href="/icons/lucide.svg#${name}"/></svg>`;
