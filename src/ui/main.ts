import { createGame, getLivingCrew, step } from '../sim/engine';
import { WIRE_READY_TEMP } from '../sim/bloodTest';
import {
  MAP_HEIGHT, MAP_WIDTH, ROOMS, VENTS, VENT_BY_ID, getLocalTemperature,
  getRoomIdAt, getRoomNameAt, getVentAt, inBounds, inSameRoomOrAdjacent, stepCoord,
} from '../sim/map';
import type { Action, Coord, CrewId, CrewMember, Direction, SimEvent } from '../sim/types';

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
let state = createGame(seed.valueAsNumber);

// Preserve only public test history. A later silent change must not erase a result.
const negatives = new Map<CrewId, number>();
function symbol(member: CrewMember) {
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
  grid.append(outline);
}

function drawMap(living: CrewMember[]) {
  for (const { cell, pos, vent } of cells) {
    const here = living.filter(m => m.pos.x === pos.x && m.pos.y === pos.y);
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

function drawCrew(living: CrewMember[]) {
  show('count', `${living.length} / ${state.crewOrder.length} alive`);
  const body = byId('crew') as HTMLTableSectionElement;
  body.replaceChildren();
  for (const id of state.crewOrder) {
    const m = state.crew[id];
    const row = body.insertRow();
    const status = !m.alive ? 'Dead' : m.isPlayer ? 'You' : m.exposed ? '! Thing'
      : negatives.has(id) ? `Neg T${negatives.get(id)}` : 'Unknown';
    row.className = !m.alive ? 'dead' : m.isPlayer || m.exposed ? 'highlight' : '';
    row.title = `${m.role} / ${position(m.pos)}`;
    for (const value of [m.name, `${m.hp}/${m.maxHp}`, getRoomNameAt(m.pos), `${m.suspicion}%`, status]) {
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
  const pos = state.crew.macready.pos;
  const living = getLivingCrew(state);
  drawMap(living);
  drawCrew(living);
  show('location', `${getRoomNameAt(pos)} / ${position(pos)}`);
  show('turn', `Turn ${pad(state.turn)} / ${state.maxTurns}`);
  show('station', `${state.stationTemp}°C`);
  show('local', `${getLocalTemperature(state.stationTemp, pos)}°C`);
  show('power', state.powerOn ? 'Online' : state.generatorDamaged ? 'Damaged' : 'Offline');
  show('level', `${state.paranoia}%`);
  (byId('fear') as HTMLMeterElement).value = state.paranoia;

  const test = state.bloodTest;
  const wire = byId('wire') as HTMLMeterElement;
  wire.max = WIRE_READY_TEMP;
  wire.value = test.wireTemp;
  show('heat', `${test.wireTemp} / ${WIRE_READY_TEMP}°C`);
  show('phase', test.targetId ? `${state.crew[test.targetId].name} / ${test.phase}` : test.phase);

  const nearby = living.filter(m => !m.isPlayer && inSameRoomOrAdjacent(pos, m.pos));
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
  buttons.get('x')!.disabled = buttons.get('o')!.disabled = !target.value;
  buttons.get('b')!.disabled = !target.value || test.phase !== 'IDLE';
  buttons.get('h')!.disabled = test.phase !== 'HEATING';
  buttons.get('a')!.disabled = test.phase !== 'READY';
  show('prompt', state.endReason?.replaceAll('_', ' ') ?? (nearby.length ? 'Target in range' : 'Awaiting input'));
}

function record(turn: number, message: string) {
  const line = document.createElement('div');
  const stamp = document.createElement('b');
  stamp.textContent = `T${pad(turn)} > `;
  line.append(stamp, message);
  log.append(line);
  log.scrollTop = log.scrollHeight;
}

function report(event: SimEvent) {
  if (event.type === 'ASSIMILATION') return;
  if (event.type === 'DEATH' && event.targetId) {
    // The engine's cause of death can identify an unseen attacker.
    record(event.turn, `${state.crew[event.targetId].name} died.`);
    return;
  }
  if (event.type === 'BLOOD_TEST_RESULT' && event.targetId && event.message.startsWith('NEGATIVE')) {
    negatives.set(event.targetId, event.turn);
  }
  record(event.turn, event.message);
}

function dispatch(action: Action) {
  const start = state.events.length;
  state = step(state, action);
  const events = state.events.slice(start);
  if (action.type === 'WAIT') record(state.turn, 'Waiting.');
  if (action.type === 'OBSERVE' && !events.some(e => e.type === 'OBSERVE')) {
    record(state.turn, 'Observation inconclusive.');
  }
  events.forEach(report);
  render();
}

const commands: Record<string, () => Action> = {
  v: () => ({ type: 'VENT_MOVE', destVentId: destination.value }),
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
  if (event.target instanceof HTMLInputElement) return;
  if (event.key === '?') {
    event.preventDefault();
    byId('help').click();
    return;
  }
  if (event.target instanceof HTMLSelectElement && event.key.startsWith('Arrow')) return;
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

function initialize() {
  negatives.clear();
  log.replaceChildren();
  show('session', `Seed ${state.seed}`);
  record(0, `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.`);
  record(0, 'Find and eliminate the Things. Select nearby crew to observe or test.');
  render();
}
form.onsubmit = event => {
  event.preventDefault();
  state = createGame(seed.valueAsNumber);
  seed.blur();
  initialize();
};
initialize();
