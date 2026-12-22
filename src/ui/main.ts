import { buildEvidenceReceipt, type CrewDossier, type EvidenceReceiptItem, type Reading } from '../sim/perception';
import { DIFFICULTY_PRESETS, getAvailableActions, type DifficultyName } from '../sim/gameloop';
import { WIRE_READY_TEMP } from '../sim/bloodTest';
import {
  tileIndex, VENT_BY_ID,
  getRoomIdAt, getRoomNameAt, getVentAt,
} from '../sim/map';
import type { Action, Coord, CrewId, EndReason } from '../sim/types';

import type { PlayerAction } from '../sim/environment';
import { createDeck, coats } from './deck';
import { station } from './station';
import { projectField } from './traces';
import { arrows as trackArrows, createFieldControls, createSchematic } from './field';
import { createReceiver, createScore } from './music';
import { createTimeline } from './timeline';
import { createChannels, type Selection } from './channels';
import { createTutorial } from './tutorial';
import { createAmbientLife, isReducedMotionActive } from './ambient';
import { start, createWatchSlot, pad, position, deathDetails, type Entry } from './watch';
import { fileNote, readTurn, reconstruct, type Dispatch } from './narrative';

const byId = (id: string) => document.getElementById(id)!;
function show(id: string, value: string) {
  byId(id).textContent = value;
}
const seed = byId('seed') as HTMLInputElement;
const adaptive = byId('adaptive') as HTMLInputElement;
const difficulty = byId('difficulty') as HTMLSelectElement;
for (const name of Object.keys(DIFFICULTY_PRESETS)) difficulty.add(new Option(name, name));
const chosenPreset = () => difficulty.value as DifficultyName;
difficulty.onchange = () => {
  adaptive.checked = DIFFICULTY_PRESETS[chosenPreset()].adversary === 'adaptive';
};
const modeLabel = { classic: 'Classic', adaptive: 'Adaptive Things' };
const target = byId('target') as HTMLSelectElement;
const destination = byId('destination') as HTMLSelectElement;
const controls = byId('controls') as HTMLFieldSetElement;
const log = byId('log');
const form = document.querySelector('form')!;
const buttons = new Map<string, HTMLButtonElement>();
const grid = byId('grid');
let watch = start(1982);
let { view } = watch;
const sector = byId('sector') as HTMLSelectElement;
const filter = byId('filter') as HTMLSelectElement;
const logChannels = createChannels(byId('log-channels'), log, () => drawLog());
const records = byId('records');
const reports = byId('reports');
const fileChannels = createChannels(byId('file-channels'), byId('file-content'), drawFileLog);
let fileEntries: Entry[] = [];
let fileConflicts: Entry[] = [];
const menu = byId('station-menu') as HTMLDialogElement;
const file = byId('file') as HTMLDialogElement;
const report = byId('report') as HTMLDialogElement;
const input = (id: string) => byId(id) as HTMLInputElement;
const notes = byId('notes') as HTMLTextAreaElement;
const flag = input('flag');
const pick = byId('pick') as HTMLButtonElement;
const deck = createDeck(byId('deck') as HTMLCanvasElement, byId('display'), openFile);
const layout = byId('layout');
layout.onclick = () => {
  const split = document.body.classList.toggle('split');
  layout.setAttribute('aria-pressed', String(split));
  layout.textContent = split ? 'Wide view' : 'Split view';
};
const trace = byId('trace');
const timeline = createTimeline(() => watch, openFile);
const guidance = byId('guidance');
const mode = byId('guidance-mode') as HTMLSelectElement;
const tryAction = byId('try-action');
const expandReadings = byId('expand-readings');
let expanded = false;
expandReadings.onclick = () => {
  expanded = true;
  coach();
};
const guidanceKey = 'rose.guidance.v1';
let observed = false;
let questioned = false;
let reviewed = false;
let recent: Entry[] = [];
try {
  mode.value = localStorage.getItem(guidanceKey) ?? 'off';
} catch { mode.value = 'off'; }

function setGuidance(value: string) {
  mode.value = value;
  try { localStorage.setItem(guidanceKey, value); } catch { /* session only */ }
  coach();
}

function reviewTimeline(id?: CrewId, channel: Selection = logChannels.value, kind: 'CONTRADICTION' | '' = '') {
  timeline.show(id, channel, kind);
  reviewed = true;
  coach();
}
byId('ledger').onclick = () => reviewTimeline();
mode.onchange = () => setGuidance(mode.value);
byId('end-guidance').onclick = () => {
  const finished = mode.value === 'guided' && view.log.some(line => line.type === 'BLOOD_TEST_RESULT');
  setGuidance(finished ? 'hints' : 'off');
};

