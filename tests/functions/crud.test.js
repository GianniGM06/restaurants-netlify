import { describe, it, expect, vi, beforeEach } from 'vitest';

/* Tests unitaires des endpoints CRUD : pg est mocké (fake pool qui enregistre
   les requêtes), l'API GitHub est mockée via fetch. La connexion réelle à
   Neon reste à valider via `netlify dev`. */

// ===== Fake pool =====
const queries = [];
let deleteRowCount = 1;
let failOnRestaurantUpsert = false;
let updatedRows = 1;
let currentTop = [];
let savedFavorites = [];

const fakePool = {
  query: vi.fn(async (sql, params) => {
    queries.push({ sql, params });
    if (failOnRestaurantUpsert && /INSERT INTO restaurants/i.test(sql)) {
      throw new Error('boom SQL');
    }
    if (/SELECT id FROM cuisine_types/i.test(sql)) return { rows: [{ id: 7 }] };
    if (/DELETE FROM restaurants WHERE id/i.test(sql)) return { rowCount: deleteRowCount, rows: [] };
    if (/SET favorites = \(/.test(sql)) return { rows: savedFavorites };
    if (/ORDER BY top_rank/.test(sql)) return { rows: currentTop };
    if (/SET top_rank = array/.test(sql)) return { rowCount: updatedRows, rows: [] };
    return { rows: [], rowCount: 0 };
  }),
};
// Client dédié rendu par pool.connect() : il partage le journal des requêtes
const release = vi.fn();
const client = { query: vi.fn((sql, params) => fakePool.query(sql, params)), release };
fakePool.connect = vi.fn(async () => client);

// ===== Mock GitHub API =====
let githubResponse = { ok: true, json: async () => ({ login: 'GianniGM06' }) };
vi.stubGlobal('fetch', vi.fn(async () => githubResponse));

// Les fonctions Netlify sont en CommonJS : on charge tout via le MÊME loader
// CJS (createRequire) pour partager l'instance de lib/db.js et y injecter le fake pool.
import { createRequire } from 'node:module';
const cjsRequire = createRequire(import.meta.url);

cjsRequire('../../netlify/functions/lib/db.js').setPoolForTesting(fakePool);
const { handler: upsertHandler } = cjsRequire('../../netlify/functions/upsert-restaurant.js');
const { handler: deleteHandler } = cjsRequire('../../netlify/functions/delete-restaurant.js');
const { handler: sessionHandler } = cjsRequire('../../netlify/functions/session.js');
const { handler: favoritesHandler } = cjsRequire('../../netlify/functions/save-favorites.js');
const { handler: topHandler } = cjsRequire('../../netlify/functions/save-top.js');
const { handler: saveHandler } = cjsRequire('../../netlify/functions/save-restaurants.js');

function post(body, token = 'ghp_valid') {
  return {
    httpMethod: 'POST',
    headers: token ? { authorization: `Bearer ${token}` } : {},
    body: JSON.stringify(body),
  };
}

const validTested = {
  status: 'tested',
  restaurant: {
    id: 123, name: 'Chez Test', type: 'français', location: '6ème',
    priceRange: '€€€', dateAdded: '2024-06-01',
    favorites: ['lieu', 'nourriture'],
  },
};

beforeEach(() => {
  queries.length = 0;
  deleteRowCount = 1;
  failOnRestaurantUpsert = false;
  updatedRows = 1;
  currentTop = [];
  savedFavorites = [];
  githubResponse = { ok: true, json: async () => ({ login: 'GianniGM06' }) };
  // Le cache d'auth (TTL 5 min) fausserait les tests qui réutilisent le même token
  cjsRequire('../../netlify/functions/lib/auth.js').clearAuthCacheForTesting();
  fetch.mockClear();
  client.query.mockClear();
  release.mockClear();
});

// ===== Auth =====

describe('authentification des écritures', () => {
  it('401 sans token', async () => {
    const res = await upsertHandler(post(validTested, null));
    expect(res.statusCode).toBe(401);
    expect(queries).toHaveLength(0); // aucune requête SQL
  });

  it('401 si le token GitHub est invalide', async () => {
    githubResponse = { ok: false };
    const res = await upsertHandler(post(validTested));
    expect(res.statusCode).toBe(401);
  });

  it('403 si le login n\'est pas dans l\'allowlist', async () => {
    githubResponse = { ok: true, json: async () => ({ login: 'intrus' }) };
    const res = await upsertHandler(post(validTested));
    expect(res.statusCode).toBe(403);
    expect(queries).toHaveLength(0);
  });

  it('l\'allowlist est insensible à la casse', async () => {
    const res = await upsertHandler(post(validTested));
    expect(res.statusCode).toBe(200);
  });

  it('met en cache les authentifications réussies (1 seul appel GitHub)', async () => {
    await upsertHandler(post(validTested));
    await deleteHandler(post({ id: 42 }));
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('ne met PAS en cache les échecs d\'authentification', async () => {
    githubResponse = { ok: false };
    await upsertHandler(post(validTested));
    await upsertHandler(post(validTested));
    expect(fetch).toHaveBeenCalledTimes(2);
  });
});

// ===== Validation upsert =====

describe('upsert-restaurant — validation', () => {
  it('400 si status invalide', async () => {
    const res = await upsertHandler(post({ status: 'autre', restaurant: validTested.restaurant }));
    expect(res.statusCode).toBe(400);
  });

  it('400 si id manquant', async () => {
    const res = await upsertHandler(post({ status: 'tested', restaurant: { name: 'X', type: 'y' } }));
    expect(res.statusCode).toBe(400);
  });

  it('400 si un coup de cœur est inconnu', async () => {
    const bad = structuredClone(validTested);
    bad.restaurant.favorites = ['nourriture', 'parking'];
    expect((await upsertHandler(post(bad))).statusCode).toBe(400);
  });

  it('sans liste de coups de cœur, ceux de la base sont gardés', async () => {
    const part = structuredClone(validTested);
    delete part.restaurant.favorites;
    expect((await upsertHandler(post(part))).statusCode).toBe(200);
    const { sql, params } = queries.find((q) => /INSERT INTO restaurants/.test(q.sql));
    expect(params[16]).toBeNull();
    expect(sql).toMatch(/favorites = COALESCE\(\$17::jsonb, restaurants\.favorites\)/);
  });

  it('400 si une URL n\'est pas http(s)', async () => {
    const bad = structuredClone(validTested);
    bad.restaurant.googleMapsUrl = 'javascript:alert(1)';
    const res = await upsertHandler(post(bad));
    expect(res.statusCode).toBe(400);

    const bad2 = structuredClone(validTested);
    bad2.restaurant.photos = [{ url: 'data:text/html,x', comment: '' }];
    const res2 = await upsertHandler(post(bad2));
    expect(res2.statusCode).toBe(400);
  });

  it('accepte une photo envoyée depuis l\'appli, pas un autre chemin du site', async () => {
    const withPhoto = (url) => post({ ...validTested, restaurant: { ...validTested.restaurant, photos: [{ url, comment: '' }] } });
    expect((await upsertHandler(withPhoto('/api/photo?id=0f8fad5b-d9cb-469f-a165-70867728950e'))).statusCode).toBe(200);
    expect((await upsertHandler(withPhoto('/api/session'))).statusCode).toBe(400);
  });

  it('les URLs https passent et le type est normalisé en minuscules', async () => {
    const payload = structuredClone(validTested);
    payload.restaurant.type = '  Français ';
    payload.restaurant.googleMapsUrl = 'https://maps.google.com/?q=test';
    const res = await upsertHandler(post(payload));
    expect(res.statusCode).toBe(200);
    const cuisineInsert = queries.find((q) => /INSERT INTO cuisine_types/.test(q.sql));
    expect(cuisineInsert.params).toEqual(['français']);
  });

  it('405 sur GET', async () => {
    const res = await upsertHandler({ httpMethod: 'GET', headers: {} });
    expect(res.statusCode).toBe(405);
  });
});

// ===== Comportement upsert =====

describe('upsert-restaurant — écriture', () => {
  it('testé : transaction, cuisine, restaurant (avec price_range) puis notes', async () => {
    const res = await upsertHandler(post(validTested));
    expect(res.statusCode).toBe(200);

    const sqls = queries.map((q) => q.sql);
    expect(sqls[0]).toBe('BEGIN');
    expect(sqls.at(-1)).toBe('COMMIT');
    expect(sqls.some((s) => /INSERT INTO cuisine_types/.test(s))).toBe(true);

    const restaurantQuery = queries.find((q) => /INSERT INTO restaurants/.test(q.sql));
    expect(restaurantQuery.params[7]).toBe('€€€');        // price_range persisté
    expect(restaurantQuery.params[13]).toBe('tested');    // status

    expect(restaurantQuery.params[16]).toBe('["nourriture","lieu"]'); // toujours dans le même ordre
  });

  it('wishlist : pas de coups de cœur, raison conservée', async () => {
    const payload = {
      status: 'wishlist',
      restaurant: { id: 5, name: 'Envie', type: 'italien', location: '11ème', reason: 'Réputé' },
    };
    const res = await upsertHandler(post(payload));
    expect(res.statusCode).toBe(200);

    const restaurantQuery = queries.find((q) => /INSERT INTO restaurants/.test(q.sql));
    expect(restaurantQuery.params[12]).toBe('Réputé');    // reason
    expect(restaurantQuery.params[13]).toBe('wishlist');
    expect(restaurantQuery.params[16]).toBe('[]');
  });

  it('ROLLBACK puis 500 si une requête échoue', async () => {
    failOnRestaurantUpsert = true;
    const res = await upsertHandler(post(validTested));
    expect(res.statusCode).toBe(500);
    expect(queries.map((q) => q.sql)).toContain('ROLLBACK');
    expect(queries.map((q) => q.sql)).not.toContain('COMMIT');
  });
});

// ===== save-restaurants (bulk, destructif) =====

describe('save-restaurants — garde-fou confirmReplace', () => {
  it('400 sans le flag confirmReplace (full-replace refusé)', async () => {
    const res = await saveHandler(post({ tested: [], wishlist: [] }));
    expect(res.statusCode).toBe(400);
    expect(JSON.parse(res.body).message).toMatch(/confirmReplace/);
    expect(queries).toHaveLength(0); // aucune requête SQL exécutée
  });

  it('200 avec confirmReplace: true', async () => {
    const res = await saveHandler(post({ confirmReplace: true, tested: [], wishlist: [] }));
    expect(res.statusCode).toBe(200);
    expect(queries.map((q) => q.sql)).toContain('COMMIT');
  });
});

// ===== delete-restaurant =====

describe('delete-restaurant', () => {
  it('supprime par id', async () => {
    const res = await deleteHandler(post({ id: 42 }));
    expect(res.statusCode).toBe(200);
    const del = queries.find((q) => /DELETE FROM restaurants/.test(q.sql));
    expect(del.params).toEqual([42]);
  });

  it('404 si le restaurant n\'existe pas', async () => {
    deleteRowCount = 0;
    const res = await deleteHandler(post({ id: 42 }));
    expect(res.statusCode).toBe(404);
  });

  it('400 si id invalide', async () => {
    const res = await deleteHandler(post({ id: 'abc' }));
    expect(res.statusCode).toBe(400);
    expect(queries).toHaveLength(0);
  });

  it('401 sans token', async () => {
    const res = await deleteHandler(post({ id: 42 }, null));
    expect(res.statusCode).toBe(401);
  });
});

// ===== Garde-fous ajoutés avec la refonte =====

describe('transactions', () => {
  it('toutes les requêtes passent par une seule connexion, rendue à la fin', async () => {
    await upsertHandler(post(validTested));
    expect(client.query).toHaveBeenCalledTimes(queries.length);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('la connexion est rendue aussi après un échec, sans divulguer le détail SQL', async () => {
    failOnRestaurantUpsert = true;
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    const res = await upsertHandler(post(validTested));
    expect(release).toHaveBeenCalledTimes(1);
    expect(res.body).not.toContain('boom SQL');
  });
});

describe('validation commune', () => {
  const upsertWith = (patch) => upsertHandler(post({
    ...validTested, restaurant: { ...validTested.restaurant, ...patch },
  }));

  it.each([
    ['id décimal', { id: 1.5 }],
    ['nom trop long', { name: 'x'.repeat(256) }],
    ['prix inconnu', { priceRange: 'cher' }],
    ['date impossible', { dateVisited: '2025-02-31' }],
    ['coordonnées hors bornes', { coordinates: { lat: 120, lng: 2 } }],
    ['trop de photos', { photos: Array.from({ length: 11 }, () => ({ url: 'https://a.fr/p.jpg' })) }],
  ])('400 : %s', async (_, patch) => {
    expect((await upsertWith(patch)).statusCode).toBe(400);
    expect(queries).toHaveLength(0);
  });

  it('la date de visite est conservée telle quelle, horodatage ISO compris', async () => {
    await upsertWith({ dateVisited: '2025-07-14T00:00:00.000Z' });
    expect(queries.find((q) => /INSERT INTO restaurants/.test(q.sql)).params[15]).toBe('2025-07-14');
  });

  it('la restauration en bloc applique les mêmes règles', async () => {
    const bad = { ...validTested.restaurant, googleMapsUrl: 'javascript:alert(1)' };
    const res = await saveHandler(post({ confirmReplace: true, tested: [bad], wishlist: [] }));
    expect(res.statusCode).toBe(400);
    expect(queries).toHaveLength(0);
  });

  it('un export d\'avant les coups de cœur reste restaurable', async () => {
    const old = { ...validTested.restaurant, favorites: undefined, ratings: { plats: 4, vins: 4, accueil: 4, lieu: 4 } };
    const res = await saveHandler(post({ confirmReplace: true, tested: [old], wishlist: [] }));
    expect(res.statusCode).toBe(200);
  });

  it('un export tronqué (liste absente) ne vide pas le carnet', async () => {
    const res = await saveHandler(post({ confirmReplace: true, tested: [validTested.restaurant] }));
    expect(res.statusCode).toBe(400);
    expect(queries).toHaveLength(0);
  });
});

describe('save-favorites', () => {
  it('ne change qu\'une clé et rend la liste enregistrée', async () => {
    savedFavorites = [{ favorites: ['prix', 'lieu'] }];
    const res = await favoritesHandler(post({ id: '42', key: 'lieu', on: true }));
    expect(JSON.parse(res.body).favorites).toEqual(['prix', 'lieu']);
    expect(queries).toHaveLength(1);
    expect(queries[0].params).toEqual([42, 'lieu', true]);
  });

  it('400 si invalide, 404 si la fiche n\'est pas testée, 401 sans token', async () => {
    expect((await favoritesHandler(post({ id: 42, key: 'parking', on: true }))).statusCode).toBe(400);
    expect((await favoritesHandler(post({ id: 42, key: 'lieu' }))).statusCode).toBe(400);
    expect((await favoritesHandler(post({ id: 42, key: 'lieu', on: true }, null))).statusCode).toBe(401);
    expect(queries).toHaveLength(0);
    expect((await favoritesHandler(post({ id: 42, key: 'lieu', on: true }))).statusCode).toBe(404);
  });
});

describe('save-top', () => {
  it('remplace le top dans l\'ordre donné', async () => {
    currentTop = [{ id: '4' }];
    updatedRows = 2;
    const res = await topHandler(post({ ids: ['9', '4'], before: ['4'] }));
    expect(res.statusCode).toBe(200);
    expect(queries.at(-2).params).toEqual([[9, 4]]);
    expect(queries.at(-1).sql).toBe('COMMIT');
  });

  it('409 si le top a changé ailleurs : rien n\'est écrit', async () => {
    currentTop = [{ id: '4' }, { id: '7' }];
    expect((await topHandler(post({ ids: ['9'], before: ['4'] }))).statusCode).toBe(409);
    expect(queries.some((q) => /UPDATE/.test(q.sql.replace('FOR UPDATE', '')))).toBe(false);
  });

  it.each([['six adresses', [1, 2, 3, 4, 5, 6]], ['un doublon', [1, 1]], ['pas une liste', 'x']])('400 : %s', async (_, ids) => {
    expect((await topHandler(post({ ids, before: [] }))).statusCode).toBe(400);
    expect(queries).toHaveLength(0);
  });

  it('annule tout si une adresse n\'est pas un resto testé', async () => {
    updatedRows = 1;
    expect((await topHandler(post({ ids: [1, 2], before: [] }))).statusCode).toBe(400);
    expect(queries.at(-1).sql).toBe('ROLLBACK');
  });
});

describe('session', () => {
  const get = (token) => sessionHandler({ httpMethod: 'GET', headers: token ? { authorization: `Bearer ${token}` } : {} });

  it('200 avec le login autorisé', async () => {
    const res = await get('ghp_valid');
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).login).toBe('GianniGM06');
  });

  it('403 pour un autre compte, 401 sans token', async () => {
    githubResponse = { ok: true, json: async () => ({ login: 'intrus' }) };
    expect((await get('ghp_autre')).statusCode).toBe(403);
    expect((await get(null)).statusCode).toBe(401);
  });

  it('503 (et non 401) si GitHub est injoignable : le token n\'est pas en cause', async () => {
    fetch.mockRejectedValueOnce(new Error('timeout'));
    expect((await get('ghp_valid')).statusCode).toBe(503);
  });
});
