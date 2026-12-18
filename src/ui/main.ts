import { buildEvidenceReceipt, type CrewDossier, type EvidenceReceiptItem } from '../sim/perception';
import { WIRE_READY_TEMP } from '../sim/bloodTest';
import {
  MAP_HEIGHT, MAP_WIDTH, ROOMS, VENTS, VENT_BY_ID,
  getRoomIdAt, getRoomNameAt, getVentAt, inBounds, stepCoord,
} from '../sim/map';
import type { Action, Coord, CrewId, Direction, EndReason } from '../sim/types';

import { start, restore, type Entry } from './watch';

const byId = (id: string) => document.getElementById(id)!;
function show(id: string, value: string) {
  byId(id).textContent = value;
}
const seed = byId('seed') as HTMLInputElement;
const adaptive = byId('adaptive') as HTMLInputElement;
const modeLabel = { classic: 'Classic', adaptive: 'Adaptive Things' };
const target = byId('target') as HTMLSelectElement;
const destination = byId('destination') as HTMLSelectElement;
const controls = byId('controls') as HTMLFieldSetElement;
const log = byId('log');
const form = document.querySelector('form')!;
const buttons = new Map<string, HTMLButtonElement>();
const grid = byId('grid');
const pad = (n: number) => String(n).padStart(2, '0');
const position = ({ x, y }: Coord) => `${pad(x)},${pad(y)}`;
let watch = start(seed.valueAsNumber);
let { view } = watch;
const sector = byId('sector') as HTMLSelectElement;
const filter = byId('filter') as HTMLSelectElement;
const menu = byId('station-menu') as HTMLDialogElement;
const file = byId('file') as HTMLDialogElement;
const report = byId('report') as HTMLDialogElement;
const input = (id: string) => byId(id) as HTMLInputElement;
const notes = byId('notes') as HTMLTextAreaElement;
const flag = input('flag');
const pick = byId('pick') as HTMLButtonElement;

function symbol(member: CrewDossier) {
  if (member.isPlayer) return '@';
  if (member.exposed) return '!';
  return member.id === 'copper' ? 'Co' : member.id === 'childs' ? 'Ch' : member.name[0]!;
}

const cells = Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, i) => {
  const pos = { x: i % MAP_WIDTH, y: Math.floor(i / MAP_WIDTH) };
  const cell = document.createElement('span');
  grid.append(cell);
  return { cell, pos, vent: getVentAt(pos) };
});
for (const room of ROOMS) {
  const outline = document.createElement('div');
  outline.style.gridArea = `${room.y1 + 1} / ${room.x1 + 1} / ${room.y2 + 2} / ${room.x2 + 2}`;
  outline.dataset.label = room.name.split(' ')[0]!;
  outline.dataset.room = room.id;
  grid.append(outline);
  sector.add(new Option(room.name, room.id));
}

sector.add(new Option('Follow @', ''), 0);
sector.selectedIndex = 0;
sector.onchange = inspect;
grid.onclick = event => {
  const item = cells.find(({ cell }) => cell === event.target);
  if (!item) return;
  sector.value = getRoomIdAt(item.pos) ?? '';
  inspect();
};
function inspect() {
  const pos = view.player.pos;
  const room = ROOMS.find(r => r.id === (sector.value || view.player.room));
  const local = !room || room.id === view.player.room;
  const visit = room && view.roomVisits[room.id];
  const inside = (p: Coord) => room ? getRoomIdAt(p) === room.id : position(p) === position(pos);
  const names = view.crew.filter(m => m.alive && m.pos && inside(m.pos)).map(m => m.name);
  const vents = VENTS.filter(v => inside(v.coord)).map(v => position(v.coord));
  for (const outline of grid.querySelectorAll<HTMLElement>('[data-room]')) {
    outline.classList.toggle('scanned', outline.dataset.room === room?.id);
  }
  const reading = local ? `${view.localTemp}°C` : visit === undefined ? 'Unvisited' : `Last visit T${pad(visit)}`;
  const occupants = names.length ? names.join(', ') : 'No visual';
  show('scan', `${reading} / ${occupants} / ${vents.length ? 'Vent ' + vents.join(' · ') : 'No vent'}`);
}

