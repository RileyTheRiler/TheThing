// These bindings are global during play. Keep native controls, Tab,
// dialog navigation and intentional button presses available throughout.
const control = document.getElementById('game-keys') as HTMLInputElement;

export const gameKeys = () => control.checked;

// A native button fires on pointer release or Space up. Another command
// can replace its binding while held. Compare the offered action itself,
// never a label or a target that could belong to a different watch.
export function guardCommandPress<T>(button: HTMLElement, binding: () => T) {
  let pointer: { action: T } | undefined;
  button.addEventListener('pointerdown', event => {
    if (event.isPrimary && event.button === 0) pointer = { action: binding() };
  });
  button.addEventListener('pointercancel', () => { pointer = undefined; });
  button.addEventListener('click', event => {
    // Keyboard, assistive activation and shortcut .click() are independent.
    if (!event.detail || !pointer) return;
    const { action } = pointer;
    pointer = undefined;
    if (action !== binding()) {
      event.preventDefault();
      event.stopImmediatePropagation();
    }
  }, true);

  let space: T;
  button.addEventListener('keydown', event => {
    if (event.key === ' ' && !event.repeat) space = binding();
  });
  button.addEventListener('keyup', event => {
    if (event.key === ' ' && space !== binding()) event.preventDefault();
  });
}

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
