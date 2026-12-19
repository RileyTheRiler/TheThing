import { buildEvidenceReceipt, type CrewDossier, type Reading } from '../sim/perception';
import { DIFFICULTY_PRESETS, getAvailableActions, type DifficultyName } from '../sim/gameloop';
import {
  tileIndex, VENT_BY_ID,
  getRoomIdAt, getRoomNameAt, getVentAt,
} from '../sim/map';
import type { Action, Coord, CrewId, EndReason } from '../sim/types';

import type { PlayerAction } from '../sim/environment';
import { createSources, evidenceLabel, locationRecord, sourceOf } from './dossier';
import { createNotebook } from './notebook';
import { createPlan } from './plan';
import { createDeck } from './deck';
import { portrait } from './cast';
import { station } from './station';
import { projectField } from './traces';
import { arrows as trackArrows, createFieldControls, createSchematic, type MapReference } from './field';
import { createFoley, createOutput } from './audio';
import { sampleChange, type SampleChange } from './sample';
import { createInstrument } from './instrument';
import { createScore } from './music';
import { createReplay } from './replay';
import { course, saveTranscript } from './archive';
import { createTimeline } from './timeline';
import { createChannels, type Selection } from './channels';
import { createTutorial } from './tutorial';
import { start, restore, pad, position, deathDetails, type Entry } from './watch';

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
const fileChannels = createChannels(byId('file-channels'), byId('file-content'), () => {
  sources.select();
  drawFileLog();
});
const sources = createSources(byId('file-sources'), records, () => {
  fileChannels.select('ALL');
  drawFileLog();
  const heading = byId('receipt-heading');
  const paper = heading.closest('.paper')!;
  if (sources.value && paper.getBoundingClientRect().bottom - heading.getBoundingClientRect().top < 120) {
    byId('history').scrollIntoView({ block: 'start' });
    // The filter can scroll out of view on short screens. Keep the next
    // keyboard stop with the receipt the reader just opened.
    heading.focus({ preventScroll: true });
  }
});
let fileEntries: Entry[] = [];
const menu = byId('station-menu') as HTMLDialogElement;
const file = byId('file') as HTMLDialogElement;
const report = byId('report') as HTMLDialogElement;
const input = (id: string) => byId(id) as HTMLInputElement;
const notes = byId('notes') as HTMLTextAreaElement;
const flag = input('flag');
const pick = byId('pick') as HTMLButtonElement;
const deck = createDeck(byId('deck') as HTMLCanvasElement, byId('display'), openFile, key => buttons.get(key)?.click(),
  blocked);
const layout = byId('layout');
layout.onclick = () => {
  const split = document.body.classList.toggle('split');
  layout.setAttribute('aria-pressed', String(split));
  layout.textContent = split ? 'Wide view' : 'Split view';
};
const trace = byId('trace');
const locate = byId('locate') as HTMLButtonElement;
const follow = byId('return-player');
let reference: MapReference | undefined;
const replay = createReplay();
function reconstruct(turn = 0) {
  const data = watch.reconstruction;
  if (data) replay.show(data, turn);
}
byId('reconstruct').onclick = () => reconstruct();
byId('export-watch').onclick = () => {
  const data = watch.reconstruction;
  if (data) saveTranscript(data);
};
const timeline = createTimeline(() => watch, openFile);
const notebook = createNotebook(
  () => ({ view, seed: watch.seed, lines: watch.lines, notes: watch.notes, target: target.value }),
  {
    file(id, edit) {
      openFile(id);
      if (edit) notes.focus();
    },
    map: locateRecord,
    turn: turn => reviewTimeline({ turn }),
    flag: (id, value) => updateNote(id, watch.notes.get(id)?.text ?? '', value),
  },
);
byId('journal').onclick = notebook.show;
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

