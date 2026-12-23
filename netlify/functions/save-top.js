/* POST /api/save-top — remplace le top 5.
   Body : { ids: [...], before: [...] }, du premier au dernier. `before` est le top
   affiché avant la modification : s'il a changé entre-temps, rien n'est écrit (409). */

const { withTransaction } = require('./lib/db.js');
const { writeEndpoint, HttpError } = require('./lib/http.js');
const { isValidId, TOP_SIZE } = require('./lib/validate.js');

exports.handler = writeEndpoint(async (body) => {
  if (!Array.isArray(body?.ids) || !body.ids.every(isValidId) || !Array.isArray(body.before)) throw new HttpError(400, 'Top invalide');
  const ids = body.ids.map(Number);
  if (ids.length > TOP_SIZE) throw new HttpError(400, `${TOP_SIZE} adresses maximum dans le top`);
  if (new Set(ids).size !== ids.length) throw new HttpError(400, 'Une adresse apparaît deux fois dans le top');

  await withTransaction(async (client) => {
    const current = await client.query('SELECT id FROM restaurants WHERE top_rank IS NOT NULL ORDER BY top_rank FOR UPDATE');
    if (current.rows.map((row) => row.id).join() !== body.before.join()) {
      throw new HttpError(409, 'Ton top 5 a changé sur un autre écran. Ferme cette fenêtre et rouvre-la pour voir le bon.');
    }
    await client.query('UPDATE restaurants SET top_rank = NULL WHERE top_rank IS NOT NULL');
    const { rowCount } = await client.query(
      `UPDATE restaurants SET top_rank = array_position($1::bigint[], id)
       WHERE id = ANY($1::bigint[]) AND status = 'tested'`,
      [ids]
    );
    if (rowCount !== ids.length) throw new HttpError(400, 'Le top ne peut contenir que des restos testés du carnet');
  });
  return { ids };
});