function drawMap() {
  const visible = view.crew.filter(m => m.alive && m.inSight);
  for (const { cell, pos, vent } of cells) {
    const here = visible.filter(m => m.pos?.x === pos.x && m.pos.y === pos.y);
    const names = here.map(m => m.name);
    cell.title = [position(pos), getRoomNameAt(pos), ...(vent ? ['Vent'] : []), ...names].join(' / ');
    cell.className = vent ? 'vent' : '';
    if (here.length) cell.classList.add('occupied');
    if (here.some(m => m.isPlayer)) cell.classList.add('player');
    const markers = here.map(symbol).join('');
    if (markers.length > 1) cell.classList.add('compact');
    if (markers.length > 2) cell.classList.add('stack');
    cell.textContent = markers || (vent ? '+' : '.');
  }
}

function whereabouts(m: CrewDossier) {
  if (m.pos) return getRoomNameAt(m.pos);
  if (!m.lastSeen) return 'Unseen';
  return `Last T${pad(m.lastSeen.turn)} · ${getRoomNameAt(m.lastSeen.pos)}`;
}

function status(m: CrewDossier) {
  if (!m.alive) return 'Dead';
  if (m.restrained) return 'Restrained';
  if (m.isPlayer) return 'You';
  if (m.exposed) return '! Thing';
  return m.bloodTest ? `${m.bloodTest.verdict} T${pad(m.bloodTest.turn)}` : 'Unknown';
}

function aliveCount() {
  return view.crew.filter(m => m.alive).length;
}

function drawCrew() {
  show('count', `${aliveCount()} / ${view.crew.length} alive`);
  const body = byId('crew') as HTMLTableSectionElement;
  body.replaceChildren();
  for (const m of view.crew) {
    const { id } = m;
    const row = body.insertRow();
    row.className = !m.alive ? 'dead' : m.isPlayer || m.exposed || m.restrained ? 'highlight' : '';
    row.title = `${m.role} / ${m.pos ? position(m.pos) : whereabouts(m)}`;
    const name = document.createElement('button');
    name.className = 'name';
    name.textContent = m.name + (watch.notes.get(id)?.flagged ? '*' : '');
    name.setAttribute('aria-haspopup', 'dialog');
    name.onclick = () => openFile(id);
    row.insertCell().append(name);
    for (const value of [
      m.hp === null ? '—' : `${m.hp}/${m.maxHp}`, whereabouts(m),
      m.isPlayer ? '—' : String(m.evidenceScore), status(m),
    ]) {
      row.insertCell().textContent = value;
    }
  }
}

function options(select: HTMLSelectElement, items: HTMLOptionElement[], empty: string) {
  const previous = select.value;
  select.replaceChildren(...(items.length ? items : [new Option(empty, '')]));
  if (items.some(item => item.value === previous)) select.value = previous;
  select.disabled = !items.length;
}

const directions: Direction[] = ['N', 'S', 'E', 'W'];
function render() {
  const pos = view.player.pos;
  drawMap();
  inspect();
  drawCrew();
  show('location', `${getRoomNameAt(pos)} / ${position(pos)}`);
  show('turn', `Turn ${pad(view.turn)} / ${view.maxTurns}`);
  show('station', `${view.stationTemp}°C`);
  show('local', `${view.localTemp}°C`);
  show('power', view.powerOn ? 'Online' : 'Offline');
  show('mood', view.crewMood);
  show('mutiny', view.mutiny);
  byId('social').classList.toggle('highlight', view.mutiny !== 'NONE');
  show('level', `${view.paranoia}%`);
  (byId('fear') as HTMLMeterElement).value = view.paranoia;

  const test = view.bloodTest;
  const wire = byId('wire') as HTMLMeterElement;
  wire.max = WIRE_READY_TEMP;
  wire.value = test.wireTemp;
  show('heat', `${test.wireTemp} / ${WIRE_READY_TEMP}°C`);
  show('phase', test.targetId ? `${dossier(test.targetId).name} / ${test.phase}` : test.phase);

  const nearby = view.crew.filter(m => m.alive && !m.isPlayer && m.inSight);
  options(target, nearby.map(m => new Option(m.name, m.id)), 'No crew nearby');
  const vent = getVentAt(pos);
  const exits = vent?.neighbors.map(id => VENT_BY_ID[id]!) ?? [];
  options(destination, exits.map(v => new Option(getRoomNameAt(v.coord), v.id)), 'Off vent');
  controls.disabled = view.ended;
  for (const dir of directions) {
    buttons.get(dir.toLowerCase())!.disabled = !inBounds(stepCoord(pos, dir));
  }
  buttons.get('v')!.disabled = !destination.value;
  buttons.get('r')!.disabled = view.powerOn || view.player.room !== 'generator';
  buttons.get('i')!.disabled = !target.value;
  buttons.get('x')!.disabled = buttons.get('o')!.disabled = !target.value;
  buttons.get('b')!.disabled = !target.value || test.phase !== 'IDLE';
  buttons.get('h')!.disabled = test.phase !== 'HEATING';
  buttons.get('a')!.disabled = test.phase !== 'READY';
  guideAction();
}