function reviewTimeline(link?: number | 'latest' | { turn: number }) {
  // A direct link must work even when the radio is on another channel.
  timeline.show(undefined, link === undefined ? logChannels.value : 'ALL', link);
  reviewed = true;
  coach();
}
byId('ledger').onclick = () => reviewTimeline();
const turnLog = byId('turn-log');
turnLog.onclick = () => reviewTimeline('latest');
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
      if (key === 't') reviewTimeline();
      else if (key && commands.has(key)) buttons.get(key)?.click();
    };
  }
  const has = (type: Entry['type']) => recent.some(line => line.type === type);
  if (!view.powerOn) return hint('Power failure', 'Check Orders for the route to the Generator. Bring fuel from Storage if the tank is empty.');
  if (commands.has('a')) return hint('Wire ready', 'Apply the wire to the sample before it cools. A clean result only clears someone for this moment.', 'a', '[A] Apply wire');
  if (commands.has('h')) return hint('Heat the sample wire', 'Stay close to the subject. Heat the wire until the meter reads READY, then apply it.', 'h', '[H] Heat wire');
  if (has('BLOOD_TEST_RESULT')) return hint('Test result', 'A negative result only clears someone for this moment. Use the arrows to find another crew member, or check the timeline.', 't', '[T] Review log');
  if (has('CONTRADICTION')) return hint('Conflicting accounts', 'Compare the statement with earlier sightings. A contradiction alone does not prove infection.', 't', '[T] Compare reports');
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

const plan = createPlan(() => ({
  view, visible: watch.environment.visibleTiles,
  exits: available.flatMap(({ action }) => action.type === 'VENT_MOVE' ? [VENT_BY_ID[action.destVentId]!.coord] : []),
}), locateRecord, room => {
  if (document.body.dataset.view) views[0]!.click();
  reference = undefined;
  sector.value = room;
  inspect();
  follow.focus({ preventScroll: true });
  grid.closest('section')!.scrollIntoView({ block: 'nearest' });
});

const drawSills = createSchematic(grid);
const drawFieldControls = createFieldControls(controls, dispatch, reviewTimeline, locateRecord);

