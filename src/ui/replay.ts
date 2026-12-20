import type { Coord, CrewId, SimEvent } from '../sim/types';
import { quickFilters } from './channels';
import { floor, markTraces } from './diagram';
import { station } from './station';
import { labels } from './timeline';
import { recordedPath, routeCaption, showOrder } from './watchplot';
import { pad, position as coord, type Entry, type start } from './watch';

export type Archive = NonNullable<ReturnType<typeof start>['reconstruction']>;
export type RecordLine = {
  label: string;
  text: string;
  key: boolean;
  change?: string;
  prior?: { turn: number; label: string }[];
  summary?: boolean;
  people?: CrewId[];
  movement?: boolean;
};
type Frame = { known: RecordLine[]; truth: RecordLine[]; markers: Coord[]; revised?: boolean };

const turningPoints = new Set<Entry['type']>([
  'VENT', 'BLOOD_TEST_START', 'BLOOD_TEST_RESULT', 'CONTRADICTION', 'TELL',
  'ACCUSE', 'RESTRAIN', 'MUTINY', 'ASSIMILATION', 'ATTACK', 'SABOTAGE',
  'REPAIR', 'DEATH', 'EVIDENCE_FOUND', 'GAME_END',
]);

// A public entry keeps its significance when copied to the full record.
// The layer filters still index private events independently.
function keyEntry(line: Entry) {
  return turningPoints.has(line.type)
    || line.event?.kind === 'DOOR_BROKEN' || line.event?.kind === 'DOOR_BLOCKED';
}

// Index only recorded turns. A quiet turn needs no entry, even on a long
// imported tape. Keep engine order within each layer.
export function indexArchive({ report, lines, events, readings }: Archive) {
  const frames = new Map<number, Frame>();
  const keys = new Set([0, report.turns]);
  function at(turn: number) {
    if (!frames.has(turn)) frames.set(turn, { known: [], truth: [], markers: [] });
    return frames.get(turn)!;
  }
  // The order strip already displays the reading. Give a revised ETA
  // a public stop without adding a transmission to either record.
  for (const [turn, { rescue }] of readings) {
    if (!rescue?.revised) continue;
    at(turn).revised = true;
    keys.add(turn);
  }
  function add(turn: number, side: 'known' | 'truth', label: string, text: string, key: boolean,
    info: Pick<RecordLine, 'change' | 'summary' | 'prior' | 'people' | 'movement'> = {}) {
    if (turn < 0 || turn > report.turns) return;
    if (key) keys.add(turn);
    at(turn)[side].push({ label, text, key, ...info });
  }
  for (const line of lines) {
    const label = line.partnerId ? 'Check-in' : line.type ? labels[line.type] : line.category;
    add(line.turn, 'known', label, line.message, keyEntry(line));
    if (line.event?.pos) frames.get(line.turn)?.markers.push(line.event.pos);
  }
  // A pack can make several attempts against one target on the same turn.
  // Match the final report to just the last such event in engine order.
  // Earlier contacts remain ambushes, regardless of the attacker's name.
  const conversions = new Map<CrewId, SimEvent>();
  for (const event of events) {
    const { targetId, turn } = event;
    if (event.type !== 'ASSIMILATION' || !targetId) continue;
    const confirmed = targetId === 'macready'
      ? report.endReason === 'MACREADY_ASSIMILATED' && turn === report.turns
      : report.crew.some(m => m.id === targetId && m.wasThing && m.infectedOnTurn === turn);
    if (confirmed) conversions.set(targetId, event);
  }
  for (const member of report.crew) {
    if (!member.wasThing || member.infectedOnTurn === null) continue;
    if (member.infectedOnTurn === 0) {
      add(0, 'truth', 'Initial identity', member.name + ' · Thing', true, { people: [member.id] });
    } else if (!conversions.has(member.id)) {
      add(member.infectedOnTurn, 'truth', 'Identity change', member.name + ' · Thing', true, { change: member.name, people: [member.id] });
    }
  }
  const history = new Map<CrewId, { turn: number; label: string }[]>();
  for (const event of events) {
    const { type, turn, actorId, targetId, message } = event;
    const actor = actorId === 'macready' ? 'MacReady' : report.crew.find(m => m.id === actorId)?.name;
    const converted = targetId && conversions.get(targetId) === event;
    const label = converted ? 'Assimilation' : type === 'SABOTAGE' ? 'Sabotage' : labels[type];
    const change = converted ? targetId === 'macready' ? 'MacReady'
      : report.crew.find(m => m.id === targetId)?.name : undefined;
    // A case can point back to documented attempts and tests. No inferred
    // locations, no future entries, no same-turn attribution to a second attack.
    const prior = change && targetId ? history.get(targetId)?.filter(e => e.turn < turn) : undefined;
    const people = [actorId, targetId].filter((id): id is CrewId => id !== undefined);
    add(turn, 'truth', actor ? label + ' / ' + actor : label, message, turningPoints.has(type), {
      change, prior, people, movement: type === 'MOVE',
    });
    if (targetId && (type === 'ASSIMILATION' || type === 'BLOOD_TEST_RESULT')) {
      const records = history.get(targetId) ?? [];
      if (!records.some(entry => entry.turn === turn && entry.label === label)) records.push({ turn, label });
      history.set(targetId, records);
    }
  }
  // Environment entries are on a separate public tape, not in SimEvent[].
  for (const line of lines) {
    if (line.event && line.type) {
      add(line.turn, 'truth', labels[line.type], line.message, keyEntry(line), {
        people: line.subjectId ? [line.subjectId] : undefined,
      });
    }
  }
  const { stats, endDetail } = report;
  if (endDetail) {
    add(report.turns, 'truth', endDetail.replaceAll('_', ' '), report.headline, true, { summary: true });
  }
  add(report.turns, 'truth', report.outcome + ' · Score ' + report.score,
    `${stats.bloodTests} tests · ${stats.thingsExposed} exposed · ${stats.humansCleared} cleared · ` +
    `${stats.accusationsOnThings}/${stats.accusations} accusations on Things · ${stats.contradictionsFound} contradictions`, true, { summary: true });
  for (const member of report.crew) {
    const since = member.infectedOnTurn === null ? '' : ' T' + pad(member.infectedOnTurn);
    add(report.turns, 'truth', member.name, [
      member.wasThing ? 'Thing' + since : 'Human',
      member.alive ? 'Alive' : 'Dead', ...(member.restrained ? ['Bound'] : []),
    ].join(' · '), false, { summary: true });
  }
  return { frames, keys: [...keys].sort((a, b) => a - b) };
}

