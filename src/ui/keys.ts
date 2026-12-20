// These bindings are global during play. Keep native controls, Tab,
// dialog navigation and intentional button presses available throughout.
const control = document.getElementById('game-keys') as HTMLInputElement;

export const gameKeys = () => control.checked;

// Only apply to authored shortcut copy, never to a report or a player's words.
export function keyHints(text: string) {
  return gameKeys() ? text : text.replace(/\[[A-Z.?]\] /g, '').replace(/ \[[A-Z.?]\]/g, '');
}

export function bindGameKeys(update: () => void) {
  const bindings = [...document.querySelectorAll('button[aria-keyshortcuts]:not([data-section])')].map(node => ({
    node, keys: node.getAttribute('aria-keyshortcuts')!,
  }));
  function apply() {
    document.body.classList.toggle('shortcuts-off', !gameKeys());
    for (const { node, keys } of bindings) {
      if (gameKeys()) node.setAttribute('aria-keyshortcuts', keys);
      else node.removeAttribute('aria-keyshortcuts');
    }
  }
  apply();
  control.addEventListener('change', () => { apply(); update(); });
}
