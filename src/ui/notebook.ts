import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { createAlibis } from './alibis';
import { action, el } from './paper';
import { portrait } from './cast';
import { quickFilters } from './channels';
import { locationRecord } from './dossier';
import type { MapReference } from './field';
import { findings, sources, type Finding } from './findings';
import { pad, position, sectorName, type Entry, type Note, type Sighting } from './watch';

interface Pages {
  view: PlayerView;
  seed: number;
  lines: readonly Entry[];
  notes: ReadonlyMap<CrewId, Note>;
  target: string;
  sightings: () => Sighting[];
}
interface Links {
  file: (id: CrewId, edit: boolean) => void;
  map: (point: MapReference) => void;
  turn: (turn: number) => void;
  flag: (id: CrewId, flagged: boolean) => void;
  choose: (id: CrewId) => (() => void) | undefined;
}

export function createNotebook(current: () => Pages, links: Links) {
  const panel = document.querySelector<HTMLDialogElement>('#notebook')!;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<T>('#' + id)!;
  const rows = get('book-rows');
  const modes = get('book-modes');
  const search = get<HTMLInputElement>('book-search');
  const crew = get<HTMLSelectElement>('book-crew');
  const source = get<HTMLSelectElement>('book-source');
  const turn = get<HTMLSelectElement>('book-turn');
  const order = get('book-order');
  const flags = get('book-flagged');
  const pair = get('book-pair');
  const left = get<HTMLSelectElement>('compare-left');
  const right = get<HTMLSelectElement>('compare-right');
  const count = get('book-count');
  const reset = get('book-reset');
  let records: Finding[] = [];
  let mode = 'records', oldest = false, flagged = false;
  let refresh = false, noteQuery = '', recordQuery = '';
  const stamp = (t: number) => 'T' + pad(t);

  source.add(new Option('All sources', ''));
  for (const [key, label] of Object.entries(sources)) source.add(new Option(label, key));
  const alibis = createAlibis(current, { file: fileButton, turn: links.turn, map: mapButton, choose: links.choose });
  const sync = quickFilters(modes, rows, {
    records: 'Findings', notes: 'Notes', compare: 'Compare', alibis: 'Alibis',
  }, next => {
    if (next === mode) return;
    if (mode === 'notes') noteQuery = search.value;
    else recordQuery = search.value;
    search.value = next === 'notes' ? noteQuery : recordQuery;
    if (next === 'compare' && crew.value) {
      left.value = crew.value;
      choose(left, right);
    }
    mode = next;
    draw();
  });

  function fileButton(m: CrewDossier, edit = false) {
    const button = action(edit ? 'Edit' : m.name, () => links.file(m.id, edit), 'file');
    button.dataset.file = m.id;
    button.setAttribute('aria-label', edit ? 'Edit notes for ' + m.name : 'Open ' + m.name + ' file');
    button.dataset.edit = String(edit);
    return button;
  }
  function mapButton(point: MapReference) {
    const button = action('Map', () => {
      links.map(point);
    });
    button.title = 'Show ' + point.label + ' on map';
    button.setAttribute('aria-label', button.title);
    button.dataset.fix = position(point.pos);
    return button;
  }
  function card(m: CrewDossier, compare: boolean) {
    const { notes, view } = current();
    const note = notes.get(m.id);
    const point = locationRecord(view, m);
    const item = el('div', '', 'book-file');
    item.dataset.person = m.id;
    const info = el('div', '', 'book-name');
    const name = fileButton(m);
    const photo = el('span', '', 'photo');
    portrait(photo, m.id);
    name.prepend(photo);
    info.append(name);
    if (point && !m.isPlayer) info.append(mapButton({ pos: point.pos, label: m.name + ' · ' + point.label }));
    item.append(info);
    const data = el('div', '', 'book-data');
    data.append(el('b', point ? point.label : 'No position recorded'));
    if (point) data.append(el('span', sectorName(point.pos) + ' · ' + position(point.pos)));
    const test = m.bloodTest;
    if (compare) {
      data.append(el('span', test ? 'Blood ' + stamp(test.turn) + ' / ' + test.verdict : 'No blood result'));
      if (!m.alive || m.restrained) data.append(el('b', m.alive ? 'Restrained' : 'Deceased'));
    }
    item.append(data);
    const controls = el('div', '', 'book-actions');
    const flag = action(note?.flagged ? 'Flagged' : 'Flag', () => {
      links.flag(m.id, !note?.flagged);
      redraw(flag);
    });
    flag.dataset.mark = m.id;
    flag.setAttribute('aria-label', 'Flag ' + m.name + ' for follow-up');
    flag.setAttribute('aria-pressed', String(!!note?.flagged));
    controls.append(fileButton(m, true), flag);
    item.append(controls);
    if (note?.text) {
      const copy = el('p', note.text, 'book-note');
      if (compare && (note.text.length > 90 || note.text.split('\n').length > 3)) {
        const long = el('details');
        long.append(el('summary', 'Read note'), copy);
        item.append(long);
      } else item.append(copy);
    }
    return item;
  }
  function record(entry: Finding, compare: boolean) {
    const line = el('div', '', 'book-entry');
    line.dataset.source = entry.source;
    line.dataset.turn = String(entry.turn);
    const title = el('div', '', 'book-heading');
    const time = stamp(entry.turn);
    if (entry.line) {
      const jump = action(time + ' ↗', () => links.turn(entry.turn), 'timeline');
      jump.setAttribute('aria-label', 'View turn ' + entry.turn + ' in timeline');
      title.append(jump);
    } else if (entry.source !== 'fix') title.append(el('b', time));
    title.append(el('strong', entry.tag));
    line.append(title, el('p', entry.text));
    const actions = el('div', '', 'book-actions');
    if (!compare) for (const m of entry.people) actions.append(fileButton(m));
    if (entry.about !== undefined) {
      const about = entry.about;
      const jump = action('Check ' + stamp(about), () => review(about));
      jump.dataset.about = String(about);
      jump.setAttribute('aria-label', 'Check alibis for turn ' + about);
      actions.append(jump);
    }
    if (entry.map) actions.append(mapButton(entry.map));
    if (actions.childElementCount) line.append(actions);
    if (compare) {
      const both = [left, right].every(select => entry.people.some(m => m.id === select.value));
      line.classList.add(both ? 'book-shared' : entry.people.some(m => m.id === left.value) ? 'book-left' : 'book-right');
      line.setAttribute('role', 'group');
      line.setAttribute('aria-label', entry.people.map(m => m.name).join(' and '));
    }
    return line;
  }

  // Keep the keyboard on the same action after sorting or returning from a
  // nested file. A filtered-out flag returns focus to the remaining list.
  function redraw(active: Element | null) {
    const top = rows.scrollTop;
    const key = active && rows.contains(active) ? active.getAttribute('aria-label') : null;
    const turn = active?.closest<HTMLElement>('[data-turn]')?.dataset.turn;
    draw();
    if (key) {
      const target = [...rows.querySelectorAll('button')].find(b =>
        b.getAttribute('aria-label') === key && b.closest<HTMLElement>('[data-turn]')?.dataset.turn === turn);
      (target ?? rows).focus({ preventScroll: true });
      rows.scrollTop = top;
      target?.scrollIntoView({ block: 'nearest' });
    }
  }
  function draw(about?: number) {
    sync(mode);
    const compare = mode === 'compare', list = mode === 'notes';
    const { view, notes } = current();
    search.placeholder = list ? 'Search notes' : 'Search findings';
    const query = search.value.toLowerCase().trim();
    const matches = (...words: string[]) => !query || words.join(' ').toLowerCase().includes(query);
    const marked = (m: CrewDossier) => !!notes.get(m.id)?.flagged;
    const nFlags = view.crew.filter(marked).length;
    modes.querySelector('[data-filter=notes]')!.textContent = 'Notes' + (nFlags ? ' *' + nFlags : '');
    crew.hidden = compare;
    flags.hidden = !list;
    source.hidden = turn.hidden = order.hidden = list;
    pair.hidden = !compare;
    panel.dataset.page = mode;
    search.hidden = get('book-filters').hidden = mode === 'alibis';
    alibis.display(mode === 'alibis', about);
    if (mode === 'alibis') return;
    flags.setAttribute('aria-pressed', String(flagged));
    order.setAttribute('aria-pressed', String(oldest));
    order.textContent = oldest ? 'Oldest ↑' : 'Newest ↓';
    const fragment = document.createDocumentFragment();
    let n = 0;
    if (list) {
      const people = view.crew.filter(m => (!crew.value || m.id === crew.value) && (!flagged || marked(m))
        && matches(m.name, m.role, notes.get(m.id)?.text ?? ''));
      const rank = (m: CrewDossier) => marked(m) ? 2 : notes.get(m.id)?.text ? 1 : 0;
      for (const person of people.sort((a, b) => rank(b) - rank(a))) fragment.append(card(person, false));
      n = people.length;
    } else {
      const ids = compare ? [left.value, right.value] : crew.value ? [crew.value] : [];
      if (compare) {
        const heads = el('div', '', 'book-heads');
        for (const id of ids) heads.append(card(view.crew.find(m => m.id === id)!, true));
        fragment.append(heads);
      }
      const visible = records.filter(item =>
        (!ids.length || item.people.some(m => ids.includes(m.id))) &&
        (!source.value || item.source === source.value) &&
        (!turn.value || String(item.turn) === turn.value) &&
        !(compare && item.source === 'fix' && !query && !turn.value && !source.value) &&
        matches(stamp(item.turn), item.tag, item.text, ...item.people.map(m => m.name)));
      visible.sort((a, b) => oldest ? a.turn-b.turn : b.turn-a.turn);
      // Within a comparison start a fresh pair of columns each turn, even
      // when only one person spoke. A shared entry is filed once, across both.
      let group: HTMLElement | undefined;
      for (const item of visible) {
        if (!compare) {
          fragment.append(record(item, false));
          continue;
        }
        if (group?.dataset.frame !== String(item.turn)) {
          group = el('div', '', 'book-comparison');
          group.dataset.frame = String(item.turn);
          fragment.append(group);
        }
        group.append(record(item, true));
      }
      if (!compare && records.every(r => r.source === 'fix') && visible.length) {
        fragment.prepend(el('p', 'Only sightings on file. Question nearby crew to record an account, or open Notes to flag a name.', 'book-intro'));
      }
      n = visible.length;
    }
    if (!n) {
      const prompt = list && flagged ? 'No flagged crew match. Clear “Flagged only” to see every file.'
        : compare && !query && !source.value && !turn.value ? 'No other findings on these two files.'
        : 'No matching entries. Reset the filters to review the watch.';
      fragment.append(el('p', prompt, 'book-empty'));
    }
    count.textContent = list ? n + ' on file' : n + (n === 1 ? ' entry' : ' entries');
    rows.replaceChildren(fragment);
    rows.scrollTop = 0;
  }

  function choose(changed: HTMLSelectElement, other: HTMLSelectElement) {
    if (other.value === changed.value) other.value = [...other.options].find(o => o.value !== changed.value)!.value;
  }
  left.onchange = () => { choose(left, right); draw(); };
  right.onchange = () => { choose(right, left); draw(); };
  search.oninput = crew.onchange = source.onchange = turn.onchange = () => draw();
  order.onclick = () => { oldest = !oldest; draw(); };
  flags.onclick = () => { flagged = !flagged; draw(); };
  reset.onclick = () => {
    if (mode === 'alibis') return alibis.reset();
    noteQuery = recordQuery = search.value = crew.value = source.value = turn.value = '';
    oldest = flagged = false;
    draw();
  };
  function clear() {
    records = [];
    alibis.clear();
    refresh = false;
    rows.replaceChildren();
    for (const select of [crew, left, right, turn]) select.replaceChildren();
    noteQuery = recordQuery = search.value = get('book-stamp').textContent = count.textContent = '';
    modes.querySelector('[data-filter=notes]')!.textContent = 'Notes';
  }
  panel.onclose = () => { if (!panel.open) clear(); };
  function show(focus?: { turn: number; source: keyof typeof sources }) {
    const { view, seed, lines, target } = current();
    records = findings(view, lines);
    const times = [...new Set(records.map(r => r.turn))].sort((a,b) => b-a);
    turn.replaceChildren(new Option('Turns', ''), ...times.map(t => new Option(stamp(t), String(t))));
    const options = () => view.crew.map(m => new Option(m.name, m.id));
    crew.replaceChildren(new Option('All crew', ''), ...options());
    left.replaceChildren(...options());
    right.replaceChildren(...options());
    const recent = records.filter(r => r.people.length === 2).sort((a,b) => b.turn-a.turn)[0]?.people;
    left.value = recent?.[0]?.id ?? (target || view.crew.find(m => !m.isPlayer)!.id);
    right.value = recent?.[1]?.id ?? view.crew.find(m => m.inSight && !m.isPlayer && m.id !== left.value)?.id
      ?? view.crew.find(m => !m.isPlayer && m.id !== left.value)!.id;
    choose(left, right);
    get('book-stamp').textContent = 'ID ' + seed + ' / T' + pad(view.turn);
    mode = 'records';
    noteQuery = recordQuery = search.value = source.value = '';
    if (focus && records.some(r => r.turn === focus.turn && r.source === focus.source)) {
      turn.value = String(focus.turn);
      source.value = focus.source;
    }
    oldest = flagged = refresh = false;
    draw();
    panel.showModal();
  }
  function review(about: number) {
    if (!panel.open) show();
    if (mode === 'notes') noteQuery = search.value;
    else recordQuery = search.value;
    search.value = recordQuery;
    mode = 'alibis';
    draw(about);
    rows.focus({ preventScroll: true });
  }
  return {
    show, clear, review,
    close: () => panel.close(),
    noteChanged() { refresh = panel.open; },
    resume() {
      if (!refresh || !panel.open) return;
      refresh = false;
      redraw(document.activeElement);
    },
  };
}