function locateRecord(record: MapReference) {
  notebook.close();
  if (document.body.dataset.view) views[0]!.click();
  sector.value = '';
  reference = record;
  inspect();
  follow.focus({ preventScroll: true });
  grid.closest('section')!.scrollIntoView({ block: 'nearest' });
}
follow.onclick = () => {
  reference = undefined;
  sector.value = '';
  inspect();
  (byId('display').hidden ? sector : byId('display')).focus({ preventScroll: true });
};
sector.add(new Option('Follow player', ''), 0);
sector.selectedIndex = 0;
sector.onchange = inspect;
grid.onclick = event => {
  const item = cells.find(({ cell }) => cell === event.target);
  if (!item) return;
  reference = undefined;
  sector.value = getRoomIdAt(item.pos) ?? '';
  inspect();
};
function inspect() {
  deck.focus(sector.value, reference?.pos);
  const pos = view.player.pos;
  const selected = reference ? getRoomIdAt(reference.pos) : sector.value || view.player.room;
  const room = ROOMS.find(r => r.id === selected);
  follow.hidden = !reference && !sector.value;
  grid.querySelector('.map-pin')?.classList.remove('map-pin');
  sector.hidden = byId('scan').hidden = !!reference;
  byId('map-reference').hidden = !reference;
  if (reference) {
    const { pos, label } = reference;
    cells[tileIndex(pos)]?.cell.classList.add('map-pin');
    show('map-reference', label + ' / ' + (room?.name ?? 'Corridor') + ' · ' + position(pos));
  } else show('map-reference', '');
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
  const stamp = document.createElement('span');
  if (local) stamp.className = 'local-reading';
  stamp.textContent = reading + ' / ';
  byId('scan').replaceChildren(stamp, occupants + ' / ' + (vents.length ? 'Vent ' + vents.join(' · ') : 'No vent'));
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
  if (m.restrained) return 'Restrained';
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

const drawSample = createInstrument(openFile);
function render(change?: SampleChange) {
  drawHypothermia();
  const pos = view.player.pos;
  drawStation();
  document.body.classList.toggle('blizzard', view.station.stormActive);
  drawMap();
  syncScore();
  inspect();
  drawCrew();
  show('location', `${getRoomNameAt(pos)} / ${position(pos)}`);
  show('vitals', `HP ${view.player.hp}/${view.player.maxHp}`);
  byId('vitals').classList.toggle('wounded', view.player.hp < view.player.maxHp);
  const weather = view.station.stormActive ? 'Blizzard' : 'Clear';
  const supply = view.powerOn ? 'Power on' : 'Power off';
  const climate = view.mutiny === 'NONE' ? 'Crew ' + view.crewMood : '! ' + view.mutiny;
  show('field-status', [`T${pad(view.turn)}`, `${view.localTemp}°C`, supply, weather, climate].join(' / '));
  show('split-mood', climate);
  show('turn', `Turn ${pad(view.turn)} / ${view.maxTurns}`);
  show('station', `${view.stationTemp}°C`);
  show('local', `${view.localTemp}°C`);
  show('power', view.powerOn ? 'Online' : 'Offline');
  show('mood', view.crewMood);
  show('mutiny', view.mutiny);
  const social = byId('social');
  social.dataset.mutiny = view.mutiny;
  social.classList.toggle('highlight', view.mutiny !== 'NONE');
  show('level', `${view.paranoia}%`);
  (byId('fear') as HTMLMeterElement).value = view.paranoia;

  drawSample(view, change);

  available = getAvailableActions(view);
  plan.update();
  const nearby = new Set<CrewId>();
  const exits: HTMLOptionElement[] = [];
  for (const { action } of available) {
    if ('targetId' in action && dossier(action.targetId).inReach) nearby.add(action.targetId);
    if (action.type === 'VENT_MOVE') {
      const vent = VENT_BY_ID[action.destVentId]!;
      exits.push(new Option(getRoomNameAt(vent.coord), vent.id));
    }
  }
  options(target, [...nearby].map(id => new Option(dossier(id).name, id)), 'No crew nearby');
  options(destination, exits, 'Off vent');
  controls.disabled = view.ended;
  guideAction();
}

function dossier(id: CrewId) {
  return view.crew.find(m => m.id === id)!;
}

const contactFile = byId('contact-file');
contactFile.onclick = () => {
  const selected = view.crew.find(m => m.id === target.value);
  if (selected) openFile(selected.id);
};

function guideAction() {
  const selected = view.crew.find(m => m.id === target.value);
  deck.select(target.value);
  bindActions();
  coach();
  const test = view.bloodTest;
  const person = selected?.name;
  contactFile.hidden = !selected;
  contactFile.title = selected ? 'Open ' + selected.name + ' file · no turn' : '';
  contactFile.setAttribute('aria-label', contactFile.title || 'Selected file');
  contactFile.style.backgroundPosition = '';
  if (selected) portrait(contactFile, selected.id);
  const restraint = selected?.restrained ? ' / Restrained' : '';
  show('prompt', view.endReason?.replaceAll('_', ' ') ?? (target.value ? 'In range / ' + person + restraint : 'No crew in range'));
  show('signal', view.ended ? 'Watch closed' : !view.powerOn ? 'Power failure' :
    test.phase !== 'IDLE' ? 'Blood test' : 'Night watch');
  const tasks: string[] = [];
  if (commands.has('u')) tasks.push('[U] Refuel the generator.');
  if (commands.has('f')) tasks.push('[F] Collect a fuel drum for the generator.');
  if (commands.has('p')) tasks.push('[P] Repair the radio.');
  if (commands.has('k')) tasks.push('[K] Call rescue. Restrain all Things before landing.');
  if (!view.powerOn) tasks.push(`${view.stationTemp}°C. ${buttons.get('r')!.disabled ? 'Reach Generator (SE).' : '[R] Attempt restart.'}`);
  if (test.targetId) {
    const wire = `${dossier(test.targetId).name} / ${test.wireTemp}°C`;
    if (commands.has('a')) tasks.push(wire + ' / [A] Apply wire now.');
    if (commands.has('h')) tasks.push(wire + ' / [H] Heat wire. Stay in range.');
  }

  const question = commands.has('i') && '[I] Question';
  if (selected?.exposed && test.phase === 'IDLE') {
    const choices = [commands.has('x') && '[X] Attack', question];
    tasks.unshift(`${person} exposed / ${choices.filter(Boolean).join(' or ')}.`);
  } else if (!tasks.length && selected?.restrained) {
    tasks.push(`[B] Test ${person} or [L] release them.`);
  } else if (!tasks.length && selected) {
    const choices = [
      commands.has('o') && `[O] Observe ${person}`,
      question,
      commands.has('b') && '[B] Draw blood',
    ];
    tasks.push(choices.filter(Boolean).join(' / ') + '.');
  } else if (!tasks.length) {
    tasks.push(destination.value ? 'On vent. Choose an exit and jump [V].' : 'Enter a crew member’s room or move beside them to investigate.');
  }
  show('orders', view.ended ? 'Review the log or replay this incident.' : tasks.join(' '));
  document.body.classList.toggle('emergency', !view.powerOn);
}
target.onchange = destination.onchange = guideAction;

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

const ack = byId('ack') as HTMLButtonElement;
ack.onclick = () => {
  ack.textContent = 'Filed';
  ack.disabled = true;
  foley?.relay();
};

function blocked(reason: string) {
  foley?.bump();
  turnLog.hidden = ack.hidden = true;
  show('receipt', 'Blocked / ' + reason);
}

// Disabled controls cannot dispatch a click. A direct press can still
// explain the public step blocker on devices without hover or a keyboard.
controls.addEventListener('pointerdown', event => {
  const button = event.target;
  if (!view.ended && button instanceof HTMLButtonElement && button.disabled && button.title
      && button.closest('.directions')) blocked(button.title);
}, true);

function dispatch(action: PlayerAction, label?: string) {
  if (view.ended) return;
  const before = view;
  const offset = watch.lines.length;
  view = watch.advance(action, label);
  reference = undefined;
  if (action.type === 'MOVE' || action.type === 'VENT_MOVE' || action.type === 'DOOR') sector.value = '';
  recent = watch.lines.slice(offset);
  observed ||= action.type === 'OBSERVE';
  questioned ||= action.type === 'INTERROGATE';
  drawLog(offset);
  const sample = sampleChange(before, view, recent);
  render(sample);
  const priority = recent.find(e => e.type === 'CONTRADICTION')
    ?? recent.find(e => e.type === 'TELL')
    ?? recent.find(e => e.type === 'BLOOD_TEST_RESULT')
    ?? recent.find(e => e.category === 'Alerts')
    ?? recent.find(e => action.type === 'DOOR' && e.type === 'DOOR')
    ?? recent.find(e => e.category === 'Evidence');
  const result = (priority ?? recent[0])?.message
    ?? (action.type === 'OBSERVE' ? 'Observation complete. Check the crew file for evidence.' : 'Turn complete.');
  show('receipt', result);
  show('last-action', result);
  turnLog.hidden = view.ended || recent.length < 2;
  if (!turnLog.hidden) {
    turnLog.textContent = '+' + (recent.length - 1) + ' more';
    turnLog.title = 'Review all ' + recent.length + ' transmissions from T' + pad(view.turn);
    turnLog.setAttribute('aria-label', turnLog.textContent + ' · ' + turnLog.title);
  }
  ack.hidden = view.ended || !priority || priority.category === 'Station';
  ack.disabled = false;
  ack.textContent = 'Ack';
  foley?.turn(recent, action.type, before.powerOn, view, sample);
  if (view.ended) incident();
}

for (const button of controls.querySelectorAll<HTMLButtonElement>('button[data-key]')) {
  const key = button.dataset.key!;
  buttons.set(key, button);
  if (!button.closest('.directions')) {
    const hint = document.createElement('kbd');
    hint.textContent = key;
    button.prepend(hint, ' ');
  }
  button.onclick = () => {
    const action = commands.get(key);
    if (action) dispatch(action, available.find(option => option.action === action)?.label);
  };
}

const guide = byId('guide') as HTMLDialogElement;
const manual = guide.querySelector('div')!;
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
  manual.scrollTop = 0;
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
    if (event.key === 'PageUp' || event.key === 'PageDown') {
      event.preventDefault();
      manual.scrollBy(0, manual.clientHeight * (event.key === 'PageDown' ? .9 : -.9));
    }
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
  if (event.key.toLowerCase() === 'z') {
    plan.show();
    return;
  }
  if (event.key.toLowerCase() === 'j') {
    notebook.show();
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
    if (!view.ended && button.disabled && button.title) blocked(button.title);
    else button.click();
  }
});

