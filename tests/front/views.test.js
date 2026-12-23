import { describe, it, expect } from 'vitest';
import { card, emptyState } from '../../public/js/views/list.js';
import { detailContent } from '../../public/js/views/detail.js';
import { quickChips } from '../../public/js/views/filters.js';
import { html } from '../../public/js/html.js';
import { LOADING } from '../../public/js/photos.js';

const evil = '<img src=x onerror=alert(1)>"\'';
const base = {
  id: '42', status: 'tested', name: 'Chez Test', type: 'français', location: '6ème', priceRange: '€€',
  photos: [], ratings: { plats: 5, vins: null, accueil: 5, lieu: 5 }, winesNotTested: true,
};
const reader = { canEdit: false, position: null };

describe('html``', () => {
  it('échappe les valeurs, pas les gabarits imbriqués', () => {
    expect(String(html`<p>${evil}${html`<b>ok</b>`}</p>`))
      .toBe('<p>&lt;img src=x onerror=alert(1)&gt;&quot;&#39;<b>ok</b></p>');
  });

  it('n\'écrit ni null, ni undefined, ni booléens', () => {
    expect(String(html`${null}${undefined}${false}${true}${0}`)).toBe('0');
  });
});

describe('aucune donnée saisie ne devient du HTML', () => {
  const r = {
    ...base, name: evil, type: evil, location: evil, address: evil, comment: evil, reason: evil,
    photos: [{ url: `https://a.fr/${evil}`, comment: evil }],
  };
  it.each([
    ['liste', () => card(r, null)],
    ['fiche', () => detailContent(r, { ...reader, canEdit: true })],
  ])('%s', (_, view) => expect(String(view())).not.toContain('<img src=x'));
});

describe('cartes et fiche', () => {
  it('une fiche testée sans notes ne casse rien', () => {
    const r = { ...base, ratings: undefined };
    expect(String(card(r, null))).toContain('Pas encore noté');
    expect(String(detailContent(r, reader))).toContain('Pas encore noté');
  });

  it('vins non goûtés : indiqués, sans NaN', () => {
    const out = String(detailContent(base, reader));
    expect(out).toContain('pas goûtés');
    expect(out).not.toContain('NaN');
  });

  it('les actions de modification sont réservées au propriétaire', () => {
    expect(String(detailContent(base, reader))).not.toContain('data-action="edit"');
    expect(String(detailContent(base, { ...reader, canEdit: true }))).toContain('data-action="edit"');
  });

  it('une envie n\'affiche pas de note', () => {
    expect(String(card({ ...base, status: 'wishlist', ratings: undefined }, null))).not.toContain('class="note');
  });

  it('sans photo, ni vignette ni galerie', () => {
    expect(String(card(base, null))).not.toContain('<img');
    expect(String(detailContent(base, reader))).not.toContain('gallery');
  });

  it('photo Google : montrée avec son auteur, demandée une seule fois affichée', () => {
    const photo = { url: 'https://a.fr/g.jpg', google: true, credit: { name: 'Camille', url: 'javascript:alert(1)' } };
    expect(String(card(base, null, photo))).toContain('Photo · Camille · Google Maps');
    expect(String(card(base, null, photo))).not.toContain('data-load');
    expect(String(card(base, null, LOADING))).toContain('data-load');
    const detail = String(detailContent(base, { ...reader, photo }));
    expect(detail).toContain('Photo · Camille · Google Maps');
    expect(detail).not.toContain('javascript:');
  });

  it('les photos de la fiche passent avant celle de Google', () => {
    const own = { ...base, photos: [{ url: 'https://a.fr/moi.jpg', comment: '' }] };
    const out = String(detailContent(own, { ...reader, photo: { url: 'https://a.fr/g.jpg', google: true, credit: null } }));
    expect(out).toContain('moi.jpg');
    expect(out).not.toContain('g.jpg');
  });

  it('les filtres actifs se retirent un par un, les autres ne s\'affichent pas', () => {
    const filters = { cuisines: ['thaï'], prices: [], locations: ['11ème arrondissement'], minRating: 4 };
    const out = String(quickChips(filters, 'tested'));
    expect(out).toContain('Retirer le filtre Paris 11e');
    expect(out).toContain('Retirer le filtre 4 et plus');
    expect(String(quickChips(filters, 'wishlist'))).not.toContain('4 et plus');
  });

  it('état vide : le bouton d\'ajout n\'apparaît que pour le propriétaire', () => {
    expect(String(emptyState({ view: 'tested', filtered: false, canEdit: false }))).not.toContain('data-action="add"');
    expect(String(emptyState({ view: 'tested', filtered: true, canEdit: false }))).toContain('data-action="clear"');
  });
});
