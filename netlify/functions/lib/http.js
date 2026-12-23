/* Enveloppe commune des endpoints d'écriture : méthode, authentification,
   lecture du JSON, erreurs. Chaque endpoint ne garde que son métier. */

const { authenticateRequest, writeCorsHeaders } = require('./auth.js');

/** Erreur dont le message peut être montré à l'utilisateur. */
class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** @param {(body: any) => Promise<object>} action retourne les champs de la réponse */
function writeEndpoint(action) {
  return async (event) => {
    const headers = writeCorsHeaders();
    const reply = (statusCode, payload) => ({ statusCode, headers, body: JSON.stringify(payload) });

    if (event.httpMethod === 'OPTIONS') return { statusCode: 200, headers, body: '' };
    if (event.httpMethod !== 'POST') return reply(405, { success: false, message: 'Méthode non autorisée' });

    const auth = await authenticateRequest(event);
    if (!auth.ok) return reply(auth.status, { success: false, message: auth.message });

    let body;
    try {
      body = JSON.parse(event.body);
    } catch {
      return reply(400, { success: false, message: 'Corps de requête JSON invalide' });
    }

    try {
      const result = await action(body);
      return reply(200, { success: true, ...result, timestamp: new Date().toISOString() });
    } catch (error) {
      if (error instanceof HttpError) return reply(error.status, { success: false, message: error.message });
      // Le détail SQL reste dans les logs Netlify, il n'est pas envoyé au client
      console.error('Erreur écriture:', error);
      return reply(500, { success: false, message: 'Le serveur n\'a pas pu enregistrer. Réessaie dans un instant.' });
    }
  };
}

module.exports = { writeEndpoint, HttpError };
