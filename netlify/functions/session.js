/* GET /api/session — indique si le token présenté a le droit de modifier le carnet.
   200 { login } | 401 token absent ou invalide | 403 compte non autorisé */

const { authenticateRequest, writeCorsHeaders } = require('./lib/auth.js');

exports.handler = async (event) => {
  const headers = { ...writeCorsHeaders(), 'Cache-Control': 'no-store' };
  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ message: 'Méthode non autorisée' }) };
  }
  const auth = await authenticateRequest(event);
  return {
    statusCode: auth.ok ? 200 : auth.status,
    headers,
    body: JSON.stringify(auth.ok ? { login: auth.login } : { message: auth.message }),
  };
};
