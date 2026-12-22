import { action } from './paper';

// The decision and quote are ordinary editable text. Do not encode a
// verdict, change a score, or add a new field to the watch envelope.
export function createNotes(notes: HTMLTextAreaElement) {
  const get = (id: string) => document.getElementById(id)!;
  const panel = get('citation') as HTMLDialogElement;
  const check = get('citation-check') as HTMLButtonElement;
  const aside = get('citation-aside') as HTMLButtonElement;
  const undo = get('undo-quote');
  const jump = get('jump-notes');
  const count = get('notes-count');
  const paper = panel.querySelector('.paper')!;

  function focus() {
    notes.focus({ preventScroll: true });
    get('file-notes').scrollIntoView({ block: 'nearest' });
    notes.scrollIntoView({ block: 'nearest' });
  }
  // Tabbing into a textarea may reveal only its caret, leaving most
  // of the writing area behind the crew file's fixed footer.
  notes.addEventListener('focus', () => notes.scrollIntoView({ block: 'nearest' }));
  jump.onclick = focus;

  function sync() {
    count.textContent = notes.value.length + ' / ' + notes.maxLength;
    jump.classList.toggle('has-text', !!notes.value);
    jump.setAttribute('aria-label', notes.value ? 'Edit watch notes' : 'Write watch notes');
    undo.hidden = true;
    undo.onclick = null;
  }
  notes.addEventListener('input', sync);

  function edit(value: string) {
    notes.value = value;
    notes.dispatchEvent(new Event('input', { bubbles: true }));
    focus();
    notes.setSelectionRange(value.length, value.length);
    notes.scrollTop = notes.scrollHeight;
  }

  function offer(name: string, stamp: string, text: string) {
    const before = notes.value;
    const space = notes.maxLength - before.length;
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    get('citation-name').textContent = name;
    get('citation-stamp').textContent = stamp;
    get('citation-text').textContent = text;

    function choice(button: HTMLButtonElement, decision: string) {
      const line = '[' + decision + '] ' + stamp + ' / ' + text;
      const addition = prefix + line;
      const duplicate = before.split('\n').includes(line);
      button.disabled = duplicate || addition.length > space;
      button.textContent = duplicate ? 'Already copied' : decision;
      button.onclick = () => {
        if (button.disabled) return;
        panel.close();
        edit(before + addition);
        // Undo applies only to the latest uninterrupted copy. Typing
        // even one character removes it, protecting the new draft.
        undo.hidden = false;
        undo.onclick = () => edit(before);
      };
      return !duplicate && addition.length > space;
    }
    const longCheck = choice(check, 'Recheck');
    const longAside = choice(aside, 'Set aside');
    get('citation-space').textContent = longCheck || longAside
      ? 'Insufficient space. Shorten your note to fit the complete quote.'
      : space + ' characters available';
    panel.showModal();
    paper.scrollTop = 0;
  }

  function reset() {
    for (const id of ['name', 'text', 'stamp', 'space']) get('citation-' + id).replaceChildren();
    check.onclick = aside.onclick = null;
    check.textContent = 'Recheck';
    aside.textContent = 'Set aside';
    check.disabled = aside.disabled = false;
  }
  panel.onclose = () => { if (!panel.open) reset(); };
  return {
    focus, sync,
    quote(name: string, stamp: string, text: string) {
      const button = action('Note', () => offer(name, stamp, text), 'citation');
      button.dataset.quote = stamp;
      button.setAttribute('aria-label', 'Copy ' + stamp + ' into notes for ' + name);
      return button;
    },
    clear() {
      panel.close();
      reset();
      sync();
      count.textContent = '';
    },
  };
}
