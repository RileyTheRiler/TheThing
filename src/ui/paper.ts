export function el<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', cls = '') {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
export function action(label: string, run: () => void, dialog?: string) {
  const button = el('button', label);
  button.type = 'button';
  button.onclick = run;
  if (dialog) {
    button.setAttribute('aria-haspopup', 'dialog');
    button.setAttribute('aria-controls', dialog);
  }
  return button;
}