function dossier(id: CrewId) {
  return view.crew.find(m => m.id === id)!;
}

function guideAction() {
  const selected = view.crew.find(m => m.id === target.value);
  buttons.get('c')!.disabled = !selected || selected.restrained || selected.exposed;
  buttons.get('l')!.disabled = !selected?.restrained;
  const test = view.bloodTest;
  const person = selected?.name;
  const restraint = selected?.restrained ? ' / Restrained' : '';
  show('prompt', view.endReason?.replaceAll('_', ' ') ?? (target.value ? 'In range / ' + person + restraint : 'No crew in range'));
  show('signal', view.ended ? 'Watch closed' : !view.powerOn ? 'Power failure' :
    test.phase !== 'IDLE' ? 'Blood test' : 'Night watch');
  const tasks: string[] = [];
  if (!view.powerOn) tasks.push(`${view.stationTemp}°C. ${buttons.get('r')!.disabled ? 'Reach Generator (SE).' : '[R] Attempt restart.'}`);
  if (test.targetId) tasks.push(dossier(test.targetId).name + (test.phase === 'READY' ? ' / [A] Apply wire now.' : ' / [H] Heat wire. Stay in range.'));
  if (!tasks.length && selected?.restrained) tasks.push(`[B] Test ${person} or [L] release them.`);
  if (!tasks.length && !selected?.exposed) tasks.push(target.value ? `[O] Observe ${person}, [I] Question or [B] draw blood.` :
    destination.value ? 'On vent. Choose an exit and jump [V].' : 'Enter a crew member’s room or move beside them to investigate.');
  if (selected?.exposed && test.phase === 'IDLE') tasks.unshift(`${person} exposed / [X] Attack.`);
  show('orders', view.ended ? 'Review the log or replay this seed.' : tasks.join(' '));
  document.body.classList.toggle('emergency', !view.powerOn);
  byId('phase').classList.toggle('ready', test.phase === 'READY');
}
target.onchange = guideAction;

function print(container: HTMLElement, entries: Entry[]) {
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const line = document.createElement('div');
    line.className = entry.category;
    const stamp = document.createElement('b');
    stamp.textContent = `T${pad(entry.turn)} > `;
    line.append(stamp, entry.message);
    fragment.append(line);
  }
  container.append(fragment);
  container.scrollTop = container.scrollHeight;
}
function drawLog(offset = 0) {
  if (!offset) log.replaceChildren();
  const entries = watch.lines.slice(offset).filter(e => !filter.selectedIndex || e.category === filter.value);
  if (entries.length) {
    log.querySelector('i')?.remove();
    print(log, entries);
  } else if (!log.childElementCount) {
    const empty = document.createElement('i');
    empty.textContent = 'No matching transmissions.';
    log.append(empty);
  }
}
filter.onchange = () => drawLog();

function dispatch(action: Action) {
  if (view.ended) return;
  const offset = watch.lines.length;
  view = watch.advance(action);
  drawLog(offset);
  render();
  const fresh = watch.lines.slice(offset);
  const priority = fresh.find(e => e.type === 'CONTRADICTION')
    ?? fresh.find(e => e.type === 'TELL')
    ?? fresh.find(e => e.type === 'BLOOD_TEST_RESULT')
    ?? fresh.find(e => e.category === 'Alerts')
    ?? fresh.find(e => e.category === 'Evidence');
  show('receipt', (priority ?? fresh[0])?.message ?? 'Turn complete.');
  cue(fresh.some(e => e.category === 'Alerts'));
  if (view.ended) incident();
}