byId('theme').onclick = () => {
  const amber = document.body.classList.toggle('amber');
  byId('theme').setAttribute('aria-pressed', String(amber));
  show('theme', amber ? 'Green' : 'Amber');
  deck.select(target.value);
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
  if (entry.subjectId === member.id) {
    if (entry.type === 'INTERROGATE' && member.statements.some(s =>
      s.turn === entry.turn && entry.message === member.name + ': ' + s.text)) return false;
    if (entry.type === 'TELL' && member.tells.some(t =>
      t.turn === entry.turn && entry.message.endsWith(t.detail))) return false;
  }
  if (entry.type === 'OBSERVE' && entry.channel === 'PHYSICAL' && member.physicalClues.some(
    c => c.turn === entry.turn && c.detail === entry.message,
  )) return false;
  return entry.subjectId === member.id || entry.partnerId === member.id ||
    (entry.type === 'ATTACK' && entry.message.startsWith(member.name + ' '));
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
  return death;
}

function drawFileLog() {
  const category = fileChannels.value;
  show('receipt-heading', sources.title);
  for (const item of records.querySelectorAll('li')) {
    item.hidden = sources.value ? item.dataset.source !== sources.value
      : category !== 'ALL' && item.dataset.channel !== category;
  }
  records.scrollTop = 0;
  const receipt = records.querySelector('li:not([hidden])');
  byId('forensics').hidden = !receipt;
  reports.replaceChildren();
  const entries = sources.value ? [] : fileEntries.filter(fileChannels.matches);
  reports.hidden = !entries.length && !!receipt;
  if (entries.length) print(reports, entries);
  else if (!receipt) reports.textContent = category === 'ALL' ? 'No reports on file.' : 'No matching transmissions.';
}

