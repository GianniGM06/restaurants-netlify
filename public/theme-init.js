/* Applique le thème choisi avant le premier affichage (évite le flash). Le
   carnet est sombre tant qu'on n'a pas choisi le clair. Script classique et
   externe : compatible avec un CSP sans 'unsafe-inline'. */
window.applyTheme = function (theme) {
  var light = theme === 'light';
  document.documentElement.dataset.theme = light ? 'light' : 'dark';
  // Couleur de la barre du navigateur : la même que --bg dans styles.css
  document.querySelector('meta[name="theme-color"]').content = light ? '#f4f1e8' : '#0c1d15';
};
window.applyTheme(localStorage.getItem('theme'));
