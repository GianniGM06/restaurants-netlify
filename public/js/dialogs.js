/* Comportements communs des <dialog> : fermeture par [data-close] ou clic à côté,
   et demande de confirmation. Le piège à focus et Échap sont natifs. */

export function setupDialogs() {
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close]')) e.target.closest('dialog')?.requestClose();
  });
  for (const dialog of document.querySelectorAll('dialog')) {
    // Le clic doit commencer ET finir à côté : sélectionner du texte en
    // débordant de la fenêtre ne doit pas la fermer
    const isOutside = (e) => {
      const box = dialog.getBoundingClientRect();
      return e.target === dialog &&
        (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom);
    };
    let startedOutside = false;
    dialog.addEventListener('pointerdown', (e) => { startedOutside = isOutside(e); });
    dialog.addEventListener('click', (e) => {
      if (startedOutside && isOutside(e)) dialog.requestClose();
    });
    // requestClose() déclenche « cancel », que l'éditeur utilise pour prévenir
    // d'une saisie non enregistrée. Repli pour les navigateurs qui ne l'ont pas.
    dialog.requestClose ??= () => {
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    };
  }
}

/** Une fenêtre où `changed()` est vrai ne se ferme pas sans confirmation. Rend la question, à poser ailleurs au besoin. */
export function guardUnsaved(dialog, changed) {
  const mayLeave = async () => !changed() || confirmDialog({
    title: 'Abandonner ta saisie ?',
    text: 'Ce que tu as changé n\'est pas enregistré.',
    action: 'Abandonner',
  });
  dialog.oncancel = async (e) => {
    if (e.target !== dialog || !changed()) return;
    e.preventDefault();
    if (await mayLeave()) dialog.close();
  };
  return mayLeave;
}

/** Résout à true si l'utilisateur confirme. */
export function confirmDialog({ title, text, action }) {
  const dialog = document.getElementById('confirm');
  document.getElementById('confirm-title').textContent = title;
  document.getElementById('confirm-text').textContent = text;
  const ok = document.getElementById('confirm-ok');
  ok.textContent = action;
  return new Promise((resolve) => {
    let confirmed = false;
    ok.onclick = () => { confirmed = true; dialog.close(); };
    dialog.addEventListener('close', () => resolve(confirmed), { once: true });
    dialog.showModal();
  });
}
