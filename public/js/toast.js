/* Messages brefs, annoncés aux lecteurs d'écran (la zone est un role="status"). */

export function toast(message, { type = 'info', duration = 4000, action } = {}) {
  const node = document.createElement('div');
  node.className = `toast ${type}`;
  const text = document.createElement('span');
  text.textContent = message;
  node.append(text);
  if (action) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = action.label;
    button.addEventListener('click', () => { node.remove(); action.onClick(); });
    node.append(button);
  }
  // Un <dialog> modal rend inerte tout ce qui est hors de lui : on s'y accroche
  const zone = document.getElementById('toasts');
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) || document.body;
  if (zone.parentElement !== host) host.append(zone);
  zone.append(node);
  setTimeout(() => node.remove(), duration);
}

// La zone suit : une fenêtre qui se ferme ne doit pas emporter ses messages
document.addEventListener('close', (e) => {
  const zone = document.getElementById('toasts');
  if (!e.target.open && e.target.contains(zone)) document.body.append(zone);
}, true);
