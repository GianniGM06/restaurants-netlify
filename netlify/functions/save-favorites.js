/* POST /api/save-favorites — pose ou retire UN coup de cœur d'une fiche testée.
   Body : { id, key: 'lieu', on: true }. Une seule clé à la fois : un écran resté
   ouvert ailleurs ne peut pas effacer les autres. */

const { getPool } = require('./lib/db.js');
const { writeEndpoint, HttpError } = require('./lib/http.js');
const { ASPECTS, isValidId } = require('./lib/validate.js');

exports.handler = writeEndpoint(async (body) => {
  if (!isValidId(body?.id)) throw new HttpError(400, 'ID manquant ou invalide');
  if (!ASPECTS.includes(body.key) || typeof body.on !== 'boolean') throw new HttpError(400, 'Coup de cœur invalide');

  const { rows } = await getPool().query(
    `UPDATE restaurants
     SET favorites = (favorites - $2::text) || CASE WHEN $3 THEN jsonb_build_array($2::text) ELSE '[]'::jsonb END
     WHERE id = $1 AND status = 'tested'
     RETURNING favorites`,
    [Number(body.id), body.key, body.on]
  );
  if (rows.length === 0) throw new HttpError(404, 'Cette adresse n\'est plus dans les restos testés.');
  return { favorites: rows[0].favorites };
});
