# Les restos de Gianni

Carnet de restaurants personnel : les adresses testées et notées, celles à essayer, et la carte. Tout le monde peut lire, seul le propriétaire peut modifier.

En ligne : https://gianni-resto.netlify.app

## Comment c'est fait

- **Interface** (`public/`) : HTML, CSS et modules JavaScript natifs. Pas de framework, pas de compilation, aucun CDN.
- **Serveur** (`netlify/functions/`) : fonctions Netlify, servies sous `/api/*`.
- **Données** : PostgreSQL chez Neon. Schéma dans `DB.sql`, rejouable sans risque.

| Fichier | Rôle |
| --- | --- |
| `public/js/app.js` | État, navigation (`#testes`, `#envies`, `#carte`, `#resto-<id>`), branchements |
| `public/js/views/` | Liste, fiche, filtres, formulaire, carte |
| `public/js/photos.js` | Réduction et envoi des photos |
| `public/js/place-photos.js` | Photo Google Maps par défaut |
| `public/js/model.js`, `filters.js`, `rating.js`, `geo.js` | Logique pure, testée |
| `public/js/html.js` | Gabarits `` html`…` `` : tout ce qui est interpolé est échappé |
| `netlify/functions/lib/` | Connexion, transactions, authentification, validation |

| Endpoint | Accès | Rôle |
| --- | --- | --- |
| `GET /api/get-restaurants` | public | Tout le carnet |
| `GET /api/place-photo?id=` | public | Photo Google Maps d'une fiche, si la clé est en place |
| `GET /api/photo?id=` | public | Une photo du carnet |
| `POST /api/photo` | token | Enregistre une photo JPEG, rend son adresse |
| `GET /api/session` | token | Vérifie que le token peut modifier |
| `POST /api/upsert-restaurant` | token | Crée ou modifie une fiche |
| `POST /api/delete-restaurant` | token | Supprime une fiche |
| `POST /api/save-restaurants` | token | **Remplace tout** le carnet (restauration) |

## Travailler en local

Node 22 ou plus.

```sh
npm install
npm test          # tests unitaires
npm run dev       # site et fonctions, via Netlify CLI
```

`npm run dev` a besoin d'une base. Crée un fichier `.env` (ignoré par git), de préférence avec une branche Neon de test plutôt que la base réelle :

```
DATABASE_URL=postgres://…
```

| Variable | Rôle | Défaut |
| --- | --- | --- |
| `NETLIFY_DATABASE_URL` ou `DATABASE_URL` | Connexion Neon | aucune, obligatoire |
| `ALLOWED_GITHUB_USERS` | Comptes GitHub autorisés à modifier, séparés par des virgules | `giannigm06` |
| `GOOGLE_PLACES_API_KEY` | Photo Google Maps des fiches sans photo | aucune, facultative |

## Photos

Depuis une fiche ou le formulaire, une fois connecté : « Ajouter des photos ». Elles sont réduites à 1400 px dans le navigateur, sans leurs données cachées (position GPS, appareil), puis rangées dans [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/). Rien à configurer.

- L'espace est commun au site en ligne et aux aperçus.
- Retirer une photo d'une fiche ne l'efface pas de cet espace.
- La sauvegarde JSON contient l'adresse des photos, pas les images.

### Photo Google Maps par défaut

Tes photos passent toujours devant. Sans clé, les fiches sans photo s'affichent en tuiles compactes. Avec une clé, chaque tuile restée à l'écran demande la photo de son lieu, une fois par visite. Rien n'est stocké (conditions de Google), et l'auteur est affiché.

1. Dans [Google Cloud](https://console.cloud.google.com/), créer un projet, y associer un compte de facturation et activer « Places API (New) ».
2. Créer une clé API et la restreindre à cette API.
3. **Plafonner les demandes de photos à 30 par jour** (page Quotas de l'API). Google offre [1 000 photos par mois](https://developers.google.com/maps/billing-and-pricing/pricing) et facture 7 $ les 1 000 au-delà ; une fois le plafond atteint, le carnet repasse en tuiles compactes jusqu'au lendemain.
4. Dans Netlify, ajouter la variable `GOOGLE_PLACES_API_KEY`, puis redéployer.

## Compléter les fiches

Une fois connecté : Filtres, « À compléter », puis « Compléter à la suite ». Chaque fiche enregistrée ouvre la suivante.

## Se connecter pour modifier

Menu, puis « Connexion de Gianni ». Il faut un [token GitHub](https://github.com/settings/personal-access-tokens/new) **sans aucune permission** : il sert seulement à prouver l'identité.

## Sauvegarder et restaurer

Chaque lundi, une copie part dans Netlify Blobs (espace `sauvegardes`, douze semaines gardées), téléchargeable depuis le tableau de bord Netlify. À la demande : menu, puis « Télécharger une sauvegarde ». Pour restaurer, le fichier se renvoie tel quel. **Tout ce qui n'est pas dedans est supprimé.**

```sh
curl -X POST https://gianni-resto.netlify.app/api/save-restaurants \
  -H "Authorization: Bearer $TOKEN_GITHUB" \
  -H "Content-Type: application/json" \
  --data @restos-2026-12-23.json
```

## Licences tierces

Police Jost (SIL OFL), icônes Lucide (ISC), Leaflet (BSD-2), fonds de carte © OpenStreetMap. Les textes sont à côté des fichiers.
