import { describe, it, expect } from 'vitest';
import { card, emptyState, pickFavorites } from '../../public/js/views/list.js';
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

  const rated = (id, n) => ({ ...base, id, ratings: { plats: n, vins: n, accueil: n, lieu: n }, winesNotTested: false });

  it('les favoris attendent trois adresses notées, la meilleure d\'abord', () => {
    expect(pickFavorites([rated('1', 3), rated('2', 5)], 'j').picks).toEqual([]);
    const { picks, tied } = pickFavorites([rated('1', 3), rated('2', 5), rated('3', 4), rated('4', 2)], 'j');
    expect(picks.map((r) => r.id)).toEqual(['2', '3', '1']);
    expect(tied).toBe(false);
  });

  it('ex aequo : la meilleure reste, les autres sont tirées au sort et signalées', () => {
    const list = [rated('9', 5), ...Array.from({ length: 30 }, (_, i) => rated(String(i + 10), 4))];
    const { picks, tied } = pickFavorites(list, '2026-01-01');
    expect(picks).toHaveLength(3);
    expect(picks[0].id).toBe('9');
    expect(tied).toBe(true);
    expect(pickFavorites(list, '2026-01-01').picks).toEqual(picks);
  });

  it('état vide : le bouton d\'ajout n\'apparaît que pour le propriétaire', () => {
    expect(String(emptyState({ view: 'tested', filtered: false, canEdit: false }))).not.toContain('data-action="add"');
    expect(String(emptyState({ view: 'tested', filtered: true, canEdit: false }))).toContain('data-action="clear"');
  });
});
