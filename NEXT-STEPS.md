# Suite

Ce qui reste après la refonte de décembre 2026, par ordre d'intérêt. L'historique des lots précédents est dans git.

1. **Compléter les fiches importées.** Sur 118 adresses : 115 sans vraie cuisine, 14 testées sans note, 31 notes à 4,0 pile (sans doute une valeur par défaut), 17 sans adresse, toutes à €€. Une vue « à compléter » pour les passer en revue vite.
2. **Photos.** Celles de Google Maps sont prêtes, il manque la clé (voir le README). Pour ses propres photos, aujourd'hui il faut héberger l'image ailleurs et coller son lien. Envoi direct, redimensionnement, stockage (Netlify Blobs).
3. **Connexion en un geste.** Remplacer le token à coller par « Se connecter avec GitHub » (OAuth) ou une clé d'accès.
4. **Sauvegarde automatique.** Export hebdomadaire par une fonction planifiée, en plus du bouton.
5. **Plusieurs visites par resto.** Garder l'historique des notes au lieu de remplacer la dernière.
6. **Lecture hors ligne complète.** Service worker, pour ouvrir l'appli sans réseau (les données de la dernière visite sont déjà gardées).

Décisions en vigueur : un seul propriétaire, lecture publique par lien, pas d'indexation par les moteurs de recherche.
