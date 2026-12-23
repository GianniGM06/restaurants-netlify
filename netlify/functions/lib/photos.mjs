/* Espace des photos du carnet, dans Netlify Blobs. Il est commun au site en ligne
   et aux aperçus : rien n'y efface de photo, un aperçu ne peut donc pas en retirer au site. */

import { randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';

export const MAX_BYTES = 4 * 1024 * 1024; // une photo fait environ 300 Ko

// Lecture stricte : une photo tout juste envoyée doit s'afficher aussitôt
export const photoStore = () => getStore({ name: 'photos', consistency: 'strong' });

/** Range une image et rend son adresse, à mettre dans la fiche. Null si ce n'est pas un JPEG. */
export async function savePhoto(image) {
  // Signature JPEG : le type annoncé ne prouve rien
  const [a, b, c] = new Uint8Array(image);
  if (a !== 0xff || b !== 0xd8 || c !== 0xff) return null;
  const id = randomUUID();
  await photoStore().set(id, image);
  return `/api/photo?id=${id}`;
}