const commands: Record<string, () => Action> = {
  v: () => ({ type: 'VENT_MOVE', destVentId: destination.value }),
  i: () => ({ type: 'INTERROGATE', targetId: target.value as CrewId }),
  c: () => ({ type: 'ACCUSE', targetId: target.value as CrewId }),
  l: () => ({ type: 'RELEASE', targetId: target.value as CrewId }),
  o: () => ({ type: 'OBSERVE', targetId: target.value as CrewId }),
  x: () => ({ type: 'ATTACK', targetId: target.value as CrewId }),
  b: () => ({ type: 'BLOOD_TEST_START', targetId: target.value as CrewId }),
  h: () => ({ type: 'BLOOD_TEST_HEAT' }),
  a: () => ({ type: 'BLOOD_TEST_APPLY' }),
  r: () => ({ type: 'REPAIR_GENERATOR' }),
  '.': () => ({ type: 'WAIT' }),
};
for (const dir of directions) commands[dir.toLowerCase()] = () => ({ type: 'MOVE', dir });
for (const button of controls.querySelectorAll('button')) {
  const key = button.dataset.key!;
  buttons.set(key, button);
  if (!directions.includes(key.toUpperCase() as Direction)) {
    const hint = document.createElement('kbd');
    hint.textContent = key;
    button.prepend(hint, ' ');
  }
  button.onclick = () => dispatch(commands[key]!());
}

const guide = byId('guide') as HTMLDialogElement;
const pages = [...guide.querySelectorAll('article')];
const back = byId('back') as HTMLButtonElement;
const next = byId('next');
let page = 0;

function showPage(index: number) {
  page = index;
  pages.forEach((article, i) => { article.hidden = i !== page; });
  show('page', `${page + 1} / ${pages.length}`);
  back.disabled = page === 0;
  next.textContent = page === pages.length - 1 ? 'Done' : 'Next →';
  guide.scrollTop = 0;
}

byId('help').onclick = () => {
  showPage(0);
  guide.showModal();
};
back.onclick = () => showPage(page - 1);
next.onclick = () => page === pages.length - 1 ? guide.close() : showPage(page + 1);
byId('close-guide').onclick = () => guide.close();

const arrows: Record<string, string> = { ArrowUp: 'n', ArrowDown: 's', ArrowRight: 'e', ArrowLeft: 'w' };
document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.repeat || event.isComposing) return;
  // Modal keyboard input must never reach a turn command or restart the game.
  if (guide.open) {
    if (event.key === 'ArrowLeft') back.click();
    if (event.key === 'ArrowRight') next.click();
    if (event.key === '?') {
      event.preventDefault();
      guide.close();
    }
    return;
  }
  if (event.target === adaptive && event.key.toLowerCase() === 'g') {
    form.requestSubmit();
    return;
  }
  if (document.querySelector('dialog[open]') || event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement) return;
  if (event.target instanceof HTMLSelectElement) {
    if (event.key === 'Escape') event.target.blur();
    return;
  }
  if (event.key.toLowerCase() === 'm') {
    byId('menu').click();
    return;
  }
  if (event.key === '?') {
    event.preventDefault();
    byId('help').click();
    return;
  }
  const key = arrows[event.key] ?? event.key.toLowerCase();
  if (key === 'g') form.requestSubmit();
  else if (buttons.has(key)) {
    event.preventDefault();
    buttons.get(key)!.click();
  }
});

byId('theme').onclick = () => {
  const amber = document.body.classList.toggle('amber');
  byId('theme').setAttribute('aria-pressed', String(amber));
};

const views = document.querySelectorAll<HTMLButtonElement>('[data-view]');
for (const tab of views) {
  tab.onclick = () => {
    document.body.dataset.view = tab.dataset.view;
    for (const button of views) button.setAttribute('aria-pressed', String(button === tab));
    log.scrollTop = log.scrollHeight;
  };
}

// Keep public context that isn't part of the ranked receipt.
function concerns(entry: Entry, member: CrewDossier) {
  if (entry.type === 'CONTRADICTION') return false;
  return entry.subjectId === member.id ||
    (entry.type === 'ATTACK' && entry.message.startsWith(member.name + ' '));
}

function evidenceLabel(member: CrewDossier, item: EvidenceReceiptItem) {
  // The receipt omits the tell subtype and the turn a statement describes.
  if (item.kind === 'TELL') {
    const tell = member.tells.find(t => t.turn === item.turn && t.detail === item.text);
    if (tell) return tell.kind.replaceAll('_', ' ');
  }
  if (item.kind === 'STATEMENT') {
    const statement = member.statements.find(s => s.turn === item.turn && s.text === item.text);
    if (statement) return `Statement about T${pad(statement.aboutTurn)}`;
  }
  return item.kind.replaceAll('_', ' ');
}