export function hiveNote(hive: NonNullable<Archive['lessons']>) {
  return 'Blood tests witnessed · ' + hive.testsSeen + ' / Vapor learned · ' + (hive.vaporLearned ? 'Yes' : 'No') +
    ' / Alibi discipline · ' + hive.alibiDiscipline;
}

function paintLayer(panel: HTMLElement, title: string, lines: RecordLine[] | undefined, go?: (t: number) => void) {
  panel.replaceChildren();
  panel.hidden = !lines;
  if (!lines) return;
  const heading = document.createElement('h3');
  heading.textContent = title;
  panel.append(heading);
  if (!lines.length) {
    const empty = document.createElement('p');
    empty.textContent = go ? 'No entries in the event record.' : 'No entries in the public log.';
    panel.append(empty);
  }
  for (const line of lines) {
    const row = document.createElement('div');
    row.classList.toggle('turning-point', line.key);
    if (line.change) row.dataset.conversion = line.change;
    if (line.summary) row.className = 'archive-summary';
    const label = document.createElement('b');
    label.textContent = line.label;
    row.append(label, line.text);
    if (go && line.prior?.length) {
      const chain = document.createElement('aside');
      chain.className = 'earlier';
      const head = document.createElement('strong');
      head.textContent = 'Earlier entries · ' + line.change;
      chain.append(head);
      for (const entry of line.prior) {
        const link = document.createElement('button');
        link.dataset.earlier = String(entry.turn);
        link.textContent = 'T' + pad(entry.turn) + ' / ' + entry.label;
        link.onclick = () => go(entry.turn);
        chain.append(link);
      }
      row.append(chain);
    }
    panel.append(row);
  }
}

