# Suite

Ce qui reste après la refonte de décembre 2026, par ordre d'intérêt. L'historique des lots précédents est dans git.

1. **Compléter les fiches importées.** Les cuisines sont classées. Restent, au 23 décembre 2026 : 11 adresses testées sans note, 31 notes à 4,0 pile (sans doute une valeur par défaut), des adresses manquantes, et toutes les fiches à €€. La vue « À compléter » les passe en revue.
2. **Ménage des photos.** Effacer de Netlify Blobs celles qu'aucune fiche n'utilise plus, et les inclure dans la sauvegarde.
3. **Connexion en un geste.** Remplacer le token à coller par « Se connecter avec GitHub » (OAuth) ou une clé d'accès.
4. **Plusieurs visites par resto.** Garder l'historique des notes au lieu de remplacer la dernière.
5. **Lecture hors ligne complète.** Service worker, pour ouvrir l'appli sans réseau (les données de la dernière visite sont déjà gardées).

Décisions en vigueur : un seul propriétaire, lecture publique par lien, pas d'indexation par les moteurs de recherche.