function openFile(id: CrewId) {
  const member = dossier(id);
  show('identity', member.name);
  show('bio', member.role);
  const details = [status(member), whereabouts(member)];
  if (member.pos) details.push(position(member.pos));
  if (member.hp !== null) details.push(`${member.hp}/${member.maxHp} HP`);
  if (!member.isPlayer) {
    details.push(`Evidence ${member.evidenceScore}/100`, `Contradictions ${member.contradictionCount}`);
    const test = member.bloodTest;
    if (test && (member.restrained || member.exposed || !member.alive)) details.push(`Blood T${pad(test.turn)} / ${test.verdict}`);
  }
  show('last', details.join(' · '));
  const entries = watch.lines.filter(e => concerns(e, member));
  const records = byId('records');
  records.replaceChildren();
  for (const evidence of buildEvidenceReceipt(member)) {
    const item = document.createElement('li');
    const stamp = document.createElement('b');
    const weight = evidence.weight > 0 ? `+${evidence.weight}` : String(evidence.weight);
    stamp.textContent = `T${pad(evidence.turn)} · ${weight} · ${evidenceLabel(member, evidence)}`;
    item.append(stamp, document.createElement('br'), evidence.text);
    records.append(item);
  }
  records.scrollTop = 0;
  byId('forensics').hidden = !records.childElementCount;
  const history = byId('reports');
  history.replaceChildren();
  if (!entries.length) history.textContent = 'No reports on file.';
  notes.value = watch.notes.get(id)?.text ?? '';
  flag.checked = watch.notes.get(id)?.flagged ?? false;
  notes.oninput = flag.onchange = () => {
    if (notes.value || flag.checked) watch.notes.set(id, { text: notes.value, flagged: flag.checked });
    else watch.notes.delete(id);
  };
  pick.disabled = view.ended || ![...target.options].some(option => option.value === id);
  pick.textContent = pick.disabled ? 'Unavailable' : 'Select ' + member.name;
  pick.onclick = () => {
    target.value = id;
    guideAction();
    file.close();
    target.focus();
  };
  file.showModal();
  print(history, entries);
}
file.onclose = () => {
  const index = [...byId('crew').querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
  drawCrew();
  if (index >= 0) byId('crew').querySelectorAll('button')[index]?.focus();
};

const endings: Record<EndReason, [string, string]> = {
  HUMANS_WIN: ['Containment confirmed', 'The outpost is clear. For the first time all night, you can turn your back on the door.'],
  THINGS_WIN: ['Station lost', 'No human crew remain. The radio is still transmitting.'],
  MACREADY_DEAD: ['MacReady killed', 'Your last transmission cuts off in the middle of a word.'],
  MACREADY_ASSIMILATED: ['MacReady assimilated', 'You hear your own voice calling the others inside. You didn’t say a word.'],
  FROZEN_OUTPOST: ['Outpost frozen', 'The temperature trace ends here. The pen froze against the paper.'],
  MACREADY_RESTRAINED: ['MacReady restrained', 'The crew has had enough. They wrestle MacReady to the floor and tie him up.'],
  TURN_LIMIT: ['Watch expired', 'Time ran out before you could clear the outpost. Containment remains unconfirmed.'],
};
function incident() {
  if (!view.endReason) return;
  const [title, message] = endings[view.endReason];
  show('verdict', title);
  show('dispatch', message);
  const results = view.log.filter(e => e.type === 'BLOOD_TEST_RESULT');
  show('summary', `Seed ${watch.seed} / ${modeLabel[watch.mode]} / ${view.turn} turns / ${aliveCount()} alive / ${view.stationTemp}°C / ${results.length} completed tests / ${view.paranoia}% paranoia / Mood ${view.crewMood} / Mutiny ${view.mutiny}`);
  byId('highlights').replaceChildren();
  byId('review').hidden = false;
  report.showModal();
  print(byId('highlights'), watch.lines.filter(e => e.category === 'Evidence' || e.category === 'Alerts'));
}
byId('review').onclick = incident;
byId('replay').onclick = () => {
  report.close();
  initialize(start(watch.seed, watch.mode));
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.onclick = () => button.closest('dialog')!.close();
}

let audio: AudioContext | undefined;
function cue(alert: boolean) {
  if (!input('sound').checked || !audio) return;
  const tone = audio.createOscillator();
  const gain = audio.createGain();
  const now = audio.currentTime;
  tone.frequency.value = alert ? 158 : 740;
  tone.type = 'triangle';
  gain.gain.setValueAtTime(0.045, now);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + (alert ? .48 : .09));
  tone.connect(gain).connect(audio.destination);
  tone.start();
  tone.stop(now + .5);
}
input('sound').disabled = !window.AudioContext;
input('sound').onchange = () => {
  if (!input('sound').checked) return;
  audio ??= new AudioContext();
  void audio.resume();
  cue(false);
};
input('plain').onchange = () => document.body.classList.toggle('plain', input('plain').checked);

