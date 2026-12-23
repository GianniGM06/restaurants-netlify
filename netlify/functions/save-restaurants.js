/* POST /api/save-restaurants — REMPLACE tout le carnet (restauration d'un export).
   Les opérations courantes passent par upsert-restaurant et delete-restaurant.
   Body : le fichier exporté par l'appli ({ confirmReplace: true, tested, wishlist }) */

const { withTransaction } = require('./lib/db.js');
const { writeEndpoint, HttpError } = require('./lib/http.js');
const { validateRestaurant } = require('./lib/validate.js');

function validatePayload(body) {
  // Garde-fou : ce qui n'est pas dans le payload est supprimé de la base
  if (body?.confirmReplace !== true) {
    throw new HttpError(400, 'Opération en bloc destructive : ajoutez "confirmReplace": true au payload pour remplacer l\'intégralité des données');
  }
  // Les deux listes sont exigées : un fichier tronqué ne doit pas vider le carnet
  if (!Array.isArray(body.tested) || !Array.isArray(body.wishlist)) {
    throw new HttpError(400, '"tested" et "wishlist" doivent être des tableaux');
  }

  const all = [];
  for (const status of ['tested', 'wishlist']) {
    for (const item of body[status]) {
      const { error, restaurant } = validateRestaurant(item, status, { allowUnrated: true });
      if (error) throw new HttpError(400, error);
      all.push(restaurant);
    }
  }
  if (new Set(all.map((r) => r.id)).size !== all.length) {
    throw new HttpError(400, 'IDs de restaurants dupliqués dans le payload');
  }
  return all;
}

exports.handler = writeEndpoint(async (body) => {
  const all = validatePayload(body);

  await withTransaction(async (client) => {
    // 1) Upsert des types de cuisine en une requête
    const cuisineNames = [...new Set(all.map((r) => r.type))];
    if (cuisineNames.length > 0) {
      await client.query(
        `INSERT INTO cuisine_types (name)
         SELECT unnest($1::text[])
         ON CONFLICT (name) DO NOTHING`,
        [cuisineNames]
      );
    }
    const cuisineRows = await client.query('SELECT id, name FROM cuisine_types');
    const cuisineIdByName = new Map(cuisineRows.rows.map((row) => [row.name, row.id]));

    // 2) Supprimer les restaurants absents du payload
    //    (ratings supprimés en cascade — ON DELETE CASCADE)
    await client.query(
      'DELETE FROM restaurants WHERE NOT (id = ANY($1::bigint[]))',
      [all.map((r) => r.id)]
    );

    // 3) Upsert de tous les restaurants en une requête (unnest multi-colonnes)
    if (all.length > 0) {
      const cols = {
        ids: all.map((r) => r.id),
        names: all.map((r) => r.name),
        cuisineIds: all.map((r) => cuisineIdByName.get(r.type)),
        locations: all.map((r) => r.location),
        addresses: all.map((r) => r.address),
        latitudes: all.map((r) => r.coordinates?.lat ?? null),
        longitudes: all.map((r) => r.coordinates?.lng ?? null),
        priceRanges: all.map((r) => r.priceRange),
        photoUrls: all.map((r) => r.photo),
        googleMapsUrls: all.map((r) => r.googleMapsUrl),
        comments: all.map((r) => r.comment),
        photosJson: all.map((r) => JSON.stringify(r.photos)),
        reasons: all.map((r) => r.reason),
        statuses: all.map((r) => r.status),
        datesAdded: all.map((r) => r.dateAdded),
        datesVisited: all.map((r) => r.dateVisited),
      };

      await client.query(
        `INSERT INTO restaurants
           (id, name, cuisine_type_id, location, address, latitude, longitude,
            price_range, photo_url, google_maps_url, comment, photos, reason,
            status, date_added, date_visited)
         SELECT u.id, u.name, u.cuisine_type_id, u.location, u.address, u.latitude, u.longitude,
                u.price_range, u.photo_url, u.google_maps_url, u.comment, u.photos::jsonb, u.reason,
                u.status, u.date_added, u.date_visited
         FROM unnest(
           $1::bigint[], $2::text[], $3::integer[], $4::text[], $5::text[],
           $6::decimal[], $7::decimal[], $8::text[], $9::text[], $10::text[],
           $11::text[], $12::text[], $13::text[], $14::text[], $15::date[], $16::date[]
         ) AS u(id, name, cuisine_type_id, location, address, latitude, longitude,
                price_range, photo_url, google_maps_url, comment, photos, reason,
                status, date_added, date_visited)
         ON CONFLICT (id) DO UPDATE SET
           name = EXCLUDED.name,
           cuisine_type_id = EXCLUDED.cuisine_type_id,
           location = EXCLUDED.location,
           address = EXCLUDED.address,
           latitude = EXCLUDED.latitude,
           longitude = EXCLUDED.longitude,
           price_range = EXCLUDED.price_range,
           photo_url = EXCLUDED.photo_url,
           google_maps_url = EXCLUDED.google_maps_url,
           comment = EXCLUDED.comment,
           photos = EXCLUDED.photos,
           reason = EXCLUDED.reason,
           status = EXCLUDED.status,
           date_added = EXCLUDED.date_added,
           date_visited = EXCLUDED.date_visited,
           updated_at = CURRENT_TIMESTAMP`,
        [
          cols.ids, cols.names, cols.cuisineIds, cols.locations, cols.addresses,
          cols.latitudes, cols.longitudes, cols.priceRanges, cols.photoUrls, cols.googleMapsUrls,
          cols.comments, cols.photosJson, cols.reasons, cols.statuses, cols.datesAdded, cols.datesVisited,
        ]
      );
    }

    // 4) Notes : upsert des testés (vins null = "vins non testés"), purge des envies
    const rated = all.filter((r) => r.ratings);
    if (rated.length > 0) {
      await client.query(
        `INSERT INTO ratings (restaurant_id, plats, vins, accueil, lieu)
         SELECT * FROM unnest($1::bigint[], $2::decimal[], $3::decimal[], $4::decimal[], $5::decimal[])
         ON CONFLICT (restaurant_id) DO UPDATE SET
           plats = EXCLUDED.plats,
           vins = EXCLUDED.vins,
           accueil = EXCLUDED.accueil,
           lieu = EXCLUDED.lieu,
           updated_at = CURRENT_TIMESTAMP`,
        [
          rated.map((r) => r.id),
          rated.map((r) => r.ratings.plats),
          rated.map((r) => r.ratings.vins),
          rated.map((r) => r.ratings.accueil),
          rated.map((r) => r.ratings.lieu),
        ]
      );
    }
    await client.query(
      "DELETE FROM ratings USING restaurants r WHERE ratings.restaurant_id = r.id AND r.status = 'wishlist'"
    );
  });

  return { saved: all.length };
});
