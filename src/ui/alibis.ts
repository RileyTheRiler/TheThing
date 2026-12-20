import type { CrewDossier, PlayerView } from '../sim/perception';
import type { Contradiction, CrewId, CrewStatement, PhysicalClue, RoomId } from '../sim/types';
import { locationRecord } from './dossier';
import { portrait } from './cast';
import { markClaims, plot } from './diagram';
import type { MapReference } from './field';
import { action, el } from './paper';
import { station } from './station';
import { pad, position, sectorName, type Entry, type Sighting } from './watch';

interface RecordSet {
  turn: number;
  statements: CrewStatement[];
  conflicts: Contradiction[];
  traces: PhysicalClue[];
  sight?: Sighting;
}

interface Pages {
  view: PlayerView;
  lines: readonly Entry[];
  sightings: () => Sighting[];
}

interface Links {
  file: (m: CrewDossier) => HTMLButtonElement;
  map: (point: MapReference) => HTMLButtonElement;
  turn: (turn: number) => void;
  choose: (id: CrewId) => (() => void) | undefined;
}

const stamp = (t: number) => 'T' + pad(t);
const place = (room: RoomId | null) => station.rooms.find(r => r.id === room)?.name ?? 'Corridor';

// File by the turn described, not the turn the report reached the player.
// A joint conflict appears in two dossiers. Draw it once, without inferring
// any other disagreement, assigning anonymous tracks or filling sight gaps.
function collect({ view, sightings }: Pages) {
  const turns = new Map<number, RecordSet>();
  function at(turn: number) {
    if (!turns.has(turn)) turns.set(turn, { turn, statements: [], conflicts: [], traces: [] });
    return turns.get(turn)!;
  }
  for (const sight of sightings()) at(sight.turn).sight = sight;
  for (const m of view.crew) {
    for (const s of m.statements) at(s.aboutTurn).statements.push(s);
    for (const c of m.contradictions) {
      const list = at(c.aboutTurn).conflicts;
      if (!list.some(p => p.turn === c.turn && p.kind === c.kind && p.message === c.message
          && p.crewIds.join() === c.crewIds.join())) list.push(c);
    }
    for (const c of m.physicalClues) at(c.placedTurn).traces.push(c);
  }
  return [...turns.values()].sort((a, b) => a.turn - b.turn);
}

// A name in a statement is a lead. Keep its speaker and date above it.
// Navigation always uses the named person's own recorded position, never
// the place another crew member attributed to them.
function namedContact(m: CrewDossier, view: PlayerView, links: Links) {
  const row = el('div', '', 'alibi-contact');
  row.dataset.named = m.id;
  const file = links.file(m);
  const photo = el('span', '', 'photo');
  portrait(photo, m.id);
  file.prepend(photo);
  row.append(file);
  const choose = links.choose(m.id);
  const point = locationRecord(view, m);
  if (choose) {
    const select = action('Select ' + m.name, choose);
    select.title = 'In reach · select ' + m.name + ' · no turn';
    select.setAttribute('aria-controls', 'target');
    row.append(select);
  } else if (point) {
    const map = links.map({ pos: point.pos, label: m.name + ' · ' + point.label });
    map.textContent = 'Map · ' + point.label;
    row.append(map);
  } else row.append(el('span', 'No position recorded'));
  return row;
}

