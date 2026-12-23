# Suite

Ce qui reste après la refonte de décembre 2026, par ordre d'intérêt. L'historique des lots précédents est dans git.

1. **Photos prises au téléphone.** Aujourd'hui il faut héberger l'image ailleurs et coller son lien. Envoi direct, redimensionnement, stockage (Netlify Blobs).
2. **Connexion en un geste.** Remplacer le token à coller par « Se connecter avec GitHub » (OAuth) ou une clé d'accès.
3. **Sauvegarde automatique.** Export hebdomadaire par une fonction planifiée, en plus du bouton.
4. **Plusieurs visites par resto.** Garder l'historique des notes au lieu de remplacer la dernière.
5. **Lieux homogènes.** « 11e », « 11ème » et « Paris 11 » font trois filtres différents : les déduire de l'adresse.
6. **Lecture hors ligne complète.** Service worker, pour ouvrir l'appli sans réseau (les données de la dernière visite sont déjà gardées).

Décisions en vigueur : un seul propriétaire, lecture publique par lien, pas d'indexation par les moteurs de recherche.
