import type { CrewDossier } from '../sim/perception';
import { WIRE_READY_TEMP } from '../sim/bloodTest';
import {
  ROOM_BY_ID, MAP_HEIGHT, MAP_WIDTH, ROOMS, VENTS, VENT_BY_ID, getLocalTemperature,
  getRoomIdAt, getRoomNameAt, getVentAt, inBounds, stepCoord,
} from '../sim/map';
import type { Action, Coord, CrewId, Direction, EndReason } from '../sim/types';

import { timeline } from './timeline';
import { start, restore, interviews, type Entry } from './watch';

const byId = (id: string) => document.getElementById(id)!;
function show(id: string, value: string) {
  byId(id).textContent = value;
}
const seed = byId('seed') as HTMLInputElement;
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
let { state } = watch;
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
  const pos = state.player.pos;
  const room = ROOMS.find(r => r.id === (sector.value || getRoomIdAt(pos)));
  const point = room ? { x: room.x1, y: room.y1 } : pos;
  const inside = (p: Coord) => room ? getRoomIdAt(p) === room.id : position(p) === position(pos);
  const names = Object.values(state.crew).filter(m => m.alive).filter(m => m.pos && inside(m.pos)).map(m => m.name);
  const vents = VENTS.filter(v => inside(v.coord)).map(v => position(v.coord));
  for (const outline of grid.querySelectorAll<HTMLElement>('[data-room]')) {
    outline.classList.toggle('scanned', outline.dataset.room === room?.id);
  }
  show('scan', `${getLocalTemperature(state.stationTemp, point)}°C / ${names.join(', ') || (room && state.roomVisits[room.id] !== undefined ? 'Visited T' + state.roomVisits[room.id] : 'No contact')} / ${vents.length ? 'Vent ' + vents.join(' · ') : 'No vent'}`);
}
function drawMap(living: CrewDossier[]) {
  for (const { cell, pos, vent } of cells) {
    const here = living.filter(m => m.pos?.x === pos.x && m.pos.y === pos.y);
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

function sighting(m: CrewDossier) {
  if (m.pos) return getRoomNameAt(m.pos) + ' / ' + position(m.pos);
  return m.lastSeen ? `Last T${m.lastSeen.turn} / ${getRoomNameAt(m.lastSeen.pos)} / ${position(m.lastSeen.pos)}` : 'No sighting';
}

function drawCrew(living: CrewDossier[]) {
  show('count', `${living.length} / ${state.crewOrder.length} alive`);
  const body = byId('crew') as HTMLTableSectionElement;
  body.replaceChildren();
  for (const id of state.crewOrder) {
    const m = state.crew[id];
    const row = body.insertRow();
    const status = !m.alive ? 'Dead' : m.isPlayer ? 'You' : m.exposed ? '! Thing'
      : m.restrained ? 'Tied' : m.bloodTest?.verdict === 'HUMAN' ? `Neg T${m.bloodTest.turn}` : 'Unknown';
    row.className = !m.alive ? 'dead' : m.isPlayer || m.exposed ? 'highlight' : '';
    row.title = m.role + ' / ' + sighting(m);
    const name = document.createElement('button');
    name.className = 'name';
    name.textContent = m.name + (watch.notes.get(id)?.flagged ? '*' : '');
    name.setAttribute('aria-haspopup', 'dialog');
    name.onclick = () => openFile(id);
    row.insertCell().append(name);
    const where = m.pos ? getRoomNameAt(m.pos) : m.lastSeen ? 'Last T' + m.lastSeen.turn : 'Unseen';
    const health = m.hp === null ? '—' : `${m.hp}/${m.maxHp}`;
    for (const value of [health, where, m.isPlayer ? '—' : m.evidenceScore, status]) {
      row.insertCell().textContent = String(value);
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
  const pos = state.player.pos;
  const living = Object.values(state.crew).filter(m => m.alive);
  drawMap(living);
  inspect();
  drawCrew(living);
  show('location', `${getRoomNameAt(pos)} / ${position(pos)}`);
  show('turn', `Turn ${pad(state.turn)} / ${state.maxTurns}`);
  show('station', `${state.stationTemp}°C`);
  show('local', `${state.localTemp}°C`);
  show('power', state.powerOn ? 'Online' : 'Offline');
  show('level', `${state.paranoia}%`);
  (byId('fear') as HTMLMeterElement).value = state.paranoia;

  const test = state.bloodTest;
  const wire = byId('wire') as HTMLMeterElement;
  wire.max = WIRE_READY_TEMP;
  wire.value = test.wireTemp;
  show('heat', `${test.wireTemp} / ${WIRE_READY_TEMP}°C`);
  show('phase', test.targetId ? `${state.crew[test.targetId].name} / ${test.phase}` : test.phase);

  const nearby = living.filter(m => !m.isPlayer && m.inSight);
  options(target, nearby.map(m => new Option(m.name, m.id)), 'No crew nearby');
  const vent = getVentAt(pos);
  const exits = vent?.neighbors.map(id => VENT_BY_ID[id]!) ?? [];
  options(destination, exits.map(v => new Option(getRoomNameAt(v.coord), v.id)), 'Off vent');
  controls.disabled = state.ended;
  for (const dir of directions) {
    buttons.get(dir.toLowerCase())!.disabled = !inBounds(stepCoord(pos, dir));
  }
  buttons.get('v')!.disabled = !destination.value;
  buttons.get('r')!.disabled = state.powerOn || getRoomIdAt(pos) !== 'generator';
  buttons.get('i')!.disabled = !interviews(state) || !target.value;
  buttons.get('x')!.disabled = buttons.get('o')!.disabled = !target.value;
  buttons.get('b')!.disabled = !target.value || test.phase !== 'IDLE';
  buttons.get('h')!.disabled = test.phase !== 'HEATING';
  buttons.get('a')!.disabled = test.phase !== 'READY';
  const lastSample = watch.lastSample;
  byId('sample').hidden = !lastSample;
  if (test.targetId && !state.ended) {
    const next = test.phase === 'READY' ? '[A] Apply before it cools.' : '[H] Heat again. Leaving range cancels the test.';
    show('sample', `Sample / ${state.crew[test.targetId].name} · ${test.wireTemp}/${WIRE_READY_TEMP}°C · ${next}`);
  } else if (lastSample) {
    show('sample', `Last sample / T${pad(lastSample.turn)} · ${lastSample.message}`);
  }
  guideAction();
}

const locate = byId('locate');
locate.onclick = () => {
  document.querySelector<HTMLButtonElement>('.views [data-view="map"]')!.click();
  sector.value = 'generator';
  inspect();
  buttons.get(state.player.pos.x < ROOM_BY_ID.generator.x1 ? 'e' : 's')!.focus();
  grid.scrollIntoView({ block: 'center' });
};

function bearing({ x, y }: Coord) {
  const room = ROOM_BY_ID.generator;
  const east = Math.max(0, room.x1 - x);
  const south = Math.max(0, room.y1 - y);
  return [east && `E × ${east}`, south && `S × ${south}`].filter(Boolean).join(' / ');
}

function guideAction() {
  const test = state.bloodTest;
  const selected = state.crew[target.value as CrewId];
  buttons.get('c')!.disabled = !selected || selected.restrained || selected.exposed;
  buttons.get('u')!.disabled = !selected?.restrained;
  byId('mood').classList.toggle('ready', state.mutiny !== 'NONE');
  show('mood', `Crew / ${state.crewMood}${state.mutiny === 'NONE' ? '' : ' · Mutiny / ' + state.mutiny}`);
  const person = target.selectedOptions[0]?.text;
  const contact = selected ? `${person} / Ev. ${selected.evidenceScore}` : 'No crew in range';
  show('prompt', state.endReason?.replaceAll('_', ' ') ?? contact);
  show('signal', state.ended ? 'Watch closed' : !state.powerOn ? 'Power failure' :
    test.phase !== 'IDLE' ? 'Blood test' : 'Night watch');
  const tasks: string[] = [];
  locate.hidden = state.ended || state.powerOn || !buttons.get('r')!.disabled;
  if (!state.powerOn) tasks.push(`${state.stationTemp}°C / Freeze at ${state.freezeTemp}°C. ${buttons.get('r')!.disabled ? 'Generator: ' + bearing(state.player.pos) + '.' : '[R] Attempt restart.'}`);
  if (test.targetId) tasks.push(state.crew[test.targetId].name + (test.phase === 'READY' ? ' / [A] Apply wire now.' : ' / [H] Heat wire. Stay in range.'));
  if (selected?.restrained && test.phase === 'IDLE') tasks.push(`${person} restrained / [B] Test or [U] release.`);
  if (!tasks.length && !selected?.exposed) tasks.push(target.value ? `[O] Observe ${person} or [B] draw blood. Select a name for case notes.` :
    destination.value ? 'On vent. Choose an exit and jump [V].' : 'Enter a crew member’s room or move beside them to investigate.');
  if (selected?.exposed && test.phase === 'IDLE') tasks.unshift(`${person} exposed / [X] Attack.`);
  show('orders', state.ended ? 'Review the log or replay this seed.' : tasks.join(' '));
  document.body.classList.toggle('emergency', !state.powerOn);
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
  if (state.ended) return;
  const offset = watch.lines.length;
  watch.advance(action);
  state = watch.state;
  drawLog(offset);
  render();
  const fresh = watch.lines.slice(offset);
  const priority = fresh.find(e => e.category === 'Evidence') ?? fresh.find(e => e.category === 'Alerts');
  show('receipt', (priority ?? fresh[0])?.message ?? 'Turn complete.');
  cue(fresh.some(e => e.category === 'Alerts'));
  if (state.ended) incident();
}

const commands: Record<string, () => Action> = {
  v: () => ({ type: 'VENT_MOVE', destVentId: destination.value }),
  i: () => ({ type: 'INTERROGATE', targetId: target.value as CrewId }),
  c: () => ({ type: 'ACCUSE', targetId: target.value as CrewId }),
  u: () => ({ type: 'RELEASE', targetId: target.value as CrewId }),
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
  if (document.querySelector('dialog[open]') || event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement) return;
  if (event.target instanceof HTMLSelectElement) {
    if (event.key === 'Escape') event.target.blur();
    return;
  }
  if (event.key.toLowerCase() === 'l') {
    ledger.show();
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
for (const view of views) {
  view.onclick = () => {
    document.body.dataset.view = view.dataset.view;
    for (const button of views) button.setAttribute('aria-pressed', String(button === view));
    log.scrollTop = log.scrollHeight;
  };
}

const ledger = timeline(() => watch, openFile);
byId('ledger').onclick = () => ledger.show();

function openFile(id: CrewId) {
  byId('trace').onclick = () => {
    file.close();
    ledger.show(id);
  };
  const member = state.crew[id];
  show('identity', member.name);
  show('bio', member.role);
  show('last', `${sighting(member)} · ${!member.alive ? 'Dead' : member.hp === null ? 'HP unknown' : member.hp + ' HP'} · Evidence ${member.evidenceScore} · ${member.contradictionCount} contradictions${member.restrained ? ' · Restrained' : ''}`);
  const entries = watch.lines.filter(e => e.subject === id);
  const history = byId('history');
  history.replaceChildren();
  if (!entries.length) history.textContent = 'No reports on file.';
  notes.value = watch.notes.get(id)?.text ?? '';
  flag.checked = watch.notes.get(id)?.flagged ?? false;
  notes.oninput = flag.onchange = () => {
    watch.notes.set(id, { text: notes.value, flagged: flag.checked });
  };
  pick.disabled = state.ended || ![...target.options].some(option => option.value === id);
  pick.textContent = pick.disabled ? 'Unavailable' : 'Select ' + member.name;
  pick.onclick = () => {
    target.value = id;
    guideAction();
    file.close();
    ledger.panel.close();
    buttons.get('o')!.focus();
  };
  file.showModal();
  print(history, entries);
}
file.onclose = () => {
  const index = [...byId('crew').querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
  drawCrew(Object.values(state.crew).filter(m => m.alive));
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
  if (!state.endReason) return;
  const [title, message] = endings[state.endReason];
  show('verdict', title);
  show('dispatch', message);
  const results = watch.lines.filter(e => e.category === 'Evidence' && /^(POSITIVE|NEGATIVE)/.test(e.message));
  show('summary', `Seed ${state.seed} / ${state.turn} turns / ${Object.values(state.crew).filter(m => m.alive).length} alive / ${state.stationTemp}°C / ${results.length} completed tests / ${state.paranoia}% paranoia`);
  byId('highlights').replaceChildren();
  byId('review').hidden = false;
  report.showModal();
  print(byId('highlights'), watch.lines.filter(e => e.category === 'Evidence' || e.category === 'Alerts'));
}
byId('review').onclick = incident;
byId('replay').onclick = () => {
  report.close();
  initialize(start(state.seed));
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
  const recovered = previous;
  previous = undefined;
  initialize(recovered);
};

const slotKey = 'rose.watch.m4';
const legacyKey = 'rose.watch.v1';
// Never write to the original slot. Only offer a legacy replay when its engine marker matches.
function readTape() {
  const current = localStorage.getItem(slotKey);
  if (current !== null) return current;
  const legacy = localStorage.getItem(legacyKey);
  return legacy && JSON.parse(legacy).interviews === interviews(state) ? legacy : null;
}
const load = byId('load') as HTMLButtonElement;
function checkTape() {
  load.disabled = true;
  try {
    const raw = readTape();
    if (raw === null) return show('slot', localStorage.getItem(legacyKey) === null ? 'Tape empty.' :
      'Earlier tape preserved separately. Use its original build to resume. Current slot empty.');
    const saved = restore(raw).state;
    show('slot', `Seed ${saved.seed} / Turn ${saved.turn} / ${getRoomNameAt(saved.player.pos)}`);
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
    const next = watch.tape();
    if (restore(next).checkpoint() !== watch.checkpoint()) {
      return show('slot', 'Replay differs from this watch. Tape untouched.');
    }
    const raw = localStorage.getItem(slotKey);
    if (raw !== null && raw !== next) {
      let label = 'unreadable or incompatible tape';
      try {
        const saved = restore(raw).state;
        label = `seed ${saved.seed}, turn ${saved.turn} and all its notes`;
      } catch {
        // An older engine's tape may still be valuable to its owner.
      }
      if (!confirm(`Erase ${label}? Replace with seed ${state.seed}, turn ${state.turn}?`)) return;
      if (localStorage.getItem(slotKey) !== raw) return show('slot', 'Tape changed. Reopen Station to check it.');
    }
    localStorage.setItem(slotKey, next);
    checkTape();
    if (!load.disabled) show('slot', 'Saved / ' + byId('slot').textContent);
  } catch {
    show('slot', 'Save failed. Check browser storage.');
  }
};
load.onclick = () => {
  let saved;
  try {
    saved = restore(readTape() ?? '');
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
    if (state.turn || watch.notes.size) previous = watch;
    byId('undo').hidden = !previous;
  }
  watch = nextWatch;
  state = watch.state;
  seed.value = String(state.seed);
  sector.value = '';
  filter.selectedIndex = 0;
  target.replaceChildren();
  destination.replaceChildren();
  byId('review').hidden = true;
  show('session', `Seed ${state.seed}`);
  show('receipt', state.turn ? 'Watch restored. Review the log for recent events.' : 'Link established / [M] Mission briefing & local tape · [?] Field manual');
  drawLog();
  render();
  for (const [select, value] of [[target, watch.selection.target], [destination, watch.selection.exit]] as const) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  guideAction();
  if (state.ended) incident();
}
buttons.get('i')!.hidden = !interviews(state);
for (const hint of document.querySelectorAll<HTMLElement>('.interview')) hint.hidden = !interviews(state);
form.onsubmit = event => {
  event.preventDefault();
  seed.blur();
  initialize(start(seed.valueAsNumber));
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
  for (const event of ['keydown', 'pointerdown', 'click']) {
    document.addEventListener(event, stop, { capture: true, signal: events.signal });
  }
}