function render(frame: RecordSet, { view, lines }: Pages, links: Links) {
  const { turn, sight, conflicts, statements, traces } = frame;
  const member = (id: string) => view.crew.find(m => m.id === id)!;
  function filed(label: string, at: number) {
    const time = label + ' ' + stamp(at);
    if (!lines.some(e => e.turn === at)) return el('b', time);
    const b = action(time + ' ↗', () => links.turn(at), 'timeline');
    b.dataset.filed = String(at);
    b.setAttribute('aria-label', time + ' · Review turn ' + at + ' in timeline');
    return b;
  }
  const page = el('div', '', 'alibi-page');
  page.dataset.frame = String(turn);
  const heading = el('div', '', 'alibi-head');
  heading.append(el('strong', 'Turn in question / ' + stamp(turn)), filed('Log', turn));
  const papers = el('div', '', 'alibi-papers');
  for (const c of conflicts) {
    const item = el('div', '', 'alibi-conflict');
    item.dataset.conflict = c.kind;
    const title = el('div', '', 'book-heading');
    title.append(el('strong', c.kind + ' conflict'), filed('Filed', c.turn));
    item.append(title, el('p', c.message));
    papers.append(item);
  }
  papers.append(el('h3', 'Statements about ' + stamp(turn)));
  if (!statements.length) papers.append(el('p', 'No account on file for this turn. Question crew in range to collect statements.', 'book-intro'));
  for (const s of [...statements].sort((a, b) => a.turn - b.turn)) {
    const item = el('div', '', 'alibi-statement');
    item.dataset.speaker = s.speakerId;
    item.dataset.turn = String(s.turn);
    const byline = el('div', '', 'book-heading');
    byline.append(links.file(member(s.speakerId)), filed('Spoke', s.turn));
    const company = s.claimedCompanions.map(id => member(id).name).join(', ');
    const claim = place(s.claimedRoom) + ' · ' + (company ? 'with ' + company : 'no companions named');
    item.append(byline, el('strong', claim), el('p', s.text));
    const witness = sight?.contacts.find(p => p.id === s.speakerId);
    if (witness) {
      const where = sectorName(witness.pos) + ' / ' + position(witness.pos);
      item.append(el('p', 'Seen ' + stamp(turn) + ' · ' + where, 'alibi-glance'));
    }
    const named = s.claimedCompanions.map(member).filter(m => !m.isPlayer && m.id !== s.speakerId);
    if (named.length) {
      item.append(el('b', 'Named by ' + member(s.speakerId).name + ' / files at ' + stamp(view.turn)));
      for (const m of named) item.append(namedContact(m, view, links));
    }
    papers.append(item);
  }
  if (traces.length) papers.append(el('h3', 'Trace locations at ' + stamp(turn)));
  for (const c of traces) {
    const item = el('div', '', 'alibi-trace');
    item.dataset.trace = c.kind;
    item.dataset.turn = String(c.turn);
    const byline = el('div', '', 'book-heading');
    byline.append(links.file(member(c.crewId)), filed('Seen', c.turn));
    item.append(byline, el('strong', place(c.placedRoom) + ' · ' + c.kind.replaceAll('_', ' ').toLowerCase()), el('p', c.detail));
    papers.append(item);
  }

  const field = el('div', '', 'alibi-sight');
  field.append(el('h3', 'Your sight record / ' + stamp(turn)));
  if (!sight) {
    field.append(el('p', 'No sight record. This turn predates the loaded watch.', 'book-intro'));
  } else {
    const own = view.crew.find(m => m.isPlayer)!;
    const observed = [{ id: own.id, name: own.name, pos: sight.pos }, ...sight.contacts];
    for (const m of observed) {
      const point = el('div', '', 'alibi-point');
      point.dataset.seen = m.id;
      const line = el('div');
      line.append(el('strong', (m.id === own.id ? '■ You' : '● ' + m.name) + ' / ' + position(m.pos)), el('p', sectorName(m.pos)));
      point.append(line, links.map({ pos: m.pos, label: m.name + ' · In sight ' + stamp(turn) }));
      field.append(point);
    }
    if (!sight.contacts.length) field.append(el('p', 'No crew in sight.', 'book-intro'));
    const chart = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    chart.setAttribute('class', 'diagram');
    chart.setAttribute('aria-hidden', 'true');
    plot(chart, { player: sight.pos, doors: sight.doors, contacts: sight.contacts.map(m => m.pos) });
    const claimed = statements.flatMap(s => s.claimedRoom ? [s.claimedRoom] : []);
    markClaims(chart, claimed, observed.map(p => p.pos));
    field.append(chart);
    if (claimed.length) field.append(el('p', 'Dashed outline / claimed room', 'alibi-key'));
  }
  page.append(heading, papers, field);
  return page;
}

