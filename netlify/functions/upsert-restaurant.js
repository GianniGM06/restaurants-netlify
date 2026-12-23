/* POST /api/upsert-restaurant — crée ou met à jour UN restaurant.
   Body : { status: 'tested'|'wishlist', restaurant: {...} } */

const { withTransaction } = require('./lib/db.js');
const { writeEndpoint, HttpError } = require('./lib/http.js');
const { validateRestaurant } = require('./lib/validate.js');

exports.handler = writeEndpoint(async (body) => {
  const validation = validateRestaurant(body?.restaurant, body?.status);
  if (validation.error) throw new HttpError(400, validation.error);
  const r = validation.restaurant;

  await withTransaction(async (client) => {
    // 1) Type de cuisine (créé au besoin)
    await client.query(
      'INSERT INTO cuisine_types (name) VALUES ($1) ON CONFLICT (name) DO NOTHING',
      [r.type]
    );
    const cuisine = await client.query('SELECT id FROM cuisine_types WHERE name = $1', [r.type]);

    // 2) Restaurant
    await client.query(
      `INSERT INTO restaurants
         (id, name, cuisine_type_id, location, address, latitude, longitude,
          price_range, photo_url, google_maps_url, comment, photos, reason,
          status, date_added, date_visited, favorites)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12::jsonb, $13, $14, $15, $16, COALESCE($17::jsonb, '[]'))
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
         -- Sans liste reçue (photo ajoutée, position trouvée), les coups de cœur restent
         favorites = COALESCE($17::jsonb, restaurants.favorites),
         -- Le top 5 se règle à part (save-top) ; une envie ne peut pas y rester
         top_rank = CASE WHEN EXCLUDED.status = 'tested' THEN restaurants.top_rank END,
         updated_at = CURRENT_TIMESTAMP`,
      [
        r.id, r.name, cuisine.rows[0].id, r.location, r.address,
        r.coordinates?.lat ?? null, r.coordinates?.lng ?? null,
        r.priceRange, r.photo, r.googleMapsUrl, r.comment, JSON.stringify(r.photos),
        r.reason, r.status, r.dateAdded, r.dateVisited, r.favorites && JSON.stringify(r.favorites),
      ]
    );
  });

  return { id: r.id, status: r.status };
});
