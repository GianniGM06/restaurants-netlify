/* Pool Postgres partagé entre les fonctions (réutilisé entre invocations chaudes). */
const { Pool } = require('pg');

let pool;

function getPool() {
  if (!pool) {
    const databaseUrl = process.env.NETLIFY_DATABASE_URL || process.env.DATABASE_URL;

    if (!databaseUrl) {
      throw new Error('DATABASE_URL non configurée');
    }

    pool = new Pool({
      connectionString: databaseUrl,
      connectionTimeoutMillis: 8000,
      // Certificats Neon signés par une CA publique : vérification activée
      ssl: { rejectUnauthorized: true },
    });
    // Neon ferme les connexions inactives : sans écouteur, l'erreur émise par
    // une connexion au repos ferait tomber toute la fonction
    pool.on('error', (error) => console.error('Connexion Postgres inactive perdue:', error.message));
  }
  return pool;
}

/**
 * Exécute `work(client)` dans une transaction, sur UNE connexion dédiée.
 * pool.query('BEGIN') ne convient pas : chaque pool.query peut partir sur une
 * connexion différente, et la transaction ne protégerait alors plus rien.
 */
async function withTransaction(work) {
  const client = await getPool().connect();
  let broken;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((rollbackError) => { broken = rollbackError; });
    throw error;
  } finally {
    // Une connexion qui n'a pas pu annuler est détruite, pas remise dans le pool
    client.release(broken);
  }
}

/** Réservé aux tests : injecte un pool factice à la place de la connexion réelle. */
function setPoolForTesting(fakePool) {
  pool = fakePool;
}

module.exports = { getPool, withTransaction, setPoolForTesting };
