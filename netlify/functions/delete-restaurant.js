/* POST /api/delete-restaurant — supprime UN restaurant (notes en cascade).
   Body : { id } */

const { getPool } = require('./lib/db.js');
const { writeEndpoint, HttpError } = require('./lib/http.js');
const { isValidId } = require('./lib/validate.js');

exports.handler = writeEndpoint(async (body) => {
  if (!isValidId(body?.id)) throw new HttpError(400, 'ID manquant ou invalide');

  const result = await getPool().query('DELETE FROM restaurants WHERE id = $1', [body.id]);
  if (result.rowCount === 0) throw new HttpError(404, 'Restaurant introuvable');

  return { id: body.id };
});
