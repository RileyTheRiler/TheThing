import { getRoomNameAt } from '../sim/map';
import { action, el } from './paper';
import { modeLabel, pad, restore } from './watch';

type Watch = ReturnType<typeof restore>;
type Summary = Pick<Watch, 'seed' | 'preset' | 'mode' | 'view'>;
type Operation = 'store' | 'load' | 'erase';

const labels = ['A', 'B', 'C'];
const fileNotice = 'Local file. Tapes may disappear on reload.';
const key = (reel: string) => 'rose.library.v1.' + reel;
const station = ({ seed, view }: Summary) => 'ID ' + seed + ' / T' + pad(view.turn) + ' · ' + getRoomNameAt(view.player.pos);
const settings = ({ preset, mode, view }: Summary) => [preset, mode, view.ended ? 'Closed' : 'In progress'].join(' / ');

// A library label and one opaque tape share an atomic browser write. This
// UI wrapper is independent of the original quick slot and simulation schema.
function read(raw: string) {
  const { name, tape } = JSON.parse(raw);
  if (typeof name !== 'string' || name.length > 28 || !name.trim() || typeof tape !== 'string') throw Error();
  return { name, watch: restore(tape) };
}

interface Options {
  current: () => Summary;
  record: () => string;
  load: (watch: Watch) => void;
}

// Quick tape and library both preserve the running watch if the copy on
// disk has changed since the player read its label. Compare opaque tapes.
// An equal incident and turn can still have different actions or notes.
export function bindTapes(options: Options) {
  const quickKey = 'rose.watch.v3';
  const panel = document.getElementById('station-menu') as HTMLDialogElement;
  const slot = document.getElementById('slot')!;
  const load = document.getElementById('load') as HTMLButtonElement;
  const save = document.getElementById('save')!;
  const library = document.getElementById('open-library')!;
  const conflict = 'Tape changed. Current watch preserved. Review before choosing again.';
  let shown: string | null | undefined;

  function display(raw?: string | null, notice = '') {
    shown = raw;
    const missing = 'Tape unavailable or incompatible with this build.';
    let line = raw === null ? 'Tape empty.' : missing;
    let readable = false;
    if (raw != null) {
      try {
        const saved = restore(raw);
        const where = getRoomNameAt(saved.view.player.pos);
        line = `Incident ID ${saved.seed} / Turn ${saved.view.turn} / ${where} / ${saved.preset} / ${modeLabel[saved.mode]}`;
        readable = true;
      } catch {
        line = missing;
      }
    }
    load.disabled = !readable;
    slot.classList.toggle('fault', !!notice || (!readable && raw !== null));
    slot.textContent = line;
    // A file URL can lose its storage area even after a successful readback.
    if (location.protocol === 'file:') slot.append(el('b', fileNotice));
    if (notice) {
      slot.prepend(el('b', notice + ' '));
      // Stop a repeated keyboard activation on a newly changed tape.
      slot.focus({ preventScroll: true });
      slot.scrollIntoView({ block: 'start' });
    }
  }

  function unchanged() {
    const raw = localStorage.getItem(quickKey);
    if (raw === shown) return true;
    display(raw, conflict);
    return false;
  }

  save.onclick = () => {
    try {
      if (!unchanged()) return;
      const tape = options.record();
      localStorage.setItem(quickKey, tape);
      const stored = localStorage.getItem(quickKey);
      display(stored, stored === tape ? '' : conflict);
      if (!load.disabled && stored === tape) slot.prepend('Saved / ');
    } catch {
      display(shown, 'Save failed. Check browser storage.');
    }
  };
  load.onclick = () => {
    let saved;
    try {
      if (!unchanged()) return;
      saved = restore(shown!);
    } catch {
      display(undefined, 'Load failed. Current watch preserved.');
      return;
    }
    options.load(saved);
  };
  library.onclick = createLibrary(options);
  panel.addEventListener('close', () => { if (!panel.open) shown = undefined; });
  return (previous?: Summary) => {
    try {
      display(localStorage.getItem(quickKey));
    } catch {
      display();
    }
    document.getElementById('watch-reading')!.textContent = station(options.current());
    document.getElementById('previous-reading')!.textContent = previous ? station(previous) : '';
  };
}

