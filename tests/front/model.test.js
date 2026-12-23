import { describe, it, expect } from 'vitest';
import { buildRestaurant, enrich, fromApi, mapsUrl, needsGeocoding, prepare, shortAddress } from '../../public/js/model.js';

const values = {
  status: 'tested', name: ' Chez Test ', type: 'Bistrot', location: '11ème', address: '12 rue X',
  priceRange: '€€', googleMapsUrl: '', comment: '', reason: '', dateVisited: '2025-07-14',
  favorites: ['lieu'], photos: [],
};
const context = { id: '99', today: '2026-01-01' };
const existing = {
  id: '7', status: 'tested', address: '12 rue X', dateAdded: '2025-06-02', dateVisited: '2025-07-14',
  coordinates: { lat: 48.8, lng: 2.3 }, topRank: 2,
};

describe('buildRestaurant', () => {
  it('modifier conserve l\'identifiant, la date d\'ajout, la date de visite et la position', () => {
    expect(buildRestaurant(values, existing, context)).toMatchObject({
      id: '7', dateAdded: '2025-06-02', dateVisited: '2025-07-14', coordinates: existing.coordinates,
    });
  });

  it('ajouter prend le nouvel identifiant et nettoie les champs', () => {
    expect(buildRestaurant(values, null, context)).toMatchObject({
      id: '99', dateAdded: '2026-01-01', name: 'Chez Test', type: 'bistrot', coordinates: null,
    });
  });

  it('modifier garde la place dans le top et prend les coups de cœur du formulaire', () => {
    expect(buildRestaurant(values, existing, context)).toMatchObject({ topRank: 2, favorites: ['lieu'] });
  });

  it('une envie n\'a ni coups de cœur, ni place dans le top, ni date de visite', () => {
    const r = buildRestaurant({ ...values, status: 'wishlist', reason: 'Paul' }, existing, context);
    expect(r).toMatchObject({ reason: 'Paul', favorites: [], topRank: null });
    expect(r.dateVisited).toBeUndefined();
  });
});

describe('needsGeocoding', () => {
  it('seulement si l\'adresse change ou n\'a jamais été située', () => {
    expect(needsGeocoding(buildRestaurant(values, existing, context), existing)).toBe(false);
    expect(needsGeocoding(buildRestaurant({ ...values, address: '1 rue Y' }, existing, context), existing)).toBe(true);
    expect(needsGeocoding(buildRestaurant(values, null, context), null)).toBe(true);
    expect(needsGeocoding(buildRestaurant({ ...values, address: '' }, existing, context), existing)).toBe(false);
  });
});

describe('fromApi', () => {
  const json = (r) => ({ tested: [{ id: 1, ...r }], wishlist: [] });

  it('l\'ancienne photo isolée devient la couverture de la galerie', () => {
    const [r] = fromApi(json({ photo: 'https://a.fr/1.jpg', photos: [{ url: 'https://a.fr/2.jpg', comment: '' }] }));
    expect(r.photos.map((p) => p.url)).toEqual(['https://a.fr/1.jpg', 'https://a.fr/2.jpg']);
    expect(r).toMatchObject({ id: '1', status: 'tested', photo: null });
  });

  it('sans doublon si elle est déjà dans la galerie', () => {
    const [r] = fromApi(json({ photo: 'https://a.fr/2.jpg', photos: [{ url: 'https://a.fr/1.jpg' }, { url: 'https://a.fr/2.jpg' }] }));
    expect(r.photos.map((p) => p.url)).toEqual(['https://a.fr/2.jpg', 'https://a.fr/1.jpg']);
  });

  it('garde les photos envoyées depuis l\'appli, pas les autres chemins', () => {
    const url = '/api/photo?id=0f8fad5b-d9cb-469f-a165-70867728950e';
    const [r] = fromApi(json({ photos: [{ url, comment: '' }, { url: '/api/session' }, { url: `${url}&x=1` }] }));
    expect(r.photos.map((p) => p.url)).toEqual([url]);
  });

  it('écarte les photos dont le lien n\'est pas http(s)', () => {
    expect(fromApi(json({ photo: 'javascript:alert(1)', photos: [{ url: 'data:x' }, null] }))[0].photos).toEqual([]);
  });
});

describe('mapsUrl', () => {
  it('garde un lien sûr, sinon cherche par nom et adresse', () => {
    expect(mapsUrl({ name: 'A', googleMapsUrl: 'https://maps.app.goo.gl/x' })).toBe('https://maps.app.goo.gl/x');
    expect(mapsUrl({ name: 'Chez A', address: '1 rue B', googleMapsUrl: 'javascript:alert(1)' }))
      .toBe('https://www.google.com/maps/search/?api=1&query=Chez%20A%201%20rue%20B');
  });
});

describe('prepare', () => {
  it('ne montre le prix que s\'il varie d\'une fiche à l\'autre', () => {
    const prices = (list) => prepare(list.map((priceRange) => ({ priceRange, type: 'x' }))).map((r) => r.price);
    expect(prices(['€€', '€€'])).toEqual([null, null]);
    expect(prices(['€€', '€'])).toEqual(['€€', '€']);
  });
});

describe('rang dans le top', () => {
  it('sans trou quand une adresse a quitté le top', () => {
    const list = prepare([{ id: 'a', topRank: 4 }, { id: 'b', topRank: 1 }, { id: 'c' }]);
    expect(list.map((r) => r.rank)).toEqual([2, 1, null]);
  });
});

describe('enrich', () => {
  it.each([
    [{ location: 'Paris', address: '9 Rue de Crussol, 75011 Paris, France' }, '11ème arrondissement'],
    [{ location: 'Paris', address: 'Le Rigodon, 10, Rue X, Paris 1er Arrondissement, Paris' }, '1er arrondissement'],
    [{ location: 'Paris', address: '3 avenue Foch, 75116 Paris' }, '16ème arrondissement'],
    [{ location: 'Paris', address: null }, 'Paris'],
    [{ location: 'Marais', address: '1 rue Y, 75004 Paris' }, 'Marais'],
  ])('%o donne %s', (r, area) => expect(enrich({ type: 'x', ...r }).area).toBe(area));

  it('les cuisines posées à l\'import comptent comme à classer', () => {
    expect(enrich({ type: 'restaurant' }).cuisine).toBe('à classer');
    expect(enrich({ type: 'coréen' }).cuisine).toBe('coréen');
  });
});

describe('shortAddress', () => {
  it.each([
    ['Chez Elie, 67, Rue Rambuteau, Quartier Saint-Merri, Paris 4e Arrondissement, Paris, Île-de-France', '67 Rue Rambuteau, Paris 4e'],
    ['Kei, Rue Coq Héron, Quartier Les Halles, Paris 1er Arrondissement, Paris, Île-de-France', 'Rue Coq Héron, Paris 1er'],
    ['Dimdan Maidan, 21, Rue de Turbigo, Bonne-Nouvelle, Paris 2e Arrondissement, Paris', '21 Rue de Turbigo, Paris 2e'],
    ['9 Rue de Crussol, 75011 Paris, France', '9 Rue de Crussol, 75011 Paris'],
  ])('%s', (address, expected) => expect(shortAddress({ address })).toBe(expected));
});
