import type { CrewFate } from '../sim/gameloop';
import type { CrewDossier } from '../sim/perception';
import { portrait } from './cast';
import { action, el } from './paper';
import { indexArchive, type Archive, type RecordLine } from './replay';
import { labels, subjects } from './timeline';
import { beforeOrder } from './orderfile';
import { pad, position, sectorName, type WatchFix } from './watch';

type Row = Pick<RecordLine, 'label' | 'text' | 'change' | 'movement'>;
interface Moment {
  turn: number;
  seen?: string;
  order?: WatchFix;
  known: Row[];
  actual: Row[];
}

const stamp = (turn: number) => 'T' + pad(turn);

// Only the ended-watch archive can supply a record. A public report is
// filed by the same subjects as Timeline. Actual events are indexed by
// explicit participant IDs. Being on the same tile proves neither.
function record(archive: Archive, frames: ReturnType<typeof indexArchive>['frames'],
  crew: CrewDossier[], member: CrewFate) {
  const turns = new Map<number, Moment>();
  function at(turn: number) {
    if (!turns.has(turn)) turns.set(turn, { turn, known: [], actual: [] });
    return turns.get(turn)!;
  }
  for (const [turn, reading] of archive.readings) {
    const contact = reading.contacts.find(m => m.id === member.id);
    if (reading.file?.id === member.id) at(turn).order = reading;
    if (contact) at(turn).seen = sectorName(contact.pos) + ' · ' + position(contact.pos);
  }
  for (const line of archive.lines) {
    if (!subjects(line, crew).some(m => m.id === member.id)) continue;
    at(line.turn).known.push({
      label: line.partnerId ? 'Check-in' : line.type ? labels[line.type] : line.category,
      text: line.message,
    });
  }
  for (const [turn, frame] of frames) {
    for (const row of frame.truth) {
      if (row.people?.includes(member.id)) at(turn).actual.push(row);
    }
  }
  return [...turns.values()].sort((a,b) => a.turn - b.turn);
}

function showFate(m: CrewFate) {
  const identity = !m.wasThing ? 'Human' : m.infectedOnTurn === 0 ? 'Thing at start'
    : m.infectedOnTurn === null ? 'Thing' : 'Converted ' + stamp(m.infectedOnTurn);
  return identity + ' / ' + (!m.alive ? 'Dead' : m.restrained ? 'Restrained' : 'Alive');
}

function chart(turns: Moment[], start: number, end: number, member: CrewFate) {
  const changed = member.wasThing && member.infectedOnTurn ? member.infectedOnTurn : undefined;
  const list = el('div', '', 'personnel-chart');
  function lane(label: string, kind: string, recorded: Moment[]) {
    const row = el('div');
    row.dataset.track = kind;
    const track = el('div', '', 'personnel-track');
    track.setAttribute('aria-hidden', 'true');
    for (const r of recorded) {
      const mark = el('i');
      mark.style.left = 100 * r.turn / (end || 1) + '%';
      if (kind === 'actual' && r.turn === changed) mark.className = 'change';
      track.append(mark);
    }
    row.append(el('b', label), track, el('span', String(recorded.length)));
    list.append(row);
  }
  lane('In sight', 'sight', turns.filter(t => t.seen));
  lane('Filed', 'known', turns.filter(t => t.known.length));
  lane('Actual', 'actual', turns.filter(t => t.actual.length));
  const dates = el('p', stamp(0) + '–' + stamp(end) + ' · Counts by turn · Sight records begin ' + stamp(start));
  if (changed) dates.append(el('b', ' · ◆ Converted ' + stamp(changed), 'personnel-change'));
  return [list, dates];
}

function column(title: string, rows: Row[], actual: boolean) {
  const side = el('div', '', actual ? 'personnel-actual' : 'personnel-known');
  side.append(el('h3', title));
  for (const row of rows) {
    const p = el('p');
    if (row.change) p.dataset.change = row.change;
    p.append(el('strong', row.label), ' · ' + row.text);
    side.append(p);
  }
  return side;
}