function createLibrary({ current, record, load }: Options) {
  const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const panel = find<HTMLDialogElement>('library');
  const tray = find('tape-rack');
  const choice = find('tape-choice');
  const name = find<HTMLInputElement>('tape-name');
  const status = find('tape-status');
  const back = find<HTMLButtonElement>('tape-back');
  const confirm = find<HTMLButtonElement>('tape-confirm');
  let pending: { reel: string; raw: string | null; task: Operation; source: HTMLButtonElement } | undefined;

  function announce(message: string, warning = false) {
    status.classList.toggle('fault', warning);
    status.textContent = message;
  }
  function choose(reel: string, raw: string | null, task: Operation, source: HTMLButtonElement, title: string) {
    pending = { reel, raw, task, source };
    const store = task === 'store';
    const label = store ? (raw === null ? 'Record' : 'Replace') : task === 'load' ? 'Load' : 'Erase';
    const detail = store ? (raw === null ? 'Include the current watch and notes.' : 'Permanently overwrite this tape and its notes.')
      : task === 'load' ? 'Replace the current watch. Sight records restart on load.'
      : 'Permanently erase this tape and its notes.';
    find('tape-intent').textContent = label + ' tape ' + reel;
    find('tape-subject').textContent = title;
    name.placeholder = 'Watch ' + reel;
    name.value = '';
    name.parentElement!.hidden = !store;
    confirm.classList.toggle('caution', raw !== null && task !== 'load');
    confirm.hidden = false;
    // Keep the destination visible when a keyboard covers the heading.
    confirm.textContent = label + ' ' + reel;
    back.textContent = 'Cancel';
    tray.hidden = true;
    choice.hidden = false;
    choice.scrollTop = 0;
    announce(detail);
    if (store) name.focus();
    else back.focus();
  }

  function slot(reel: string, raw: string | null) {
    const item = el('li', '', 'tape');
    item.dataset.reel = reel;
    let title = 'Empty';
    let line = 'Available for recording';
    let detail = '';
    let canLoad = false;
    if (raw !== null) {
      try {
        const saved = read(raw);
        title = saved.name;
        line = station(saved.watch);
        detail = settings(saved.watch);
        canLoad = true;
      } catch {
        title = 'Tape unreadable';
        line = 'Damaged or incompatible with this build.';
      }
    }
    item.dataset.state = raw === null ? 'empty' : canLoad ? 'ready' : 'fault';
    const spine = el('span', reel, 'tape-spine');
    spine.setAttribute('aria-hidden', 'true');
    const text = el('div', '', 'tape-text');
    const heading = el('h3', title);
    heading.setAttribute('aria-label', 'Tape ' + reel + ' · ' + title);
    text.append(heading, el('p', line));
    if (detail) text.append(el('span', detail));
    const controls = el('div', '', 'tape-controls');
    const subject = raw === null ? 'Empty tape' : [title, line, detail].filter(Boolean).join(' · ');
    function button(label: string, task: Operation) {
      const b = action(label, () => choose(reel, raw, task, b, subject));
      b.dataset.tape = task;
      b.setAttribute('aria-label', label + ' tape ' + reel);
      controls.append(b);
    }
    if (canLoad) button('Load', 'load');
    button(raw === null ? 'Record' : 'Replace', 'store');
    if (raw !== null) button('Erase', 'erase');
    item.append(spine, text, controls);
    return item;
  }

  function refresh(message: string, fault = false, focus?: string) {
    clear();
    try {
      tray.replaceChildren(...labels.map(reel => slot(reel, localStorage.getItem(key(reel)))));
      announce(message, fault);
    } catch {
      tray.replaceChildren(el('li', 'Browser storage is unavailable. Your current watch is still in memory.'));
      announce('Cannot read the library.', true);
    }
    tray.scrollTop = 0;
    if (focus) {
      const button = tray.querySelector<HTMLButtonElement>('[data-reel="' + focus + '"] [data-tape=store]');
      (button ?? back).focus();
      button?.scrollIntoView({ block: 'nearest' });
    }
  }

  function clear() {
    pending = undefined;
    name.value = '';
    choice.hidden = confirm.hidden = true;
    find('tape-subject').textContent = '';
    tray.hidden = false;
    back.textContent = 'Back';
  }

  function cancel() {
    const button = pending?.source;
    clear();
    announce('No changes made.');
    button?.focus();
    button?.scrollIntoView({ block: 'nearest' });
  }
  back.onclick = () => pending ? cancel() : panel.close();
  // Native cancel can become non-cancelable on successive close requests.
  // Handle the keyboard inside the edit surface, keeping Back for touch.
  panel.onkeydown = event => {
    if (event.key !== 'Escape' || event.isComposing || !pending) return;
    event.preventDefault();
    cancel();
  };
  panel.oncancel = event => {
    if (!pending) return;
    event.preventDefault();
    cancel();
  };
  panel.onclose = () => {
    if (panel.open) return;
    clear();
    tray.replaceChildren();
    find('tape-active').textContent = '';
    announce('');
  };

  // Read again after the prompt. A full disk, denied storage or a changed
  // slot in another tab must not replace the running watch.
  confirm.onclick = () => {
    if (!pending) return;
    const { reel, raw, task } = pending;
    let resumed: Watch | undefined;
    try {
      if (localStorage.getItem(key(reel)) !== raw) {
        refresh('Tape ' + reel + ' changed. Review it again.', true, reel);
        return;
      }
      if (task === 'load') {
        if (!raw) throw Error();
        resumed = read(raw).watch;
      } else if (task === 'erase') {
        localStorage.removeItem(key(reel));
      } else {
        const label = name.value.trim() || name.placeholder;
        const tape = record();
        localStorage.setItem(key(reel), JSON.stringify({ name: label, tape }));
      }
    } catch {
      announce(task === 'store' ? 'Recording failed. Check available storage.' : 'Tape unavailable. Current watch preserved.', true);
      return;
    }
    if (resumed) {
      panel.close();
      load(resumed);
    } else {
      refresh('Tape ' + reel + (task === 'erase' ? ' erased.' : ' recorded.'), false, reel);
    }
  };
  return () => {
    const active = current();
    find('tape-active').textContent = station(active) + ' · ' + settings(active);
    refresh(location.protocol === 'file:' ? fileNotice : 'Stored in this browser only.');
    panel.showModal();
  };
}