// A location fix uses only the public end-of-turn reading. Never place
// declassified actors at guessed positions or interpolate across a vent.
function drawFix(figure: HTMLElement, archive: Archive, turn: number, visible: boolean,
  route: ReturnType<typeof recordedPath> | undefined, markers: Coord[]) {
  const reading = archive.readings.get(turn);
  const plot = figure.querySelector('svg')!;
  const caption = figure.querySelector('figcaption')!;
  plot.classList.remove('shared');
  plot.replaceChildren();
  caption.replaceChildren();
  figure.hidden = !visible || !reading;
  if (!visible || !reading) return;
  const { pos, command, contacts, hp, maxHp, visits, doors } = reading;
  floor(plot, { player: pos, contacts: contacts.map(m => m.pos), visits, doors, course: route, traces: markers });
  // Give the smaller replay inset a full-tile fix and a heavier halo.
  function box(x: number, y: number, width: number, height: number, color: string) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [key, value] of Object.entries({ x, y, width, height })) rect.setAttribute(key, String(value));
    rect.setAttribute('fill', color);
    plot.append(rect);
  }
  box(pos.x, pos.y, 1, 1, '#ffae42');
  const shared = contacts.some(m => m.pos.x === pos.x && m.pos.y === pos.y);
  if (shared) {
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('cx', String(pos.x + .5));
    ring.setAttribute('cy', String(pos.y + .5));
    ring.setAttribute('r', '.95');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'var(--bright)');
    ring.setAttribute('stroke-width', '.32');
    plot.append(ring);
  }
  const heading = document.createElement('b');
  plot.classList.toggle('shared', shared);
  heading.textContent = command ?? (turn === 0 ? 'Watch opened' : 'Tape resumed');
  const player = document.createElement('span');
  player.textContent = `MacReady · ${coord(pos)} · ${hp}/${maxHp} HP`;
  const names = contacts.map(m => m.name + ' ' + coord(m.pos) +
    (m.pos.x === pos.x && m.pos.y === pos.y ? ' (with you)' : ''));
  caption.append(heading, player, names.length ? 'In sight · ' + names.join(' / ') : 'No other crew in sight');
}

function annotate(figure: HTMLElement, markers: Coord[], reports: readonly RecordLine[]) {
  if (figure.hidden) return;
  const plot = figure.querySelector('svg')!;
  const caption = figure.querySelector('figcaption')!;
  // SimEvent has no coordinates. Only the exact declassified room report
  // can outline a whole room. Do not turn it into a tile or a sighting.
  for (const { change, text } of reports) {
    if (!change) continue;
    const room = station.rooms.find(r => text === change + ' was silently assimilated in ' + r.name + '.');
    if (!room) continue;
    plot.querySelector('[data-zone="' + room.id + '"]')?.classList.add('reported-room');
    const note = document.createElement('div');
    note.className = 'room-note';
    note.textContent = '◆ ' + room.name + ' · ' + change + ' converted';
    caption.append(note);
  }
  if (markers.length) {
    markTraces(plot, markers);
    const stamps = document.createElement('div');
    stamps.textContent = '◆ Field record · ' + [...new Set(markers.map(coord))].join(' / ');
    caption.append(stamps);
  }
}

// Height is transmission volume, not a rating. Keep the lanes separate and
// show a change mark only for a conversion confirmed by the final report.
function chart(index: ReturnType<typeof indexArchive>, marks: HTMLElement, jump: HTMLSelectElement,
  layer: string, key: boolean, max: number) {
  const chart = document.createDocumentFragment();
  jump.replaceChildren(new Option('Event index', ''));
  const at = new Map(index.keys.map((t, i) => [t, i]));
  const turns = key ? index.keys : [...index.frames.keys()].sort((a, b) => a - b);
  for (const t of turns) {
    const frame = index.frames.get(t);
    if (!frame) continue;
    const known = layer === 'truth' ? [] : frame.known;
    const actual = layer === 'known' ? [] : frame.truth.filter(row => !row.summary);
    const revised = layer !== 'truth' && frame.revised;
    if (!known.length && !actual.length && !revised) continue;
    const changes = actual.flatMap(row => row.change ? [row.change] : []);
    const lines = [...actual, ...known].filter(line => line.key);
    if (lines.length || changes.length || revised) {
      const label = changes.length ? changes.join(', ') + ' · Converted'
        : [...new Set(lines.map(row => row.label.split(' / ')[0]))].join(' · ');
      const text = [label, revised && 'ETA revised'].filter(Boolean).join(' · ');
      jump.add(new Option('T' + pad(t) + ' / ' + text, String(t)));
    }
    const mark = document.createElement('i');
    mark.style.left = 100 * (key ? at.get(t)! : t) / (max || 1) + '%';
    mark.dataset.turn = String(t);
    if (revised) mark.dataset.revised = '';
    if (changes.length) mark.className = 'change';
    for (const [i, rows] of [known, actual].entries()) {
      if (!rows.length) continue;
      const lane = document.createElement('span');
      lane.className = i === 0 ? 'known-bar' : 'actual-bar';
      lane.style.height = Math.min(15, 4 + 2 * rows.length) + 'px';
      mark.append(lane);
    }
    chart.append(mark);
  }
  marks.replaceChildren(chart);
}

