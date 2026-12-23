/* Copie, une seule fois, la photo de couverture Google Maps des fiches sans photo. */

const AT_ONCE = 3;

/**
 * @param {object[]} restaurants fiches sans photo
 * @param {(id: string) => Promise<object>} importOne rend la photo enregistrée
 * @param {{ onPhoto: (id: string, photo: object) => void, onProgress: (done: number) => void, isStopped: () => boolean }} options
 * @returns {Promise<{ added: number, without: string[], failed: string[], error: Error|null }>}
 *   `error` : panne qui vaut pour toutes les fiches (clé, plafond, connexion), la série s'est arrêtée
 */
export async function importPhotos(restaurants, importOne, { onPhoto, onProgress, isStopped }) {
  const queue = [...restaurants];
  const result = { added: 0, without: [], failed: [], error: null };
  let done = 0;
  const worker = async () => {
    while (queue.length > 0 && !result.error && !isStopped()) {
      const { id, name } = queue.shift();
      try {
        onPhoto(id, await importOne(id));
        result.added += 1;
      } catch (error) {
        if (error.status === 404) result.without.push(name);
        else if (error.status === 409) { /* une photo est arrivée entre-temps */ }
        else if (error.status === 502) result.failed.push(name);
        else result.error ??= error;
      }
      done += 1;
      onProgress(done);
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return result;
}
