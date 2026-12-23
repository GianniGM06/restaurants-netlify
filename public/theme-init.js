/* Applique le thème choisi avant le premier affichage (évite le flash). Sans
   choix enregistré, le CSS suit le réglage du système. Script classique et
   externe : compatible avec un CSP sans 'unsafe-inline'. */
(function () {
  var saved = localStorage.getItem('theme');
  if (saved === 'dark' || saved === 'light') document.documentElement.dataset.theme = saved;
})();
