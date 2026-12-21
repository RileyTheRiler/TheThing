import type { FieldDesk } from './field-data';
import { button, byId, link } from './sheet';

// Use Station's preview and exact same stale-tape check on the subsequent
// command. No storage keys, private notes or serialized data in this view.
export function fieldTapes(desk: FieldDesk, menu: () => void) {
  const { show, leave } = desk;
  const slot = byId('slot');
  const current = byId('watch-reading');
  const undo = button('undo');
  const load = button('load');

  function display() {
    const error = slot.classList.contains('fault');
    show({
      kind: 'tapes', title: 'Save & load', tag: 'Quick tape', back: menu,
      sub: 'Playing · ' + current.textContent, alert: error,
      message: Array.from(slot.childNodes, n => n.textContent?.trim()).filter(Boolean).join(' '),
      choices: [
        link('save', 'Save watch', () => confirm('save'), 'Quick tape'),
        !load.disabled && link('load', 'Load watch', () => confirm('load'), 'Quick tape'),
        link('library', 'Other tapes', leave(() => button('open-library').click()), 'A · B · C'),
        !undo.hidden && link('recover', 'Recover previous', () => confirm('undo'), byId('previous-reading').textContent!),
      ],
      tip: desk.hunches().length ? 'Tapes include notes. Your hunches stay with this watch and won’t load from tape.'
        : 'Saves stay in this browser. You can keep different watches on tapes A, B and C.',
    });
  }

  function confirm(action: 'load' | 'save' | 'undo') {
    const saving = action === 'save', recover = action === 'undo';
    const title = saving ? 'Save this watch?' : recover ? 'Recover previous?' : 'Load quick tape?';
    const warning = saving ? 'This replaces the quick tape and its notes.'
      : (recover ? 'Return to the previous watch.' : 'This replaces the current watch. Sight records restart on load.');
    const subject = recover ? byId('previous-reading').textContent
      : saving ? current.textContent : Array.from(slot.childNodes, n => n.textContent?.trim()).join(' ');
    const commit = () => {
      button(action).click();
      // A successful load has already closed this sheet and drawn the
      // new watch. A conflict or failed save belongs on this same page.
      if (byId('field-sheet').dataset.page === 'tape-confirm') display();
    };
    show({
      kind: 'tape-confirm', title, tag: 'Save & load', sub: subject!, back: display,
      message: warning,
      choices: [
        link('confirm', saving ? 'Write quick tape' : recover ? 'Recover' : 'Load tape', commit, undefined, 'risk'),
        link('cancel', 'Cancel', display),
      ],
    });
  }
  return () => { desk.previewTapes(); display(); };
}