function coach() {
  const guided = mode.value === 'guided';
  document.body.classList.toggle('guided', guided && !view.ended);
  // Defer idle gauges until the first action. Never cover a storm or outage.
  const introductory = guided && !expanded && !view.ended && view.turn === 0
    && view.powerOn && !view.station.stormActive && view.station.rescueEta === null
    && view.bloodTest.phase === 'IDLE';
  document.body.classList.toggle('introductory', introductory);
  expandReadings.hidden = !introductory;
  guidance.hidden = true;
  if (mode.value === 'off' || view.ended) return;
  const name = target.selectedOptions[0]?.textContent;
  const tested = view.log.some(line => line.type === 'BLOOD_TEST_RESULT');
  show('end-guidance', guided && tested ? 'Hints only' : 'Hide hints');
  function hint(title: string, detail: string, key?: string, label?: string) {
    show('lesson', title);
    show('advice', detail);
    guidance.hidden = false;
    tryAction.hidden = !key || !guided;
    tryAction.textContent = label ?? '';
    tryAction.onclick = () => {
      if (key === 't') {
        const conflict = recent.find(e => e.conflict);
        if (conflict) reviewTimeline(conflict.subjectId, 'ALL', 'CONTRADICTION');
        else reviewTimeline();
      }
      else if (key && commands.has(key)) buttons.get(key)?.click();
    };
  }
  const has = (type: Entry['type']) => recent.some(line => line.type === type);
  if (!view.powerOn) return hint('Power failure', 'Check Orders for the route to the Generator. Bring fuel from Storage if the tank is empty.');
  if (commands.has('a')) return hint('Wire ready', 'Touch the wire to the blood before it cools. Check the name on the dish first.', 'a', '[A] Apply wire');
  if (commands.has('h')) return hint('Heat the sample wire', 'Stay close to the subject. Heat the wire until the meter reads READY, then apply it.', 'h', '[H] Heat wire');
  if (has('BLOOD_TEST_RESULT')) return hint('Test result', 'A negative result only clears someone for this moment. Use the arrows to find another crew member, or check the timeline.', 't', '[T] Review log');
  if (has('CONTRADICTION')) return hint('Conflicting accounts', 'Check the turn in dispute. A bad alibi is a reason to question someone, not a blood result.', 't', '[T] Compare reports');
  if (view.mutiny === 'WARNING') return hint('Mutiny warning', 'The crew may tie you up. Read the file before you ask them to take sides again.', 't', '[T] Review log');
  if (view.station.rescueEta !== null) return hint('Rescue inbound', 'Watch the arrival time. Blizzards can delay rescue. Restrain every surviving Thing before landing.');
  if (commands.has('k')) return hint('Before calling rescue', 'Calling commits you to extraction. Check the crew and plan how to contain exposed Things before landing.');
  if (commands.has('u') || commands.has('f') || commands.has('p')) return hint('Station duty', 'Bring fuel from Storage to the Generator. A working radio lets you call for rescue.');
  if (commands.has('x') && view.crew.find(m => m.id === target.value)?.exposed)
    return hint('Exposed threat', 'Check Orders for your options. An exposed Thing may attack. Review the evidence before spending another turn.', 't', '[T] Review log');
  if (has('TELL')) return hint('A clue', 'Check the crew file for details. Compare what you noticed with other reports before making an accusation.', 't', '[T] Timeline');
  if (!guided) return;
  if (!observed && commands.has('o')) return hint('01 / Observe', 'Watch ' + name + ' for clues. This takes one turn. Read the result before acting again.', 'o', '[O] Observe ' + name);
  if (!questioned && commands.has('i')) return hint('02 / Question', 'Ask ' + name + ' where they were. Compare the answer with what you saw.', 'i', '[I] Question ' + name);
  if (!reviewed && (observed || questioned)) return hint('03 / Compare reports', 'Open the timeline and select a name to read their file. Reading costs no turns. Esc returns here.', 't', '[T] Timeline');
  if (tested) return hint('Take the lead', 'Move with the arrows to find another crew member. Follow Orders or switch to Hints only for occasional help.');
  if (commands.has('b')) return hint('Check a suspicion', 'Choose a nearby subject under Command input. Drawing blood starts a test and costs a turn. You can also keep investigating.', 'b', '[B] Test ' + name);
  hint('Find the crew', 'Look for your orange parka or @ on the CRT map. Use arrows or direction buttons to reach a crew member’s room.');
}

function symbol(member: CrewDossier) {
  if (member.isPlayer) return '@';
  if (member.exposed) return '!';
  return member.id === 'copper' ? 'Co' : member.id === 'childs' ? 'Ch' : member.name[0]!;
}

const { width: MAP_WIDTH, height: MAP_HEIGHT, rooms: ROOMS, vents: VENTS } = station;
const cells = Array.from({ length: MAP_WIDTH * MAP_HEIGHT }, (_, i) => {
  const pos = { x: i % MAP_WIDTH, y: Math.floor(i / MAP_WIDTH) };
  const cell = document.createElement('span');
  grid.append(cell);
  const furniture = station.furniture.find(f => tileIndex(f) === i);
  const doors = station.doors.filter(d => tileIndex(d.a) === i || tileIndex(d.b) === i);
  return { cell, pos, vent: getVentAt(pos), furniture, doors };
});
for (const room of ROOMS) {
  const outline = document.createElement('div');
  outline.style.gridArea = `${room.y1 + 1} / ${room.x1 + 1} / ${room.y2 + 2} / ${room.x2 + 2}`;
  outline.dataset.label = room.name.split(' ')[0]!;
  outline.dataset.room = room.id;
  grid.append(outline);
  sector.add(new Option(room.name, room.id));
}

