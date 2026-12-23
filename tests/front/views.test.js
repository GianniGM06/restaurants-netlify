import { describe, it, expect } from 'vitest';
import { card, emptyState, favorites } from '../../public/js/views/list.js';
import { detailContent } from '../../public/js/views/detail.js';
import { html } from '../../public/js/html.js';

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

  it('les favoris attendent trois adresses notées, la meilleure d\'abord', () => {
    const rated = (id, n) => ({ ...base, id, name: `R${n}`, ratings: { plats: n, vins: n, accueil: n, lieu: n }, winesNotTested: false });
    expect(String(favorites([rated('1', 3), rated('2', 5)]))).toBe('');
    const out = String(favorites([rated('1', 3), rated('2', 5), rated('3', 4)]));
    expect(out.indexOf('R5')).toBeLessThan(out.indexOf('R4'));
  });

  it('état vide : le bouton d\'ajout n\'apparaît que pour le propriétaire', () => {
    expect(String(emptyState({ view: 'tested', filtered: false, canEdit: false }))).not.toContain('data-action="add"');
    expect(String(emptyState({ view: 'tested', filtered: true, canEdit: false }))).toContain('data-action="clear"');
  });
});
