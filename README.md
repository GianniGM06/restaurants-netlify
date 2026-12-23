# Les restos de Gianni

Carnet de restaurants personnel : les adresses testées, celles à essayer, et la carte. Tout le monde peut lire, seul le propriétaire peut modifier.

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
| `public/js/import-photos.js` | Copie des photos Google Maps, une seule fois |
| `public/js/favorites.js` | Aspects des coups de cœur et leur affichage |
| `public/js/model.js`, `filters.js`, `geo.js` | Logique pure, testée |
| `public/js/html.js` | Gabarits `` html`…` `` : tout ce qui est interpolé est échappé |
| `netlify/functions/telegram.mjs`, `lib/nearby.mjs` | Bot Telegram, et choix des restos autour d'un point |
| `netlify/functions/lib/` | Connexion, transactions, authentification, validation |

| Endpoint | Accès | Rôle |
| --- | --- | --- |
| `GET /api/get-restaurants` | public | Tout le carnet |
| `GET /api/photo?id=` | public | Une photo du carnet |
| `POST /api/import-photo` | token | Copie la photo Google Maps d'une fiche sans photo |
| `POST /api/photo` | token | Enregistre une photo JPEG, rend son adresse |
| `GET /r/<id>` | public | L'appli ouverte sur un resto, avec son aperçu pour les messageries |
| `POST /api/telegram` | Telegram | Messages reçus par le bot |
| `GET /api/telegram` | public | Relie le bot au site, sans effet s'il l'est déjà |
| `GET /api/session` | token | Vérifie que le token peut modifier |
| `POST /api/upsert-restaurant` | token | Crée ou modifie une fiche |
| `POST /api/save-favorites` | token | Pose ou retire un coup de cœur |
| `POST /api/save-top` | token | Remplace le top 5 |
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
| `TELEGRAM_BOT_TOKEN` | Token du bot donné par BotFather. Secret | aucune, le bot est éteint sans elle |

## Top 5 et coups de cœur

Tous les restos testés sont bons : il n'y a pas de note. À la place :

- **Le top 5**, choisi à la main et rangé dans l'ordre. Il ouvre la page « Testés ».
- **Les coups de cœur** : nourriture, boissons, accueil, lieu, prix. Une fiche peut n'en avoir aucun.
- **Le commentaire**, sur la tuile et en tête de la fiche.

Une fois connecté, menu : « Mon top 5 » et « Mes coups de cœur » (tous les restos testés sur une page). Les coups de cœur se changent aussi depuis chaque fiche.

Sur une envie, « Je l'ai testé » ne demande que l'essentiel : coups de cœur, ce qu'il faut y prendre (le commentaire de la fiche) et une photo. La date du jour est déjà mise, le reste est replié.

Pour ajouter un aspect : `ASPECTS` dans `public/js/favorites.js` **et** dans `netlify/functions/lib/validate.js`.

Les anciennes notes sur 5 restent dans la table `ratings`, que l'appli ne lit plus et ne modifie plus.

## Photos

Depuis une fiche ou le formulaire, une fois connecté : « Ajouter des photos ». Elles sont réduites à 1400 px dans le navigateur, sans leurs données cachées (position GPS, appareil), puis rangées dans [Netlify Blobs](https://docs.netlify.com/build/data-and-storage/netlify-blobs/). Rien à configurer.

- Les tuiles chargent une version réduite, faite par Netlify (`/.netlify/images`). La fiche montre l'original.
- L'espace est commun au site en ligne et aux aperçus.
- Retirer une photo d'une fiche ne l'efface pas de cet espace.
- La sauvegarde JSON contient l'adresse des photos, pas les images.

### Récupérer les photos Google Maps

Une fois connecté : menu, « Récupérer les photos Google Maps ». L'appli demande une clé Google et copie une photo par resto sans photo, avec le nom de son auteur en légende. Ensuite, plus aucun appel à Google.

1. Dans [Google Cloud](https://console.cloud.google.com/), créer un projet avec un compte de facturation, activer « Places API (New) » et créer une clé limitée à cette API. [1 000 photos par mois](https://developers.google.com/maps/billing-and-pricing/pricing) sont gratuites.
2. Coller la clé dans la fenêtre. Elle n'est enregistrée nulle part.
3. Supprimer la clé dans Google Cloud une fois la copie finie.

Les conditions de Google n'autorisent pas à conserver ces photos, et elles appartiennent à leurs auteurs. Pour en retirer une : « Modifier », puis l'enlever de la fiche.

## Partager un resto

« Partager » envoie `/r/<id>` : la messagerie montre le nom, la photo, « Testé par Gianni » ou « pas encore testé », et le commentaire. L'appli s'ouvre ensuite sur `#resto-<id>`. Les anciens liens marchent toujours, sans aperçu propre au resto.

La fonction `restaurant-page.mjs` sert `public/index.html` en remplaçant ses balises, de `<title>` à `og:type` : garder cet ordre, et des chemins absolus dans la page.

## Le bot Telegram

On lui envoie sa position (ou on écrit un quartier de Paris), on choisit une cuisine ou « Peu importe », il propose trois restos : photo, commentaire, lien vers la fiche et vers Google Maps.

- Il cherche à 3 km, et jusqu'à 30 km s'il y a moins de trois adresses. À moins de 500 m d'écart, un resto testé passe devant une envie.
- La position n'est pas enregistrée : elle voyage dans les boutons de la conversation. Un quartier écrit est envoyé à OpenStreetMap pour être situé.
- N'importe qui peut lui écrire, comme n'importe qui peut lire le carnet.

Mise en route : créer un bot avec [BotFather](https://t.me/BotFather), mettre son token dans `TELEGRAM_BOT_TOKEN` chez Netlify, mettre en ligne, puis ouvrir une fois `/api/telegram`. Changer de token demande de refaire les trois dernières étapes.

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
