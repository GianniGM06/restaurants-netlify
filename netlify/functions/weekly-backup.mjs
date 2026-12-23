/* Sauvegarde du carnet, chaque lundi à 4 h (UTC), dans Netlify Blobs.
   Même format que « Télécharger une sauvegarde » : le fichier se renvoie tel quel
   à /api/save-restaurants. Netlify ne lance cette fonction que sur le site en ligne. */

import 'pg'; // sans cette ligne, Netlify ne l'embarque pas : il ne voit pas le require() de lib/db.js
import { getStore } from '@netlify/blobs';
import notebook from './get-restaurants.js';

export const KEPT = 12; // environ trois mois

export default async () => {
  const response = await notebook.handler({ httpMethod: 'GET' });
  if (response.statusCode !== 200) throw new Error('Carnet illisible : pas de sauvegarde cette semaine');
  const { tested, wishlist, cuisineTypes } = JSON.parse(response.body);
  // Un carnet vide trahit une panne : il ne doit pas chasser les bonnes sauvegardes
  if (tested.length + wishlist.length === 0) throw new Error('Carnet vide : pas de sauvegarde cette semaine');

  const store = getStore({ name: 'sauvegardes', consistency: 'strong' });
  const exportedAt = new Date().toISOString();
  await store.setJSON(`restos-${exportedAt.slice(0, 10)}.json`, { exportedAt, confirmReplace: true, tested, wishlist, cuisineTypes });

  const { blobs } = await store.list();
  const old = blobs.map(({ key }) => key).sort().slice(0, -KEPT);
  await Promise.all(old.map((key) => store.delete(key)));
};

export const config = { schedule: '0 4 * * 1' };
