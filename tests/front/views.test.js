import { describe, it, expect } from 'vitest';
import { card, elsewhere, emptyState } from '../../public/js/views/list.js';
import { template } from '../../public/js/views/editor.js';
import { detailContent } from '../../public/js/views/detail.js';
import { filterForm, quickChips } from '../../public/js/views/filters.js';
import { topSection } from '../../public/js/views/top.js';
import { favoritesList } from '../../public/js/views/favorites.js';
import { html } from '../../public/js/html.js';

const evil = '<img src=x onerror=alert(1)>"\'';
const base = {
  id: '42', status: 'tested', name: 'Chez Test', type: 'français', location: '6ème', priceRange: '€€',
  photos: [], favorites: ['nourriture', 'lieu'],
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
    ['top 5', () => topSection([{ ...r, rank: 1 }], { canEdit: true, others: true })],
    ['coups de cœur', () => favoritesList([r])],
  ])('%s', (_, view) => expect(String(view())).not.toContain('<img src=x'));
});

describe('formulaire', () => {
  const options = { title: 'Titre', status: 'tested', suggestions: { types: [], places: [] } };
  const names = (markup) => [...String(markup).matchAll(/ name="(\w+)"/g)].map((m) => m[1]);

  it('« Je l\'ai testé » ne montre que l\'essentiel, sans perdre un champ', () => {
    const quick = String(template(base, { ...options, visitOnly: true }));
    expect(new Set(names(quick.split('<details>')[0]))).toEqual(new Set(['favorites', 'comment']));
    expect(names(quick).sort()).toEqual(names(template(base, options)).sort());
  });

  it('un ajout commence par le lien Google Maps', () => {
    const fields = names(template({}, { ...options, isNew: true }));
    expect(fields[0]).toBe('googleMapsUrl');
    expect(fields.slice().sort()).toEqual(names(template(base, options)).sort());
  });
});

describe('cartes et fiche', () => {
  it('les coups de cœur se lisent sur la tuile et la fiche', () => {
    expect(String(card(base, null))).toContain('Nourriture, lieu');
    const out = String(detailContent(base, reader));
    expect(out).toContain('<li>Nourriture</li><li>Lieu</li>');
    expect(out).not.toContain('Boissons');
  });

  it('sans coup de cœur, le lecteur ne voit rien ; le propriétaire voit les cinq boutons', () => {
    const r = { ...base, favorites: [] };
    expect(String(card(r, null))).not.toContain('loves');
    expect(String(detailContent(r, reader))).not.toContain('coups de cœur');
    const out = String(detailContent(r, { ...reader, canEdit: true }));
    expect(out.match(/aria-pressed="false"/g)).toHaveLength(5);
  });

  it('la fiche dit si Gianni y est allé', () => {
    expect(String(detailContent(base, reader))).toMatch(/class="status">.*Testé</);
    expect(String(detailContent({ ...base, status: 'wishlist' }, reader))).toContain('Pas encore testé');
  });

  it('les tuiles chargent la photo réduite, et gardent l\'originale en secours', () => {
    const url = '/api/photo?id=00000000-0000-4000-8000-000000000001';
    const out = String(card({ ...base, photos: [{ url }] }, null));
    expect(out).toContain(`src="/.netlify/images?url=${encodeURIComponent(url)}&amp;w=800" data-full="${url}"`);
    expect(String(card({ ...base, photos: [{ url: 'https://a.fr/1.jpg' }] }, null))).toContain('src="https://a.fr/1.jpg"');
  });

  it('recherche sans résultat : propose de chercher autour du lieu, et l\'autre onglet', () => {
    expect(String(emptyState({ view: 'tested', filtered: true, query: evil }))).toMatch(/data-action="around">Autour de « &lt;img/);
    expect(String(emptyState({ view: 'tested', filtered: true, query: false }))).not.toContain('around');
    expect(String(elsewhere('tested', 3))).toContain('Aussi dans mes envies : 3');
    expect(elsewhere('tested', 0)).toBe(false);
  });

  it('le top 5 montre les rangs ; vide, il n\'invite que le propriétaire à le remplir', () => {
    expect(String(topSection([{ ...base, rank: 1 }], { canEdit: false, others: true }))).toContain('<span class="rank">1</span>');
    expect(topSection([], { canEdit: false, others: true })).toBe(false);
    expect(String(topSection([], { canEdit: true, others: true }))).toContain('Choisir mon top 5');
  });

  it('les actions de modification sont réservées au propriétaire', () => {
    expect(String(detailContent(base, reader))).not.toContain('data-action="edit"');
    expect(String(detailContent(base, { ...reader, canEdit: true }))).toContain('data-action="edit"');
  });

  it('une envie n\'a ni coups de cœur ni bouton pour le top', () => {
    const out = String(detailContent({ ...base, status: 'wishlist', favorites: [] }, { ...reader, canEdit: true }));
    expect(out).not.toMatch(/data-favorite|data-action="top"/);
  });

  it('sans photo, ni vignette ni galerie', () => {
    expect(String(card(base, null))).not.toContain('<img');
    expect(String(detailContent(base, reader))).not.toContain('gallery');
  });

  it('l\'ajout de photos est réservé au propriétaire, et s\'arrête à dix', () => {
    const full = { ...base, photos: Array.from({ length: 10 }, (_, i) => ({ url: `https://a.fr/${i}.jpg`, comment: '' })) };
    expect(String(detailContent(base, reader))).not.toContain('data-upload');
    expect(String(detailContent(base, { ...reader, canEdit: true }))).toContain('data-upload');
    expect(String(detailContent(full, { ...reader, canEdit: true }))).not.toContain('data-upload');
  });

  it('les filtres actifs se retirent un par un, les autres ne s\'affichent pas', () => {
    const filters = { cuisines: ['thaï'], prices: [], locations: ['11ème arrondissement'], favorites: ['lieu'] };
    const out = String(quickChips(filters, 'tested'));
    expect(out).toContain('Retirer le filtre Paris 11e');
    expect(out).toContain('Retirer le filtre Lieu');
    expect(String(quickChips(filters, 'wishlist'))).not.toContain('Lieu');
  });

  it('le panneau cache au lecteur ce qui ne sert qu\'au propriétaire', () => {
    const list = [{ ...base, cuisine: 'à classer', price: null }];
    const form = (canEdit) => String(filterForm({ cuisines: [], prices: [], locations: [], gaps: [] }, list, { view: 'tested', canEdit }));
    expect(form(false)).not.toMatch(/à classer|À compléter|Prix/);
    expect(form(true)).toContain('Sans cuisine');
  });

  it('état vide : le bouton d\'ajout n\'apparaît que pour le propriétaire', () => {
    expect(String(emptyState({ view: 'tested', filtered: false, canEdit: false }))).not.toContain('data-action="add"');
    expect(String(emptyState({ view: 'tested', filtered: true, canEdit: false }))).toContain('data-action="clear"');
  });
});