const drawSills = createSchematic(grid);
const drawFieldControls = createFieldControls(controls, dispatch, id => openFile(id, 'PHYSICAL'));
sector.add(new Option('Follow player', ''), 0);
sector.selectedIndex = 0;
sector.onchange = inspect;
grid.onclick = event => {
  const item = cells.find(({ cell }) => cell === event.target);
  if (!item) return;
  sector.value = getRoomIdAt(item.pos) ?? '';
  inspect();
};
function inspect() {
  deck.focus(sector.value);
  const pos = view.player.pos;
  const room = ROOMS.find(r => r.id === (sector.value || view.player.room));
  const local = !room || room.id === view.player.room;
  const visit = room && view.roomVisits[room.id];
  const inside = (p: Coord) => room ? getRoomIdAt(p) === room.id : position(p) === position(pos);
  const names = view.crew.filter(m => m.alive && m.inSight && m.pos && inside(m.pos)).map(m => m.name);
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
  const field = projectField(watch.environment, view);
  deck.update(visible, view.player.pos, field, recent);
  drawSills(field);
  drawFieldControls(view, watch.lines);
  for (const { cell, pos, vent, furniture, doors } of cells) {
    const index = tileIndex(pos);
    const clues = field.clues.get(index);
    const track = field.tracks.get(index);
    const here = visible.filter(m => m.pos?.x === pos.x && m.pos.y === pos.y);
    const names = here.map(m => m.name);
    if (furniture) names.push(furniture.label);
    for (const door of doors) names.push(door.name + ' ' + view.doors[door.id]);
    if (track) names.push((track.mine ? 'Yours · ' : 'Unknown · ') + track.tread + ' ' + track.dir);
    for (const clue of clues ?? []) names.push((clue.visibleNow ? '' : 'Remembered · ') + clue.detail);
    cell.title = [position(pos), getRoomNameAt(pos), ...(vent ? ['Vent'] : []), ...names].join(' / ');
    cell.className = vent ? 'vent' : '';
    if (!field.lit.has(index) && !here.length) cell.classList.add('fog');
    if (clues) cell.classList.add('clue');
    if (track && !clues && !here.length && !vent) {
      cell.classList.add('track');
      if (track.mine) cell.classList.add('mine');
      cell.style.opacity = String(track.freshness);
    } else cell.style.removeProperty('opacity');
    if (here.length) cell.classList.add('occupied');
    if (here.some(m => m.isPlayer)) cell.classList.add('player');
    const markers = here.map(symbol).join('');
    if (markers.length > 1) cell.classList.add('compact');
    if (markers.length > 2) cell.classList.add('stack');
    const evidence = clues?.[0];
    cell.textContent = markers || (evidence ? (evidence.visibleNow ? '◆' : '◇')
      : vent ? '+' : furniture ? '#' : track ? trackArrows[track.dir] : '.');
  }
}

function whereabouts(m: CrewDossier) {
  if (m.pos) return getRoomNameAt(m.pos);
  if (!m.lastSeen) return 'Unseen';
  return `Last T${pad(m.lastSeen.turn)} · ${getRoomNameAt(m.lastSeen.pos)}`;
}

function status(m: CrewDossier) {
  if (!m.alive) return 'Dead';
  if (m.restrained) return m.exposed ? 'Restrained · ! Thing' : 'Restrained';
  if (m.isPlayer) return 'You';
  if (m.exposed) return '! Thing';
  return m.bloodTest ? `${m.bloodTest.verdict} T${pad(m.bloodTest.turn)}` : 'Unknown';
}

function aliveCount() {
  return view.crew.filter(m => m.alive).length;
}