let previous: ReturnType<typeof start> | undefined;
function rememberSelection() {
  watch.selection.target = target.value;
  watch.selection.exit = destination.value;
}
byId('undo').onclick = () => {
  if (!previous) return;
  menu.close();
  initialize(previous);
};

const slotKey = 'rose.watch.v3';
const load = byId('load') as HTMLButtonElement;
function checkTape() {
  load.disabled = true;
  try {
    const raw = localStorage.getItem(slotKey);
    if (!raw) return show('slot', 'Tape empty.');
    const saved = restore(raw);
    show('slot', `Seed ${saved.seed} / Turn ${saved.view.turn} / ${getRoomNameAt(saved.view.player.pos)} / ${modeLabel[saved.mode]}`);
    load.disabled = false;
  } catch {
    show('slot', 'Tape unavailable or incompatible with this build.');
  }
}
byId('menu').onclick = () => {
  checkTape();
  menu.showModal();
};
byId('brief').onclick = () => {
  menu.close();
  byId('help').click();
};
byId('save').onclick = () => {
  try {
    rememberSelection();
    localStorage.setItem(slotKey, watch.tape());
    checkTape();
    if (!load.disabled) show('slot', 'Saved / ' + byId('slot').textContent);
  } catch {
    show('slot', 'Save failed. Check browser storage.');
  }
};
load.onclick = () => {
  let saved;
  try {
    saved = restore(localStorage.getItem(slotKey) ?? '');
  } catch {
    show('slot', 'Load failed. Current watch preserved.');
    return;
  }
  menu.close();
  initialize(saved);
};

function initialize(nextWatch: typeof watch) {
  if (nextWatch !== watch) {
    rememberSelection();
    if (view.turn || watch.notes.size) previous = watch;
    else if (nextWatch === previous) previous = undefined;
    byId('undo').hidden = !previous;
  }
  watch = nextWatch;
  view = watch.view;
  seed.value = String(watch.seed);
  adaptive.checked = watch.mode === 'adaptive';
  show('mode', modeLabel[watch.mode]);
  sector.value = '';
  filter.selectedIndex = 0;
  target.replaceChildren();
  destination.replaceChildren();
  byId('review').hidden = true;
  show('session', `Seed ${watch.seed}`);
  show('receipt', view.turn ? 'Watch restored. Review the log for recent events.' : 'Link established / [M] Mission briefing & local tape · [?] Field manual');
  drawLog();
  render();
  for (const [select, value] of [[target, watch.selection.target], [destination, watch.selection.exit]] as const) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  guideAction();
  if (view.ended) incident();
}
form.onsubmit = event => {
  event.preventDefault();
  seed.blur();
  adaptive.blur();
  initialize(start(seed.valueAsNumber, adaptive.checked ? 'adaptive' : 'classic'));
};
initialize(watch);

// The receiver warms up without taking focus or swallowing the first command.
if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const boot = byId('boot');
  const events = new AbortController();
  const frames = ['USAP / 31   ·   Tuning receiver…', 'Carrier locked   ·   Winter 1982', 'Night watch   /   MacReady'];
  let frame = 0;
  const stop = () => {
    clearInterval(timer);
    events.abort();
    boot.hidden = true;
  };
  const timer = setInterval(() => {
    const line = frames[++frame];
    if (line) show('carrier', line);
    else stop();
  }, 750);
  show('carrier', frames[0]!);
  boot.hidden = false;
  document.addEventListener('keydown', event => {
    if (event.key !== 'Tab') stop();
  }, { capture: true, signal: events.signal });
  for (const event of ['pointerdown', 'click']) {
    document.addEventListener(event, stop, { capture: true, signal: events.signal });
  }
}