export function createAlibis(current: () => Pages, links: Links) {
  const find = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const tools = find('alibi-tools');
  const rows = find('book-rows');
  const count = find('book-count');
  const scope = find<HTMLSelectElement>('alibi-scope');
  const crew = find<HTMLSelectElement>('alibi-crew');
  const turns = find<HTMLSelectElement>('alibi-turn');
  const back = find<HTMLButtonElement>('alibi-prev');
  const next = find<HTMLButtonElement>('alibi-next');
  let records: RecordSet[] = [], visible: RecordSet[] = [];

  function draw() {
    const index = turns.selectedIndex;
    const frame = visible[index];
    back.disabled = index < 1;
    next.disabled = index < 0 || index === visible.length - 1;
    turns.disabled = !frame;
    count.textContent = frame ? stamp(frame.turn) + ' · ' + (index + 1) + ' / ' + visible.length : 'No turns';
    rows.replaceChildren(frame ? render(frame, current(), links)
      : el('p', 'No matching turns. Select All turns or change the crew filter.', 'book-empty'));
    rows.scrollTop = 0;
  }

  function filter(requested?: number) {
    const subject = crew.value;
    const named = (id: string) => !subject || id === subject;
    const own = current().view.crew.find(m => m.isPlayer)!;
    visible = records.filter(r => {
      const dispute = r.conflicts.some(c => c.crewIds.some(named));
      if (dispute || scope.value === 'conflicts') return dispute;
      const account = r.statements.some(s => named(s.speakerId) || s.claimedCompanions.some(named));
      if (account || scope.value === 'statements') return account;
      return !subject || r.traces.some(t => named(t.crewId)) ||
        (r.sight && (named(own.id) || r.sight.contacts.some(c => named(c.id))));
    });
    turns.replaceChildren(...visible.map(r => new Option(
      stamp(r.turn) + (r.conflicts.length ? ' · Conflict' : r.statements.length ? ' · Statement' : r.traces.length ? ' · Trace' : ' · Sight'),
      String(r.turn),
    )));
    if (!visible.length) turns.add(new Option('No turns', ''));
    const index = visible.findIndex(r => r.turn === requested);
    turns.selectedIndex = index < 0 ? Math.max(0, visible.length - 1) : index;
    draw();
  }
  function reset(about?: number) {
    const pages = current();
    records = collect(pages);
    crew.replaceChildren(new Option('All crew', ''), ...pages.view.crew.map(m => new Option(m.name, m.id)));
    // Open the turn described in the most recent interview, even if
    // that statement is about an earlier shift than the one before it.
    const latest = records.flatMap(r => [...r.statements, ...r.conflicts]).sort((a, b) => b.turn - a.turn)[0];
    scope.value = about === undefined && latest ? 'statements' : 'all';
    filter(about ?? latest?.aboutTurn);
  }
  function move(offset: number) {
    turns.selectedIndex += offset;
    draw();
    if ((offset < 0 ? back : next).disabled) turns.focus({ preventScroll: true });
  }
  back.onclick = () => move(-1);
  next.onclick = () => move(1);
  turns.onchange = draw;
  scope.onchange = crew.onchange = () => filter(visible[turns.selectedIndex]?.turn);
  return {
    reset,
    display(active: boolean, about?: number) {
      tools.hidden = !active;
      if (!active) return;
      if (records.length && about === undefined) draw();
      else reset(about);
    },
    clear() {
      records = [];
      visible = [];
      crew.replaceChildren();
      turns.replaceChildren();
    },
  };
}