function crewLabel(member: CrewDossier) {
  return member.name + (watch.notes.get(member.id)?.flagged ? '*' : '');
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
    name.id = 'crew-' + id;
    name.className = 'name';
    name.textContent = crewLabel(m);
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

function reading(gauge: Reading<string | number> | null) {
  return gauge ? `${gauge.value} · T${pad(gauge.turn)}` : '—';
}

function drawStation() {
  const { readings, stormActive, carryingFuel, rescueEta } = view.station;
  show('fuel', reading(readings.fuel));
  show('drums', reading(readings.fuelDrums));
  show('radio-status', reading(readings.radio));
  show('weather', stormActive ? 'Blizzard' : 'Clear');
  byId('weather').classList.toggle('highlight', stormActive);
  show('cargo', carryingFuel ? 'Fuel drum' : 'Nothing');
  show('rescue', rescueEta === null ? 'No call' : `ETA T${pad(rescueEta)}`);
}

const shortcuts: Record<Exclude<Action['type'], 'MOVE'>, string> = {
  VENT_MOVE: 'v', INTERROGATE: 'i', ACCUSE: 'c', RELEASE: 'l', OBSERVE: 'o', ATTACK: 'x',
  BLOOD_TEST_START: 'b', BLOOD_TEST_HEAT: 'h', BLOOD_TEST_APPLY: 'a', WAIT: '.',
  FETCH_FUEL: 'f', REFUEL: 'u', REPAIR_GENERATOR: 'r', REPAIR_RADIO: 'p', CALL_RESCUE: 'k',
};

let available: ReturnType<typeof getAvailableActions> = [];
const commands = new Map<string, Action>();
function bindActions() {
  commands.clear();
  for (const { action } of available) {
    if ('targetId' in action && action.targetId !== target.value) continue;
    if (action.type === 'VENT_MOVE' && action.destVentId !== destination.value) continue;
    const key = action.type === 'MOVE' ? action.dir.toLowerCase() : shortcuts[action.type];
    commands.set(key, action);
  }
  for (const [key, button] of buttons) button.disabled = !commands.has(key);
}

function drawHypothermia() {
  const { active, nextStrikeTurn, lethalForPlayer } = view.hypothermia;
  const banner = byId('hypothermia');
  banner.classList.toggle('lethal', active && lethalForPlayer);
  if (!active || view.ended) {
    banner.replaceChildren();
    return;
  }
  const parts = ['Hypothermia'];
  if (nextStrikeTurn !== null) {
    const remaining = nextStrikeTurn - view.turn;
    parts.push(`Next strike in ${remaining} ${remaining === 1 ? 'turn' : 'turns'} (T${pad(nextStrikeTurn)})`);
  }
  if (lethalForPlayer) parts.push('Next strike lethal for MacReady');
  const warned = view.log.flatMap(line =>
    line.turn === view.turn && line.type === 'THERMAL' && line.subjectId
      ? [dossier(line.subjectId).name] : []);
  if (warned.length) parts.push('Warnings: ' + warned.join(', '));
  banner.textContent = parts.join(' / ');
}

function render(liveStep = false) {
  drawHypothermia();
  const pos = view.player.pos;
  drawStation();
  document.body.classList.toggle('blizzard', view.station.stormActive);
  drawMap();
  syncScore();
  inspect();
  drawCrew();
  show('location', `${getRoomNameAt(pos)} / ${position(pos)}`);
  show('condition', `MacReady · ${view.player.hp}/${view.player.maxHp} HP`);
  byId('condition').classList.toggle('wounded', view.player.hp < view.player.maxHp);
  const weather = view.station.stormActive ? 'Blizzard' : 'Clear';
  const supply = view.powerOn ? 'Power on' : 'Power off';
  show('field-status', [`T${pad(view.turn)}`, `Local ${view.localTemp}°C`, supply, weather].join(' / '));
  show('turn', `Turn ${pad(view.turn)} / ${view.maxTurns}`);
  show('station', `${view.stationTemp}°C`);
  show('local', `${view.localTemp}°C`);
  show('power', view.powerOn ? 'Online' : 'Offline');
  ambient.update(view, watch.lines, liveStep);
  show('mood', view.crewMood);
  show('mutiny', view.mutiny);
  const social = byId('social');
  social.dataset.mutiny = view.mutiny;
  social.classList.toggle('highlight', view.mutiny !== 'NONE');
  show('level', `${view.paranoia}%`);
  (byId('fear') as HTMLMeterElement).value = view.paranoia;

  const test = view.bloodTest;
  const wire = byId('wire') as HTMLMeterElement;
  wire.max = WIRE_READY_TEMP;
  wire.value = test.wireTemp;
  show('heat', `${test.wireTemp} / ${WIRE_READY_TEMP}°C`);
  show('phase', test.targetId ? `${dossier(test.targetId).name} / ${test.phase}` : test.phase);

  available = getAvailableActions(view);
  const nearby = new Set<CrewId>();
  const exits: HTMLOptionElement[] = [];
  for (const { action } of available) {
    if ('targetId' in action && dossier(action.targetId).inReach) nearby.add(action.targetId);
    if (action.type === 'VENT_MOVE') {
      const vent = VENT_BY_ID[action.destVentId]!;
      exits.push(new Option(getRoomNameAt(vent.coord), vent.id));
    }
  }
  const previousTarget = target.value;
  options(target, [...nearby].map(id => new Option(dossier(id).name, id)), 'No crew nearby');
  options(destination, exits, 'Off vent');
  controls.disabled = view.ended;
  guideAction(liveStep && !!previousTarget && !!target.value && target.value !== previousTarget);
}

function dossier(id: CrewId) {
  return view.crew.find(m => m.id === id)!;
}

function guideAction(targetChanged = false) {
  const selected = view.crew.find(m => m.id === target.value);
  bindActions();
  coach();
  const test = view.bloodTest;
  const person = selected?.name;
  const record = selected && status(selected);
  const targetStatus = selected ? `${person} · ${record === 'Unknown' ? 'Untested' : record}` : 'No crew in range';
  let prompt = targetChanged ? 'Target now ' + targetStatus : targetStatus;
  if (test.targetId) {
    const name = dossier(test.targetId).name;
    const sample = `${name}’s sample · ${test.phase} ${test.wireTemp}°C`;
    prompt = selected && (targetChanged || selected.id !== test.targetId)
      ? sample + (targetChanged ? ' / Target now ' : ' / Target ') + person : sample;
  }
  show('prompt', view.endReason?.replaceAll('_', ' ') ?? prompt);
  byId('prompt').classList.toggle('changed', targetChanged);
  show('signal', view.ended ? 'Watch closed' : !view.powerOn ? 'Power failure' :
    test.phase !== 'IDLE' ? 'Blood test' : 'Night watch');
  const tasks: string[] = [];
  if (commands.has('u')) tasks.push('[U] Refuel the generator.');
  if (commands.has('f')) tasks.push('[F] Collect a fuel drum for the generator.');
  if (commands.has('p')) tasks.push('[P] Repair the radio.');
  if (commands.has('k')) tasks.push('[K] Call McMurdo. No recall. Restrain every Thing before landing.');
  if (view.station.rescueEta !== null) tasks.push(`Rescue T${pad(view.station.rescueEta)}. Restrain every Thing before landing.`);
  if (!view.powerOn) tasks.push(`Station ${view.stationTemp}°C. ${commands.has('r') ? '[R] Attempt restart.' : 'Reach Generator (SE).'}`);
  if (test.targetId) {
    const sample = `${dossier(test.targetId).name} / ${test.wireTemp}°C`;
    if (commands.has('a')) tasks.unshift(`[A] Apply wire to ${dossier(test.targetId).name}’s sample before it cools.`);
    else if (commands.has('h')) tasks.unshift(`${sample}. [H] Heat to ${WIRE_READY_TEMP}°C. Stay close.`);
  }

  const question = commands.has('i') && '[I] Question';
  if (selected?.exposed && test.phase === 'IDLE') {
    const choices = [commands.has('x') && '[X] Attack', question];
    tasks.unshift(`${person} exposed / ${choices.filter(Boolean).join(' or ')}.`);
  } else if (!tasks.length && selected?.restrained) {
    const choices = [commands.has('b') && '[B] Draw blood', question, commands.has('l') && '[L] Release'];
    tasks.push(`${person} bound / ${choices.filter(Boolean).join(' / ')}.`);
  } else if (!tasks.length && selected) {
    const choices = [
      commands.has('o') && `[O] Observe ${person}`,
      question,
      commands.has('b') && '[B] Draw blood',
      commands.has('c') && '[C] Ask crew to restrain',
    ];
    tasks.push(choices.filter(Boolean).join(' / ') + '.');
  } else if (!tasks.length) {
    tasks.push(destination.value ? 'On vent. Choose an exit and jump [V].' : 'Enter a crew member’s room or move beside them to investigate.');
  }
  if (view.mutiny === 'WARNING') tasks.unshift('The crew may restrain you.');
  show('orders', view.ended ? 'Review the log or replay this incident.' : tasks.join(' '));
  buttons.get('x')!.title = commands.has('x') ? `Attack ${person}. A blow can kill. Attacking a human raises paranoia.` : '';
  buttons.get('c')!.title = commands.has('c') ? `Ask witnesses to restrain ${person}. A failed accusation can turn the crew against you.` : '';
  buttons.get('b')!.title = commands.has('b') ? `Draw blood from ${person}. Heating and applying the wire take further turns.` : '';
  buttons.get('k')!.title = commands.has('k') ? 'Call McMurdo. The helicopter cannot be recalled.' : '';
  document.body.classList.toggle('emergency', !view.powerOn);
  byId('phase').classList.toggle('ready', test.phase === 'READY');
}
target.onchange = destination.onchange = () => guideAction();

function print(container: HTMLElement, entries: Entry[]) {
  const fragment = document.createDocumentFragment();
  for (const entry of entries) {
    const line = document.createElement('div');
    line.className = entry.category;
    line.dataset.channel = entry.channel;
    if (entry.type === 'THERMAL' && entry.subjectId) line.classList.add('cold-warning');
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
  const entries = watch.lines.slice(offset).filter(e =>
    logChannels.matches(e) && (!filter.selectedIndex || e.category === filter.value));
  if (entries.length) {
    log.querySelector('i')?.remove();
    print(log, entries);
  } else if (!log.childElementCount) {
    const empty = document.createElement('i');
    empty.textContent = 'No matching transmissions.';
    log.append(empty);
  }
  const n = log.querySelector('i') ? 0 : log.childElementCount;
  show('log-count', n + (n === 1 ? ' record' : ' records'));
}
filter.onchange = () => drawLog();

function receipt({ heading, body, source, urgent }: Dispatch) {
  const line = byId('receipt');
  const follow = byId('follow');
  const label = document.createElement('b');
  label.textContent = `T${pad(view.turn)} · ${heading}`;
  line.replaceChildren(...(heading ? [label] : []), body);
  line.classList.toggle('urgent', !!urgent);
  follow.setAttribute('aria-controls', 'timeline');
  if (source?.conflict) {
    follow.textContent = 'Compare T' + pad(source.conflict.aboutTurn);
    follow.onclick = () => reviewTimeline(source.subjectId, 'ALL', 'CONTRADICTION');
  } else if (source?.partnerId) {
    follow.textContent = 'Both files';
    follow.onclick = () => reviewTimeline(undefined, 'SOCIAL');
  } else if (source?.type === 'EVIDENCE_FOUND') {
    follow.textContent = 'View traces';
    follow.setAttribute('aria-controls', 'field-report');
    follow.onclick = () => byId('traces').click();
  } else if (source?.subjectId && !dossier(source.subjectId).isPlayer) {
    const member = dossier(source.subjectId);
    follow.textContent = member.name + ' file';
    follow.setAttribute('aria-controls', 'file');
    follow.onclick = () => openFile(member.id);
  } else {
    follow.textContent = source ? source.channel + ' log' : '[T] Timeline';
    follow.onclick = () => reviewTimeline(undefined, source?.channel);
  }
}

function dispatch(action: PlayerAction) {
  if (view.ended) return;
  const offset = watch.lines.length;
  const before = view;
  view = watch.advance(action);
  if (action.type === 'MOVE' || action.type === 'VENT_MOVE' || action.type === 'DOOR') sector.value = '';
  recent = watch.lines.slice(offset);
  observed ||= action.type === 'OBSERVE';
  questioned ||= action.type === 'INTERROGATE';
  drawLog(offset);
  render(true);
  const note = readTurn(before, view, action, recent);
  receipt(note);
  show('last-action', note.body);
  const impact = recent.some(e => e.type === 'ASSIMILATION' || e.type === 'MUTINY' || e.type === 'DEATH');
  receiver?.play(view.bloodTest.phase === 'READY' && action.type === 'BLOOD_TEST_HEAT' ? 'ready'
    : impact ? 'impact' : note.urgent ? 'ping' : action.type === 'MOVE' ? 'step'
    : action.type === 'WAIT' ? undefined : 'key');
  if (view.ended) incident();
}

for (const button of controls.querySelectorAll<HTMLButtonElement>('button[data-key]')) {
  const key = button.dataset.key!;
  buttons.set(key, button);
  button.setAttribute('aria-keyshortcuts', key);
  if (!button.closest('.directions')) {
    const hint = document.createElement('kbd');
    hint.textContent = key;
    button.prepend(hint, ' ');
  }
  button.onclick = () => {
    const action = commands.get(key);
    if (action) dispatch(action);
  };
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
  guide.querySelector('div')!.scrollTop = 0;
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
  if (event.target === log) {
    if (event.key === 'Escape') log.blur();
    if (event.key.startsWith('Arrow')) return;
  }
  if (event.key.toLowerCase() === 'm') {
    byId('menu').click();
    return;
  }
  if (event.key.toLowerCase() === 't') {
    reviewTimeline();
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
    const button = buttons.get(key)!;
    if (!view.ended && button.disabled) {
      if (button.title) receipt({ heading: '', body: 'Blocked / ' + button.title });
      else {
        const command = button.lastChild?.textContent?.trim();
        const subject = button.parentElement === target.parentElement && !['a', 'h'].includes(key)
          ? target.selectedOptions[0]?.textContent : null;
        const where = subject ? ' / ' + subject : ' here';
        receipt({ heading: 'No turn spent', body: command + ' unavailable' + where + '.' });
      }
    } else button.click();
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
  if (entry.type === 'CONTRADICTION' || entry.type === 'DEATH') return false;
  if (entry.type === 'TELL' && member.tells.some(t => t.turn === entry.turn && entry.message.endsWith(t.detail))) return false;
  if (entry.type === 'INTERROGATE' && member.statements.some(s => s.turn === entry.turn && entry.message.endsWith(s.text))) return false;
  if (entry.type === 'BLOOD_TEST_RESULT' && member.bloodTest?.turn === entry.turn) return false;
  if (entry.type === 'OBSERVE' && entry.channel === 'PHYSICAL' && member.physicalClues.some(
    c => c.turn === entry.turn && c.detail === entry.message,
  )) return false;
  return entry.subjectId === member.id || entry.partnerId === member.id ||
    (entry.type === 'ATTACK' && entry.message.startsWith(member.name + ' '));
}

function evidenceLabel(member: CrewDossier, item: EvidenceReceiptItem) {
  if (item.kind === 'PHYSICAL' || item.kind === 'TRACKS') {
    const clue = member.physicalClues.find(c => c.turn === item.turn && c.detail === item.text);
    if (clue) {
      const place = ROOMS.find(room => room.id === clue.placedRoom)?.name ?? 'Corridor';
      return `${item.kind} / ${clue.kind.replaceAll('_', ' ')} · ${place} T${pad(clue.placedTurn)}`;
    }
  }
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

function drawDeathReport(id: CrewId) {
  const death = view.deathReports.find(report => report.victimId === id);
  const panel = byId('death-report');
  panel.replaceChildren();
  panel.hidden = !death;
  if (!death) return;

  const title = document.createElement('h3');
  title.id = 'death-title';
  title.textContent = `Death report / T${pad(death.turn)}`;
  panel.append(title);
  for (const text of deathDetails(view, death)) {
    const line = document.createElement('div');
    line.textContent = text;
    panel.append(line);
  }
}

function drawFileLog() {
  const category = fileChannels.value;
  const conflict = fileConflicts.filter(fileChannels.matches).at(-1);
  const compare = byId('compare');
  compare.hidden = !conflict?.conflict || timeline.panel.open;
  if (conflict?.conflict) {
    compare.textContent = 'Compare accounts for T' + pad(conflict.conflict.aboutTurn);
  }
  for (const item of records.querySelectorAll('li')) {
    item.hidden = category !== 'ALL' && item.dataset.channel !== category;
  }
  records.scrollTop = 0;
  const receipt = records.querySelector('li:not([hidden])');
  byId('forensics').hidden = !receipt;
  reports.replaceChildren();
  const entries = fileEntries.filter(fileChannels.matches);
  reports.hidden = !entries.length && !!receipt;
  if (entries.length) print(reports, entries);
  else if (!receipt) reports.textContent = category === 'ALL' ? 'No reports on file.' : 'No matching transmissions.';
}

function openFile(id: CrewId, category: Selection = 'ALL') {
  drawDeathReport(id);
  const member = dossier(id);
  const image = coats[id];
  byId('portrait').style.backgroundPosition = `${image%4 * 100/3}% ${Math.floor(image/4)*100}%`;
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
  show('file-note', fileNote(member, view, watch.lines));
  fileConflicts = watch.lines.filter(e => e.conflict?.crewIds.includes(id));
  fileEntries = watch.lines.filter(e => concerns(e, member));
  fileChannels.select(category);
  records.replaceChildren();
  for (const evidence of buildEvidenceReceipt(member)) {
    const item = document.createElement('li');
    const stamp = document.createElement('b');
    item.dataset.kind = evidence.kind;
    const weight = evidence.weight > 0 ? `+${evidence.weight}` : String(evidence.weight);
    stamp.textContent = `T${pad(evidence.turn)} · ${weight} · ${evidenceLabel(member, evidence)}`;
    const conflict = evidence.kind === 'CONTRADICTION' && member.contradictions.find(
      c => c.kind === 'PHYSICAL' && c.turn === evidence.turn && evidence.text === `${c.kind}: ${c.message}`,
    );
    if (conflict) {
      stamp.textContent = `T${pad(evidence.turn)} · ${weight} · PHYSICAL CONTRADICTION`;
    }
    item.dataset.channel = conflict || evidence.kind === 'PHYSICAL' || evidence.kind === 'TRACKS'
      || evidence.kind === 'BLOOD_TEST_RESULT' ? 'PHYSICAL' : 'SOCIAL';
    item.append(stamp, document.createElement('br'), conflict ? conflict.message : evidence.text);
    records.append(item);
  }
  byId('file-channels').hidden = !fileEntries.length && !records.childElementCount;
  notes.value = watch.notes.get(id)?.text ?? '';
  flag.checked = watch.notes.get(id)?.flagged ?? false;
  notes.oninput = flag.onchange = event => {
    if (notes.value || flag.checked) watch.notes.set(id, { text: notes.value, flagged: flag.checked });
    else watch.notes.delete(id);
    if (event.target === flag) show('crew-' + id, crewLabel(member));
  };
  trace.hidden = timeline.panel.open;
  byId('compare').onclick = () => {
    file.close();
    reviewTimeline(id, fileChannels.value, 'CONTRADICTION');
  };
  trace.onclick = () => {
    file.close();
    reviewTimeline(id, fileChannels.value);
  };
  pick.disabled = view.ended || ![...target.options].some(option => option.value === id);
  const distant = member.alive && !member.isPlayer && member.inSight && !member.inReach && !view.ended;
  pick.textContent = distant ? 'In sight · Out of reach' : pick.disabled ? 'Unavailable' : 'Select ' + member.name;
  pick.onclick = () => {
    target.value = id;
    guideAction();
    file.close();
    timeline.panel.close();
    (byId('field-report') as HTMLDialogElement).close();
    target.focus();
  };
  file.showModal();
  file.scrollTop = file.querySelector('.paper')!.scrollTop = 0;
  drawFileLog();
}

const endings: Record<EndReason, [string, string]> = {
  HUMANS_WIN: ['Containment confirmed', 'Outpost 31 is clear. For the first time this watch, you can trust the names on the duty sheet.'],
  THINGS_WIN: ['Station lost', 'Strike Outpost 31 from the relief schedule. No human crew remain.'],
  MACREADY_DEAD: ['MacReady killed', 'The pilot’s entry ends here. His name is still at the top of the watch sheet.'],
  MACREADY_ASSIMILATED: ['MacReady assimilated', 'You hear your own voice calling the others inside. You didn’t say a word.'],
  FROZEN_OUTPOST: ['Outpost frozen', 'The temperature trace ends here. The pen froze against the paper.'],
  MACREADY_RESTRAINED: ['MacReady restrained', 'You spent the watch deciding who could be trusted. The crew made its own decision.'],
  TURN_LIMIT: ['Watch expired', 'Last entry of the watch. No one can sign the station clear.'],
};
function incident() {
  const result = watch.report;
  if (!result) return;
  const { endReason, endDetail, stats, crew } = result;
  const [title, message] = endings[endReason];
  show('verdict', title);
  show('rescue-verdict', endDetail ? ` · ${endDetail.replaceAll('_', ' ')}` : '');
  show('dispatch', endDetail ? result.headline : message);
  show('summary', `Incident ID ${watch.seed} / ${modeLabel[watch.mode]} / ${watch.preset.toUpperCase()} / ${result.turns} turns / ${view.stationTemp}°C / ${view.paranoia}% paranoia / Mood ${view.crewMood} / Mutiny ${view.mutiny}`);
  show('score', `${result.outcome} · Score ${result.score}`);
  const turningPoints = byId('turning-points');
  turningPoints.replaceChildren();
  for (const point of reconstruct(view, watch.lines)) {
    const row = document.createElement('li');
    const label = document.createElement('b');
    label.textContent = `T${pad(point.turn)} · ${point.heading}`;
    row.append(label, point.body);
    turningPoints.append(row);
  }
  const exposed = view.crew.filter(m => m.exposed).map(m => m.name);
  const messengers = new Set(view.deathReports.flatMap(d => d.discovererId && (d.method === 'INTERCOM' || d.method === 'RUNNER')
    ? [dossier(d.discovererId).name + ' (' + d.method.toLowerCase() + ')'] : []));
  show('roll', [
    messengers.size && 'Raised the alarm / ' + [...messengers].join(', '),
    exposed.length && 'Exposed on watch / ' + exposed.join(', '),
  ].filter(Boolean).join('\n'));
  byId('reconstruction').hidden = !turningPoints.childElementCount && !byId('roll').textContent;
  show('results', [
    `Survivors · Humans ${stats.humansSurviving} / Things ${stats.thingsSurviving}`,
    `Blood tests ${stats.bloodTests} / Positive ${stats.thingsExposed} / Negative ${stats.humansCleared}`,
    `Accusations on Things ${stats.accusationsOnThings}/${stats.accusations} / Contradictions ${stats.contradictionsFound}`,
  ].join('\n'));
  const fates = byId('fates') as HTMLTableSectionElement;
  fates.replaceChildren();
  for (const member of crew) {
    const row = fates.insertRow();
    row.insertCell().textContent = member.name;
    row.insertCell().textContent = member.wasThing ? 'Thing' : 'Human';
    row.insertCell().textContent = member.infectedOnTurn === null ? '—' : `T${pad(member.infectedOnTurn)}`;
    row.insertCell().textContent = !member.alive ? 'Dead' : member.restrained ? 'Bound' : 'Alive';
  }
  byId('highlights').replaceChildren();
  byId('review').hidden = false;
  report.showModal();
  report.scrollTop = report.querySelector('.paper')!.scrollTop = 0;
  const highlights = byId('highlights');
  print(highlights, watch.lines.filter(e => e.type !== 'GAME_END' && (e.category === 'Evidence' || e.category === 'Alerts')));
  if (!highlights.childElementCount) highlights.textContent = 'No transmissions recorded.';
}
byId('review').onclick = incident;
byId('replay').onclick = () => {
  report.close();
  initialize(start(watch.seed, watch.preset, watch.mode));
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.onclick = () => button.closest('dialog')!.close();
}

let audio: AudioContext | undefined;
let score: ReturnType<typeof createScore> | undefined;
let receiver: ReturnType<typeof createReceiver> | undefined;
const sound = input('sound');
const enabled = input('soundtrack');
const volume = input('volume');
enabled.disabled = sound.disabled = volume.disabled = !window.AudioContext;

function syncScore() {
  score?.setScene(view.ended ? 'closed' : !view.powerOn ? 'outage' :
    view.bloodTest.phase !== 'IDLE' ? 'test' : 'watch');
}
function mixAudio() {
  const level = volume.valueAsNumber / 100;
  score?.update(enabled.checked && !document.hidden, level);
  receiver?.update(sound.checked && !document.hidden, level);
}
function resumeAudio() {
  audio ??= new AudioContext();
  void audio.resume();
  return audio;
}
enabled.onchange = () => {
  if (enabled.checked) {
    const context = resumeAudio();
    score ??= createScore(context);
    syncScore();
  }
  mixAudio();
};
volume.oninput = mixAudio;
document.addEventListener('visibilitychange', mixAudio);
sound.onchange = () => {
  if (sound.checked) {
    const context = resumeAudio();
    receiver ??= createReceiver(context);
  }
  ambient.notifyAudioToggle(sound.checked);
  mixAudio();
  if (sound.checked) receiver?.play('key');
};
const ambient = createAmbientLife({
  plainToggle: input('plain'),
  soundToggle: sound,
  onDisplayChange: deck.repaint,
  stationValueEl: byId('station'),
  localValueEl: byId('local'),
  gaugesEl: byId('gauges'),
});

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

const tape = createWatchSlot({
  read: key => localStorage.getItem(key),
  write: (key, text) => localStorage.setItem(key, text),
});
const load = byId('load') as HTMLButtonElement;
let preview: string | undefined;
function scanTape() {
  const result = tape.read();
  if (!('watch' in result)) {
    load.disabled = true;
    preview = undefined;
    const message = {
      empty: 'Tape empty.',
      damaged: 'Tape damaged or unavailable. Current watch preserved.',
      incompatible: 'Tape unavailable or incompatible with this build.',
    }[result.status];
    return { message };
  }
  load.disabled = false;
  const saved = result.watch;
  preview = result.text;
  const label = { current: '', legacy: 'Legacy tape / ', recovered: 'Recovered tape / ' }[result.status];
  const details = `Incident ID ${saved.seed} / Turn ${saved.view.turn} / ${getRoomNameAt(saved.view.player.pos)} / ${saved.preset} / ${modeLabel[saved.mode]}`;
  return { saved, details, message: label + details };
}
byId('menu').onclick = () => {
  show('slot', scanTape().message);
  menu.showModal();
  menu.querySelector('.paper')!.scrollTop = 0;
};
byId('brief').onclick = () => {
  menu.close();
  byId('help').click();
};
byId('save').onclick = () => {
  try {
    rememberSelection();
    const text = watch.tape();
    const status = tape.save(text);
    const tapeInfo = scanTape();
    if (status === 'failed' || preview !== text) {
      const available = tapeInfo.saved ? ' ' + tapeInfo.message : '';
      return show('slot', 'Save failed. Check browser storage.' + available);
    }
    const warning = status === 'slot-only' ? ' Legacy copy unavailable.' : '';
    show('slot', 'Saved / ' + tapeInfo.details + warning);
  } catch {
    show('slot', 'Save failed. Check browser storage.');
  }
};
load.onclick = () => {
  // Storage may have changed since the menu opened. Never silently swap
  // the displayed watch for a different incident or a recovered turn.
  const expected = preview;
  const { saved, message } = scanTape();
  if (!saved) return show('slot', 'Load failed. Current watch preserved.');
  if (preview !== expected) {
    return show('slot', 'Tape changed. Current watch preserved. Check before loading again. ' + message);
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
  receiver?.hush();
  deck.reset();
  view = watch.view;
  ambient.reset(view);
  seed.value = '';
  advanced.open = false;
  expanded = false;
  recent = [];
  show('last-action', '');
  observed = view.turn > 0;
  questioned = view.log.some(line => line.type === 'INTERROGATE');
  reviewed = false;
  difficulty.value = watch.preset;
  show('preset', watch.preset);
  for (const id of ['verdict', 'rescue-verdict', 'dispatch', 'summary', 'score', 'results', 'fates', 'highlights', 'turning-points', 'roll']) {
    byId(id).replaceChildren();
  }
  // A fresh incident must not inherit the previous watch's open case or notes.
  fileEntries = fileConflicts = [];
  notes.value = '';
  flag.checked = false;
  for (const id of ['identity', 'bio', 'last', 'file-note', 'death-report', 'records', 'reports', 'compare']) {
    byId(id).replaceChildren();
  }
  byId('field-report').querySelector('.paper')!.replaceChildren();
  adaptive.checked = watch.mode === 'adaptive';
  show('mode', modeLabel[watch.mode]);
  sector.value = '';
  filter.selectedIndex = 0;
  logChannels.select('ALL');
  target.replaceChildren();
  destination.replaceChildren();
  byId('review').hidden = true;
  show('session', `Incident ID ${watch.seed}`);
  receipt(view.turn ? { heading: 'Tape restored', body: 'Review the last transmissions before you move.' }
    : { heading: 'Night watch', body: 'You know every face on this shift. So does the thing that copies them.' });
  drawLog();
  render();
  for (const [select, value] of [[target, watch.selection.target], [destination, watch.selection.exit]] as const) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  guideAction();
  window.scrollTo(0, 0);
  if (view.ended) incident();
}
const advanced = byId('incident-options') as HTMLDetailsElement;
advanced.ontoggle = () => { if (!advanced.open) seed.value = ''; };
seed.oninvalid = () => { advanced.open = true; };
form.onsubmit = event => {
  event.preventDefault();
  seed.blur();
  adaptive.blur();
  difficulty.blur();
  // A clock-based incident number is an input to the deterministic simulation.
  const incidentId = seed.value ? seed.valueAsNumber : Number(String(Date.now()).slice(-9));
  initialize(start(incidentId, chosenPreset(), adaptive.checked ? 'adaptive' : 'classic'));
};
initialize(watch);

const tutorial = createTutorial(() => setGuidance('guided'));
byId('tutorial-open').onclick = () => tutorial.show();
byId('tutorial-replay').onclick = () => tutorial.show();
if (tutorial.enabled()) tutorial.show();

// The receiver warms up without taking focus or swallowing the first command.
if (!tutorial.panel.open && !isReducedMotionActive()) {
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