export function createPersonnel() {
  const panel = document.querySelector<HTMLDialogElement>('#personnel')!;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<T>('#personnel-' + id)!;
  const person = get<HTMLSelectElement>('crew');
  const scope = get<HTMLSelectElement>('scope');
  const summary = get('summary');
  const list = get('lines');
  const paper = get('paper');
  const count = get('count');
  const photo = get('photo');

  function show(archive: Archive, crew: CrewDossier[], selected: CrewFate,
    jump: (turn: number) => void, orders = false) {
    const members = archive.report.crew;
    person.replaceChildren(...members.map(m => new Option(m.name, m.id)));
    person.value = selected.id;
    scope.value = orders ? 'orders' : 'key';
    get('id').textContent = 'ID ' + archive.seed;
    const start = archive.readings.keys().next().value ?? archive.report.turns;
    const { frames } = indexArchive(archive);
    function draw() {
      const member = members[person.selectedIndex]!;
      portrait(photo, member.id);
      get('fate').textContent = showFate(member);
      const all = record(archive, frames, crew, member);
      summary.replaceChildren(...chart(all, start, archive.report.turns, member));
      const visible = all.filter(t => t.seen);
      const byOrder = scope.value === 'orders';
      if (byOrder) summary.append(el('p', 'Concern is the evidence score on file. Each order shows the most recent filings before you acted.'));
      const included = byOrder ? all.filter(t => t.order) :
        scope.value === 'all' ? all : scope.value === 'sight' ? visible :
        all.filter(t => t.known.length || t.actual.some(r => !r.movement) || t === visible[0] || t === visible.at(-1));
      const rows = document.createDocumentFragment();
      for (const frame of included) {
        const { turn, known, actual, seen, order } = frame;
        const item = el('div', '', 'personnel-entry');
        item.dataset.turn = String(turn);
        const review = action(stamp(turn) + ' ↗', () => jump(turn), 'reconstruction');
        review.setAttribute('aria-label', 'Review full turn ' + turn);
        item.append(review);
        const publicLog = column('What you knew', known, false);
        if (seen) publicLog.querySelector('h3')!.after(el('p', '● In sight / ' + seen, 'personnel-fix'));
        if (order?.file) {
          const issued = el('p', 'Order / ' + order.command, 'personnel-order');
          publicLog.querySelector('h3')!.after(issued);
          if (byOrder) issued.before(beforeOrder(order.file));
        }
        if (!order && !seen && !known.length) {
          publicLog.append(el('p', turn < start ? 'No named report. Position unavailable.' : 'No named report or sighting.', 'personnel-blank'));
        }
        const truth = column('Declassified', actual, true);
        if (!actual.length) truth.append(el('p', 'No event filed under this name.', 'personnel-blank'));
        item.append(publicLog, truth);
        rows.append(item);
      }
      if (!included.length) rows.append(el('p', byOrder ? 'No orders for this person on the recorded part of the watch.'
        : scope.value === 'sight' ? 'No sightings on this part of the tape.'
        : scope.value === 'key' && all.length ? 'Only routine movement. Select All entries to review it.'
        : 'No individual entries on file.', 'personnel-empty'));
      count.textContent = member.name + ' / ' + included.length + (included.length === 1 ? ' turn' : ' turns');
      list.replaceChildren(rows);
      paper.scrollTop = 0;
    }
    person.onchange = scope.onchange = draw;
    draw();
    panel.showModal();
  }

  function clear() {
    person.onchange = scope.onchange = null;
    person.replaceChildren();
    scope.value = 'key';
    for (const el of [summary, list, count, get('id'), get('fate')]) el.replaceChildren();
    photo.style.removeProperty('background-position');
  }
  panel.onclose = () => { if (!panel.open) clear(); };
  return { show, clear };
}
