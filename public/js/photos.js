/* Photos envoyées depuis l'appareil. Elles sont réduites avant l'envoi : plus
   légères à charger, et débarrassées des données cachées (position GPS, modèle). */

import { uploadPhoto } from './api.js';

export const MAX_PHOTOS = 10;
const MAX_SIDE = 1400;

async function shrink(file) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error(`« ${file.name} » n'est pas une photo lisible.`);
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  context.fillStyle = '#fff'; // un PNG transparent deviendrait noir
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise((resolve) => { canvas.toBlob(resolve, 'image/jpeg', 0.82); });
  if (!blob) throw new Error(`« ${file.name} » n'a pas pu être préparée.`);
  return blob;
}

/**
 * Envoie les fichiers un par un. En cas d'échec, `uploaded` garde ceux qui sont
 * passés : ils ne sont pas à renvoyer.
 * @returns {Promise<{ uploaded: { url: string, comment: string }[], error: Error|null }>}
 */
export async function sendPhotos(files, token, onProgress) {
  const uploaded = [];
  try {
    for (const [i, file] of files.entries()) {
      onProgress(files.length > 1 ? `Envoi ${i + 1} sur ${files.length}…` : 'Envoi…');
      const { url } = await uploadPhoto(await shrink(file), token);
      uploaded.push({ url, comment: '' });
    }
    return { uploaded, error: null };
  } catch (error) {
    return { uploaded, error };
  }
}