export function createReplay() {
  const panel = document.querySelector<HTMLDialogElement>('#reconstruction')!;
  const slider = panel.querySelector<HTMLInputElement>('#recon-slider')!;
  const scope = panel.querySelector<HTMLSelectElement>('#recon-scope')!;
  const prev = panel.querySelector<HTMLButtonElement>('#recon-prev')!;
  const next = panel.querySelector<HTMLButtonElement>('#recon-next')!;
  const content = panel.querySelector<HTMLElement>('#recon-content')!;
  const fix = panel.querySelector<HTMLElement>('#recon-fix')!;
  const map = panel.querySelector<HTMLButtonElement>('#recon-map')!;
  const lessons = panel.querySelector<HTMLDetailsElement>('#recon-lessons')!;
  const jump = panel.querySelector<HTMLSelectElement>('#recon-jump')!;
  const marks = panel.querySelector<HTMLElement>('#recon-marks')!;
  const known = panel.querySelector<HTMLElement>('#recon-known')!;
  const truth = panel.querySelector<HTMLElement>('#recon-truth')!;
  const stamp = panel.querySelector('#recon-turn')!;
  const position = panel.querySelector('#recon-position')!;
  const incident = panel.querySelector('#recon-id')!;
  let archive: Archive | undefined;
  let index: ReturnType<typeof indexArchive> | undefined;
  let keys: number[] = [];
  let turn = 0;
  let expanded = false;
  let layer = 'both';
  const sync = quickFilters(panel.querySelector('#recon-layers')!, content, {
    both: 'Both', known: 'What you knew', truth: 'Ground truth',
  }, value => {
    layer = value;
    setScope();
  });

  // A quiet public tape alongside a declassified incident is meaningful.
  // Offer the adjacent logged entries without backfilling the silent turn.
  function adjacent(panel: HTMLElement, side: 'known' | 'truth') {
    if (panel.hidden || !index || index.frames.get(turn)?.[side].length) return;
    const turns = scope.value === 'key' ? keys : [...index.frames.keys()].sort((a,b) => a - b);
    const active = turns.filter(t => index!.frames.get(t)?.[side].length);
    const earlier = active.filter(t => t < turn).at(-1);
    const later = active.find(t => t > turn);
    for (const t of [earlier, later]) {
      if (t === undefined) continue;
      const button = document.createElement('button');
      const line = index.frames.get(t)![side][0]!;
      button.dataset.near = String(t);
      button.textContent = (t < turn ? '← ' : '→ ') + 'T' + pad(t) + ' / ' + line.label;
      button.onclick = () => go(t);
      panel.append(button);
    }
  }

  function draw() {
    if (!archive || !index) return;
    const frame = index.frames.get(turn);
    const end = archive.report.turns;
    const label = 'T' + pad(turn) + ' / ' + pad(end);
    stamp.textContent = label;
    jump.value = String(turn);
    if (jump.selectedIndex === -1) jump.selectedIndex = 0;
    slider.setAttribute('aria-valuetext', `Turn ${turn} of ${end}`);
    // Move focus before disabling the focused button. Some browsers
    // otherwise drop the next transport key on the document.
    if ((turn === 0 && document.activeElement === prev) || (turn === end && document.activeElement === next)) {
      slider.focus();
    }
    prev.disabled = turn === 0;
    next.disabled = turn === end;
    const reading = archive.readings.get(turn);
    const first = archive.readings.keys().next().value;
    const visible = layer !== 'truth';
    const route = visible && expanded && reading ? recordedPath(archive.readings, turn) : undefined;
    map.hidden = !visible || first === undefined;
    map.setAttribute('aria-expanded', String(!!route));
    map.textContent = reading || first === undefined ? 'Map' : 'Map T' + pad(first) + ' →';
    map.classList.toggle('resume', !reading);
    map.title = reading ? (route ? 'Shrink watch map' : 'Expand watch map')
      : 'Map from the first recorded position' + (first === undefined ? '' : ', turn ' + first);
    map.setAttribute('aria-label', map.title);
    fix.classList.toggle('expanded', !!route);
    const markers = frame?.markers ?? [];
    drawFix(fix, archive, turn, visible, route, markers);
    annotate(fix, markers, layer === 'both' ? frame?.truth ?? [] : []);
    if (route) routeCaption(fix.querySelector('figcaption')!, route, turn, go);
    position.textContent = reading?.stamp ?? 'Position not recorded on this tape';
    sync(layer);
    paintLayer(known, 'What you knew', layer === 'truth' ? undefined : frame?.known ?? []);
    showOrder(known, reading);
    paintLayer(truth, 'What actually happened', layer === 'known' ? undefined : frame?.truth ?? [], go);
    adjacent(known, 'known');
    adjacent(truth, 'truth');
    const hive = layer !== 'known' && archive.lessons;
    lessons.hidden = !hive;
    lessons.querySelector('p')!.textContent = hive ? hiveNote(hive) : '';
    content.scrollTop = 0;
  }

  function seek(value: number) {
    if (!index) return;
    slider.valueAsNumber = Math.max(0, Math.min(value, Number(slider.max)));
    turn = scope.value === 'key' ? keys[slider.valueAsNumber]! : slider.valueAsNumber;
    draw();
  }

  function go(t: number) {
    if (!index) return;
    slider.focus({ preventScroll: true });
    if (scope.value === 'key' && !keys.includes(t)) {
      scope.value = 'all';
      turn = t;
      setScope();
    } else seek(scope.value === 'key' ? keys.indexOf(t) : t);
  }

  function setScope(keepTurn = true) {
    if (!archive || !index) return;
    // A silent conversion must not create a stop on the public track.
    // Retain the selected turn for comparison even if it drops out of scope.
    const { frames } = index;
    const end = archive.report.turns;
    const side = layer === 'known' ? 'known' : 'truth';
    keys = layer === 'both' ? index.keys : index.keys.filter(t =>
      t === 0 || t === end || (side === 'known' && frames.get(t)?.revised) ||
      frames.get(t)?.[side].some(row => row.key));
    if (keepTurn && !keys.includes(turn)) scope.value = 'all';
    const key = scope.value === 'key';
    const max = key ? keys.length - 1 : end;
    slider.max = String(max);
    panel.dataset.layer = layer;
    chart({ frames, keys }, marks, jump, layer, key, max);
    seek(key ? keys.findIndex(t => t >= turn) : turn);
  }
  map.onclick = () => {
    if (!archive || map.hidden) return;
    if (archive.readings.has(turn)) {
      expanded = !expanded;
      draw();
    } else {
      expanded = true;
      go(archive.readings.keys().next().value!);
    }
  };
  scope.onchange = () => setScope(false);
  jump.onchange = () => {
    if (!index || !jump.value) return;
    const t = Number(jump.value);
    seek(scope.value === 'key' ? keys.indexOf(t) : t);
  };
  slider.oninput = () => seek(slider.valueAsNumber);
  prev.onclick = () => seek(slider.valueAsNumber - 1);
  next.onclick = () => seek(slider.valueAsNumber + 1);
  panel.onkeydown = event => {
    if (event.target === scope || event.target === jump || event.target === slider || event.altKey || event.ctrlKey || event.metaKey) return;
    const steps: Record<string, number> = {
      ArrowLeft: slider.valueAsNumber - 1, ArrowRight: slider.valueAsNumber + 1, Home: 0, End: Number(slider.max),
    };
    if (Object.hasOwn(steps, event.key)) {
      event.preventDefault();
      if (event.target instanceof HTMLButtonElement && content.contains(event.target)) {
        slider.focus({ preventScroll: true });
      }
      seek(steps[event.key]!);
    }
  };

  function clear() {
    archive = index = undefined;
    keys = [];
    turn = 0;
    incident.textContent = stamp.textContent = position.textContent = '';
    marks.replaceChildren();
    jump.replaceChildren();
    delete panel.dataset.layer;
    known.replaceChildren();
    truth.replaceChildren();
    expanded = false;
    map.hidden = true;
    map.classList.remove('resume');
    map.setAttribute('aria-expanded', 'false');
    map.removeAttribute('aria-label');
    map.title = '';
    map.textContent = 'Map';
    fix.hidden = true;
    fix.classList.remove('expanded');
    fix.querySelector('svg')!.classList.remove('shared');
    fix.querySelector('svg')!.replaceChildren();
    fix.querySelector('figcaption')!.replaceChildren();
    lessons.open = false;
    lessons.hidden = true;
    lessons.querySelector('p')!.textContent = '';
    slider.removeAttribute('aria-valuetext');
    slider.max = '0';
    panel.querySelector('[data-close]')!.textContent = 'Back to report';
  }
  panel.onclose = () => { if (!panel.open) clear(); };
  function show(data: Archive, focusTurn = 0, source: 'report' | 'record' | 'last' = 'report') {
    archive = data;
    index = indexArchive(data);
    incident.textContent = 'ID ' + data.seed;
    scope.value = source !== 'last' && index.keys.includes(focusTurn) ? 'key' : 'all';
    panel.querySelector('[data-close]')!.textContent = source === 'record' ? 'Back to record' : 'Back to report';
    layer = 'both';
    expanded = false;
    turn = focusTurn;
    setScope();
    panel.showModal();
    panel.scrollTop = 0;
  }
  return { show, clear };
}
