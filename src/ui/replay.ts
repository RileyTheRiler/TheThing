import type { Coord } from '../sim/types';
import { contactLine, hiveNote, indexArchive, type Archive, type RecordLine } from './archive';
import { quickFilters } from './channels';
import { plot } from './diagram';
import { station } from './station';
import { pad, position as coord } from './watch';

function paintLayer(panel: HTMLElement, title: string, lines: RecordLine[] | undefined, go?: (t: number) => void) {
  panel.replaceChildren();
  panel.hidden = !lines;
  if (!lines) return;
  const heading = document.createElement('h3');
  heading.textContent = title;
  panel.append(heading);
  if (!lines.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No entries recorded this turn.';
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
function drawFix(figure: HTMLElement, archive: Archive, turn: number, visible: boolean, markers: Coord[],
  reports: readonly RecordLine[]) {
  const reading = archive.readings.get(turn);
  const diagram = figure.querySelector('svg')!;
  const caption = figure.querySelector('figcaption')!;
  diagram.replaceChildren();
  caption.replaceChildren();
  figure.hidden = !visible || !reading;
  if (!visible || !reading) return;
  const { pos, command, contacts, hp, maxHp, visits, doors } = reading;
  plot(diagram, { player: pos, contacts: contacts.map(m => m.pos), visits, doors, traces: markers });
  const heading = document.createElement('b');
  heading.textContent = command ?? (turn === 0 ? 'Watch opened' : 'Tape resumed');
  const player = document.createElement('span');
  player.textContent = 'MacReady · ' + coord(pos) + ' · ' + hp + '/' + maxHp + ' HP';
  caption.append(heading, player, contactLine(reading));
  // SimEvent has no coordinates. Only the exact declassified room report
  // can outline a whole room. Do not turn it into a tile or a sighting.
  for (const { change, text } of reports) {
    if (!change) continue;
    const room = station.rooms.find(r => text === change + ' was silently assimilated in ' + r.name + '.');
    if (!room) continue;
    diagram.querySelector('[data-zone="' + room.id + '"]')?.classList.add('reported-room');
    const note = document.createElement('div');
    note.className = 'room-note';
    note.textContent = '◆ ' + room.name + ' · ' + change + ' converted';
    caption.append(note);
  }
  if (markers.length) {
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
    const changes = actual.flatMap(row => row.change ? [row.change] : []);
    const lines = [...actual, ...known].filter(line => line.key);
    if (lines.length || changes.length) {
      const label = changes.length ? changes.join(', ') + ' · Converted'
        : [...new Set(lines.map(row => row.label.split(' / ')[0]))].join(' · ');
      jump.add(new Option('T' + pad(t) + ' / ' + label, String(t)));
    }
    const mark = document.createElement('i');
    mark.style.left = 100 * (key ? at.get(t)! : t) / (max || 1) + '%';
    mark.dataset.turn = String(t);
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
  let turn = 0;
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
    const turns = scope.value === 'key' ? index.keys : [...index.frames.keys()].sort((a,b) => a - b);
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
    drawFix(fix, archive, turn, layer !== 'truth', frame?.markers ?? [],
      layer === 'both' ? frame?.truth ?? [] : []);
    position.textContent = archive.readings.get(turn)?.stamp ?? 'Position not recorded on this tape';
    sync(layer);
    paintLayer(known, 'What you knew', layer === 'truth' ? undefined : frame?.known ?? []);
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
    turn = scope.value === 'key' ? index.keys[slider.valueAsNumber]! : slider.valueAsNumber;
    draw();
  }

  function go(t: number) {
    if (!index) return;
    slider.focus({ preventScroll: true });
    seek(scope.value === 'key' ? index.keys.indexOf(t) : t);
  }

  function setScope() {
    if (!archive || !index) return;
    const key = scope.value === 'key';
    const max = key ? index.keys.length - 1 : archive.report.turns;
    slider.max = String(max);
    panel.dataset.layer = layer;
    chart(index, marks, jump, layer, key, max);
    seek(key ? index.keys.findIndex(t => t >= turn) : turn);
  }
  scope.onchange = setScope;
  jump.onchange = () => {
    if (!index || !jump.value) return;
    const t = Number(jump.value);
    seek(scope.value === 'key' ? index.keys.indexOf(t) : t);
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
      seek(steps[event.key]!);
    }
  };

  function clear() {
    archive = index = undefined;
    turn = 0;
    incident.textContent = stamp.textContent = position.textContent = '';
    marks.replaceChildren();
    jump.replaceChildren();
    delete panel.dataset.layer;
    known.replaceChildren();
    truth.replaceChildren();
    fix.hidden = true;
    fix.querySelector('svg')!.replaceChildren();
    fix.querySelector('figcaption')!.replaceChildren();
    lessons.open = false;
    lessons.hidden = true;
    lessons.querySelector('p')!.textContent = '';
    slider.removeAttribute('aria-valuetext');
    slider.max = '0';
  }
  panel.onclose = () => { if (!panel.open) clear(); };
  function show(data: Archive, focusTurn = 0) {
    archive = data;
    index = indexArchive(data);
    incident.textContent = 'ID ' + data.seed;
    scope.value = 'key';
    layer = 'both';
    turn = focusTurn;
    setScope();
    panel.showModal();
    panel.scrollTop = 0;
  }
  return { show, clear };
}