// The watch owns notes. Dismissed case files should not keep a prior
// subject's notes, receipts or event handlers in the live document.
function clearFile() {
  if (file.open) return;
  for (const id of ['identity', 'bio', 'last', 'file-sources', 'death-report', 'records', 'reports']) {
    byId(id).replaceChildren();
  }
  fileEntries = [];
  notes.value = '';
  flag.checked = false;
  notes.oninput = flag.onchange = pick.onclick = trace.onclick = null;
  pick.textContent = 'Select target';
  locate.onclick = null;
  locate.hidden = true;
  locate.textContent = 'Show on map';
}
file.onclose = () => {
  clearFile();
  if (!file.open && !timeline.panel.open) notebook.resume();
};
timeline.panel.addEventListener('close', () => {
  if (!timeline.panel.open && !file.open) notebook.resume();
});

function updateNote(id: CrewId, text: string, flagged: boolean) {
  if (text || flagged) watch.notes.set(id, { text, flagged });
  else watch.notes.delete(id);
  show('crew-' + id, crewLabel(dossier(id)));
}

function openFile(id: CrewId, category: Selection = 'ALL') {
  drawDeathReport(id);
  const member = dossier(id);
  portrait(byId('portrait'), id);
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
  const record = locationRecord(view, member);
  locate.hidden = member.isPlayer || !record;
  locate.onclick = null;
  if (record && !member.isPlayer) {
    locate.textContent = 'Map · ' + record.label;
    locate.onclick = () => {
      file.close();
      timeline.panel.close();
      locateRecord({ pos: record.pos, label: member.name + ' · ' + record.label });
    };
  }
  fileEntries = watch.lines.filter(e => concerns(e, member));
  fileChannels.select(category);
  records.replaceChildren();
  for (const evidence of buildEvidenceReceipt(member)) {
    const item = document.createElement('li');
    const stamp = document.createElement('b');
    item.dataset.kind = evidence.kind;
    item.dataset.source = sourceOf[evidence.kind];
    const weight = evidence.weight > 0 ? `+${evidence.weight}` : String(evidence.weight);
    stamp.textContent = `T${pad(evidence.turn)} · ${weight} · ${evidenceLabel(member, evidence)}`;
    const conflict = evidence.kind === 'CONTRADICTION' && member.contradictions.find(
      c => c.turn === evidence.turn && evidence.text === `${c.kind}: ${c.message}`,
    );
    const physical = conflict && conflict.kind === 'PHYSICAL';
    if (physical) stamp.textContent = `T${pad(evidence.turn)} · ${weight} · PHYSICAL CONTRADICTION`;
    item.dataset.channel = physical || evidence.kind === 'PHYSICAL' || evidence.kind === 'TRACKS'
      || evidence.kind === 'BLOOD_TEST_RESULT' ? 'PHYSICAL' : 'SOCIAL';
    item.append(stamp);
    if (conflict) {
      const badge = document.createElement('span');
      badge.dataset.conflict = conflict.kind;
      badge.textContent = conflict.kind + ' / T' + pad(conflict.aboutTurn);
      item.append(badge);
    }
    item.append(document.createElement('br'), conflict ? conflict.message : evidence.text);
    records.append(item);
  }
  sources.populate(member);
  byId('file-channels').hidden = !fileEntries.length && !records.childElementCount;
  notes.value = watch.notes.get(id)?.text ?? '';
  flag.checked = watch.notes.get(id)?.flagged ?? false;
  notes.oninput = flag.onchange = () => {
    updateNote(id, notes.value, flag.checked);
    notebook.noteChanged();
  };
  trace.hidden = timeline.panel.open;
  trace.onclick = () => {
    file.close();
    timeline.show(id, fileChannels.value);
    reviewed = true;
    coach();
  };
  pick.disabled = view.ended || ![...target.options].some(option => option.value === id);
  const distant = member.alive && !member.isPlayer && member.inSight && !member.inReach && !view.ended;
  pick.textContent = distant ? 'In sight · Out of reach' : pick.disabled ? 'Unavailable' : 'Select ' + member.name;
  pick.onclick = () => {
    target.value = id;
    guideAction();
    file.close();
    timeline.panel.close();
    notebook.close();
    if (document.body.dataset.view) views[0]!.click();
    target.focus();
  };
  file.showModal();
  file.scrollTop = file.querySelector('.paper')!.scrollTop = 0;
  drawFileLog();
}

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
  const data = watch.reconstruction;
  if (!data) return;
  const result = data.report;
  show('watch-course', course(data));
  const { endReason, endDetail, stats, crew } = result;
  const [title, message] = endings[endReason];
  show('verdict', title);
  show('rescue-verdict', endDetail ? ` · ${endDetail.replaceAll('_', ' ')}` : '');
  show('dispatch', endDetail ? result.headline : message);
  show('summary', `Incident ID ${watch.seed} / ${modeLabel[watch.mode]} / ${watch.preset.toUpperCase()} / ${result.turns} turns / ${view.stationTemp}°C / ${view.paranoia}% paranoia / Mood ${view.crewMood} / Mutiny ${view.mutiny}`);
  show('score', `${result.outcome} · Score ${result.score}`);
  show('results', [
    `Survivors · Humans ${stats.humansSurviving} / Things ${stats.thingsSurviving}`,
    `Tests ${stats.bloodTests} / Exposed ${stats.thingsExposed} / Cleared ${stats.humansCleared}`,
    `Accusations on Things ${stats.accusationsOnThings}/${stats.accusations} / Contradictions ${stats.contradictionsFound}`,
  ].join('\n'));
  const fates = byId('fates') as HTMLTableSectionElement;
  fates.replaceChildren();
  for (const member of crew) {
    const row = fates.insertRow();
    row.insertCell().textContent = member.name;
    row.insertCell().textContent = member.wasThing ? 'Thing' : 'Human';
    const at = member.infectedOnTurn;
    const cell = row.insertCell();
    if (at === null) cell.textContent = '—';
    else {
      const link = document.createElement('button');
      link.textContent = 'T' + pad(at);
      link.dataset.identity = member.id;
      link.setAttribute('aria-label', 'Review ' + member.name + ' at T' + pad(at));
      link.title = at ? 'Review identity change' : 'Review opening identity';
      link.onclick = () => reconstruct(at);
      cell.append(link);
    }
    row.insertCell().textContent = !member.alive ? 'Dead' : member.restrained ? 'Bound' : 'Alive';
  }
  byId('highlights').replaceChildren();
  byId('review').hidden = false;
  report.showModal();
  report.scrollTop = report.querySelector('.paper')!.scrollTop = 0;
  const highlights = byId('highlights');
  print(highlights, watch.lines.filter(e => e.category === 'Evidence' || e.category === 'Alerts'));
  if (!highlights.childElementCount) highlights.textContent = 'No transmissions recorded.';
}
byId('review').onclick = incident;
byId('replay').onclick = () => {
  if (!view.ended) return;
  report.close();
  initialize(start(watch.seed, watch.preset, watch.mode));
};
byId('new-watch').onclick = () => {
  if (!view.ended) return;
  report.close();
  seed.value = '';
  difficulty.value = watch.preset;
  adaptive.checked = watch.mode === 'adaptive';
  form.requestSubmit();
};
for (const button of document.querySelectorAll<HTMLButtonElement>('[data-close]')) {
  button.onclick = () => button.closest('dialog')!.close();
}

let audio: AudioContext | undefined;
let output: AudioNode;
let score: ReturnType<typeof createScore> | undefined;
let foley: ReturnType<typeof createFoley> | undefined;
const sound = input('sound');
const enabled = input('soundtrack');
const volume = input('volume');
sound.disabled = enabled.disabled = volume.disabled = !window.AudioContext;

function syncScore() {
  mixFoley();
  score?.setScene(view.ended ? 'closed' : !view.powerOn ? 'outage' :
    view.bloodTest.phase !== 'IDLE' ? 'test' : 'watch');
}
function mixMusic() {
  score?.update(enabled.checked && !document.hidden, volume.valueAsNumber / 100);
}
function mixFoley() {
  foley?.update(sound.checked && !document.hidden, volume.valueAsNumber / 100, view);
}
function mix() {
  mixFoley();
  mixMusic();
}
function enableAudio() {
  // Called only from a user gesture. A denied device must never block play.
  try {
    audio ??= new AudioContext();
    output ??= createOutput(audio);
    void audio.resume().catch(mute);
    return audio;
  } catch {
    mute();
  }
}
function mute() {
  enabled.checked = sound.checked = false;
  mix();
}
enabled.onchange = () => {
  if (enabled.checked) {
    const ctx = enableAudio();
    if (ctx) score ??= createScore(ctx, output);
    syncScore();
  }
  mixMusic();
};
sound.onchange = () => {
  if (sound.checked) {
    const ctx = enableAudio();
    if (ctx) foley ??= createFoley(ctx, output);
  }
  mixFoley();
  if (sound.checked) foley?.relay();
};
volume.oninput = () => {
  show('gain-readout', volume.value + '%');
  mix();
};
document.addEventListener('visibilitychange', mix);
byId('display').addEventListener('click', () => foley?.relay());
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
    show('slot', `Incident ID ${saved.seed} / Turn ${saved.view.turn} / ${getRoomNameAt(saved.view.player.pos)} / ${saved.preset} / ${modeLabel[saved.mode]}`);
    load.disabled = false;
  } catch {
    show('slot', 'Tape unavailable or incompatible with this build.');
  }
}
byId('menu').onclick = () => {
  checkTape();
  show('watch-reading', 'ID ' + watch.seed + ' · T' + pad(view.turn) + ' · ' + getRoomNameAt(view.player.pos));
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
    // A watch can start from the footer, a file tab or the tape menu.
    // Bring the new incident back into view, even on a short phone.
    if (document.body.dataset.view) views[0]!.click();
    window.scrollTo(0, 0);
    rememberSelection();
    if (view.turn || watch.notes.size) previous = watch;
    else if (nextWatch === previous) previous = undefined;
    byId('undo').hidden = !previous;
  }
  watch = nextWatch;
  clearFile();
  notebook.clear();
  replay.clear();
  foley?.clear();
  deck.reset();
  view = watch.view;
  seed.value = '';
  advanced.open = false;
  expanded = false;
  recent = [];
  turnLog.hidden = ack.hidden = true;
  turnLog.title = turnLog.textContent = '';
  turnLog.removeAttribute('aria-label');
  for (const id of ['last-action', 'lesson', 'advice', 'try-action']) show(id, '');
  tryAction.onclick = null;
  observed = view.turn > 0;
  questioned = view.log.some(line => line.type === 'INTERROGATE');
  reviewed = false;
  difficulty.value = watch.preset;
  show('preset', watch.preset);
  for (const id of ['verdict', 'rescue-verdict', 'dispatch', 'summary', 'score', 'results', 'watch-course', 'fates', 'highlights']) {
    byId(id).replaceChildren();
  }
  adaptive.checked = watch.mode === 'adaptive';
  show('mode', modeLabel[watch.mode]);
  reference = undefined;
  sector.value = '';
  filter.selectedIndex = 0;
  logChannels.select('ALL');
  target.replaceChildren();
  destination.replaceChildren();
  byId('review').hidden = true;
  show('session', `Incident ID ${watch.seed}`);
  show('receipt', view.turn ? 'Watch restored. Review the log for recent events.' : 'Link established / [M] Mission briefing & local tape · [?] Field manual');
  drawLog();
  render();
  for (const [select, value] of [[target, watch.selection.target], [destination, watch.selection.exit]] as const) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  guideAction();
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
if (!tutorial.panel.open && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const boot = byId('boot');
  const events = new AbortController();
  const frames = ['USAP / 31   ·   Tuning receiver…', 'Carrier locked   ·   Winter 1982', 'Night watch   /   MacReady'];
  let frame = 0;
  const stop = () => {
    clearInterval(timer);
    events.abort();
    boot.hidden = true;
    if (frame < frames.length) foley?.relay();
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
