import type { CrewDossier, Reading } from '../sim/perception';
import { DIFFICULTY_PRESETS, getAvailableActions, type DifficultyName } from '../sim/gameloop';
import {
  tileIndex, VENT_BY_ID,
  getRoomIdAt, getRoomNameAt, getVentAt,
} from '../sim/map';
import type { Action, Coord, CrewId, EndReason, RoomId } from '../sim/types';

import type { PlayerAction } from '../sim/environment';
import { createSources, locationRecord } from './dossier';
import { showReceipts } from './receipt';
import { createManifest, status } from './manifest';
import { action as paperButton } from './paper';
import { bindTapes } from './library';
import { createManual } from './manual';
import { createNotebook } from './notebook';
import { createNotes } from './notes';
import { createExchange } from './exchange';
import { createPlan } from './plan';
import { chart, createNavigator, type Walk, type Goal } from './navigation';
import { createStride } from './stride';
import { createFieldWatch } from './field-watch';
import { stations } from './field-data';
import { reviewHunches } from './hunches';
import { createDeck } from './deck';
import { createDisplay } from './display';
import { bindGameKeys, gameKeys, guardCommandPress, keyHints } from './keys';
import { createSurvey } from './survey';
import { portrait } from './cast';
import { station } from './station';
import { projectField } from './traces';
import { arrows as trackArrows, createFieldControls, createSchematic, routeTo, type MapReference } from './field';
import { createMixer } from './mixer';
import { sampleChange, type SampleChange } from './sample';
import { createInstrument } from './instrument';
import { stillFrames, onMotionChange } from './motion';
import { createPersonnel } from './personnel';
import { showCrewOrders } from './orderfile';
import { createReplay } from './replay';
import { playback } from './playback';
import { course, saveTranscript, showFlight } from './archive';
import { createTimeline, labels } from './timeline';
import { createChannels, type Selection } from './channels';
import { createTutorial } from './tutorial';
import { bulletin, lesson } from './orders';
import { start, modeLabel, pad, position, sectorName, deathDetails, type Entry } from './watch';

const byId = (id: string) => document.getElementById(id)!;
function show(id: string, value: string) {
  const node = byId(id);
  // A repeated response still acknowledges an input. Persistent readings
  // should only trigger live-region announcements when their text changes.
  if (id === 'receipt' || node.textContent !== value) {
    node.textContent = value;
    if ((id === 'receipt' || id === 'orders') && !document.body.classList.contains('in-field')) node.scrollTop = 0;
  }
}
const seed = byId('seed') as HTMLInputElement;
const adaptive = byId('adaptive') as HTMLInputElement;
const difficulty = byId('difficulty') as HTMLSelectElement;
for (const name of Object.keys(DIFFICULTY_PRESETS)) difficulty.add(new Option(name, name));
const chosenPreset = () => difficulty.value as DifficultyName;
difficulty.onchange = () => {
  adaptive.checked = DIFFICULTY_PRESETS[chosenPreset()].adversary === 'adaptive';
};
const target = byId('target') as HTMLSelectElement;
const destination = byId('destination') as HTMLSelectElement;
const controls = byId('controls') as HTMLFieldSetElement;
const log = byId('log');
const form = document.querySelector('form')!;
const buttons = new Map<string, HTMLButtonElement>();
const grid = byId('grid');
const fieldStart = location.hash === '#field' ||
  (location.hash !== '#terminal' && document.documentElement.dataset.start === 'field');
const first = stations[0];
let watch = fieldStart ? start(first.id, first.preset, first.mode) : start(1982);
let { view } = watch;
const sector = byId('sector') as HTMLSelectElement;
const filter = byId('filter') as HTMLSelectElement;
const logChannels = createChannels(byId('log-channels'), log, () => drawLog());
const records = byId('records');
const reports = byId('reports');
const receiptOrder = byId('receipt-order') as HTMLSelectElement;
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
    const start = paper.clientHeight < 270 ? byId('forensics') : byId('history');
    start.scrollIntoView({ block: 'start' });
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
const memo = createNotes(notes);
const flag = input('flag');
const pick = byId('pick') as HTMLButtonElement;
const display = createDisplay(() => deck.select(target.value, true));
const deck = createDeck(byId('deck') as HTMLCanvasElement, byId('display'), {
  display, open: id => fieldWatch.active ? fieldWatch.pick(id) : openFile(id),
  direct: () => fieldWatch.direct, go: pos => setRoute({ pos, label: 'Floor' }, true),
  move: key => buttons.get(key)?.click(), bump: blocked, inspect: pos => survey.show(pos),
});
const trace = byId('trace');
const locate = byId('locate') as HTMLButtonElement;
const follow = byId('return-player');
let reference: MapReference | undefined;
const replay = createReplay();
const personnel = createPersonnel();
function reconstruct(turn = 0) {
  const data = watch.reconstruction;
  if (data) replay.show(data, turn);
}
byId('reconstruct').onclick = () => reconstruct();
const lastOrder = byId('last-order');
lastOrder.onclick = () => {
  const data = watch.reconstruction;
  if (data) replay.show(data, data.report.turns, 'last');
};
byId('export-watch').onclick = () => {
  const data = watch.reconstruction;
  if (data) saveTranscript(data);
};
const timeline = createTimeline(() => watch, openFile);
const notebook = createNotebook(
  () => ({ view, seed: watch.seed, lines: watch.lines, notes: watch.notes, target: target.value, sightings: watch.sightings }),
  {
    file(id, edit) {
      openFile(id);
      if (edit) memo.focus();
    },
    map: locateRecord,
    // Leave Question and the other shortcuts available after a named
    // lead. A focused native select would absorb the next letter.
    choose: id => targetChoice(id, controls),
    turn: turn => reviewTimeline({ turn }),
    flag: (id, value) => updateNote(id, watch.notes.get(id)?.text ?? '', value),
  },
);
byId('journal').onclick = () => notebook.show();
const guidance = byId('guidance');
const mode = byId('guidance-mode') as HTMLSelectElement;
const tryAction = byId('try-action');
guardCommandPress(tryAction, () => tryAction.onclick);
const expandReadings = byId('expand-readings');
let expanded = false;
expandReadings.onclick = () => {
  expanded = true;
  coach();
};
const guidanceKey = 'rose.guidance.v1';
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
  watch.progress.reviewed = true;
  coach();
}
byId('ledger').onclick = () => reviewTimeline();
const exchange = createExchange(notebook.review, turn => reviewTimeline({ turn }));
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
  guidance.hidden = tryAction.hidden = true;
  tryAction.onclick = null;
  if (mode.value === 'off' || view.ended) return;
  const tested = view.log.some(line => line.type === 'BLOOD_TEST_RESULT');
  show('end-guidance', guided && tested ? 'Hints only' : 'Hide hints');
  const next = lesson(desk(), { guided, tested, recent, ...watch.progress });
  if (!next) return;
  const { title, detail, key, label } = next;
  guidance.hidden = false;
  show('lesson', title);
  show('advice', detail);
  const reference = key === 't' || key === 'j' || key === 'z';
  tryAction.hidden = !guided || !key || (!reference && !commands.has(key));
  tryAction.textContent = keyHints(label ?? '');
  show('lesson-cost', tryAction.hidden ? '' : reference ? 'No turn' : '1 turn');
  tryAction.onclick = () => {
    if (tryAction.hidden) return;
    if (key === 't') reviewTimeline('latest');
    else if (key === 'j') {
      const conflict = recent.find(e => e.type === 'CONTRADICTION');
      notebook.show(conflict && { turn: conflict.turn, source: 'conflict' });
    }
    else if (key === 'z') plan.show();
    else if (key && commands.has(key)) buttons.get(key)?.click();
  };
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
  const vent = getVentAt(pos);
  const address = position(pos) + ' / ' + getRoomNameAt(pos) + (vent ? ' / Vent' : '');
  return { cell, pos, index: i, address, vent, furniture, doors };
});
for (const room of ROOMS) {
  const outline = document.createElement('div');
  outline.style.gridArea = `${room.y1 + 1} / ${room.x1 + 1} / ${room.y2 + 2} / ${room.x2 + 2}`;
  outline.dataset.label = room.name.split(' ')[0]!;
  outline.dataset.room = room.id;
  grid.append(outline);
  sector.add(new Option(room.name, room.id));
}

function focusMap(control = follow) {
  if (fieldWatch.active) return byId(follow.hidden ? 'field-act' : 'field-return').focus({ preventScroll: true });
  control.focus({ preventScroll: true });
  // In the short CRT layout the map section uses display:contents and
  // has no scroll box. Follow the visible title and chart in either mode.
  const header = follow.closest('h2')!;
  const canvas = byId('deck');
  const chart = canvas.hidden ? grid : canvas;
  if (header.getBoundingClientRect().top < 0 || chart.getBoundingClientRect().bottom > innerHeight) {
    header.scrollIntoView({ block: 'start' });
  }
}

let walk: Walk | undefined;
let powerGoal: RoomId | undefined;
let stayedAtGrate = false;
const navigation = createNavigator(setRoute, selectExit);
guardCommandPress(byId('vent-pick'), () => walk);
function setRoute(goal?: Goal, depart = false) {
  fieldWatch.reset();
  stride.reset();
  exchange.clear();
  if (document.body.dataset.view) views[0]!.click();
  walk = goal && chart(view, available, goal);
  sector.value = '';
  reference = undefined;
  guideAction();
  inspect();
  plan.update();
  focusMap(byId('overview'));
  if (depart) stride.follow();
}
const plan = createPlan(() => ({
  view, available, walk, walking: stride.enabled, traceSightings: watch.traceSightings,
  visible: watch.environment.visibleTiles, selectedExit: destination.value,
  exits: available.flatMap(({ action }) => action.type === 'VENT_MOVE' ? [VENT_BY_ID[action.destVentId]!] : []),
}), {
  locate: locateRecord, setRoute,
  setWalking(on) { stride.enabled = on; },
  inspectRoom(room) {
    if (document.body.dataset.view) views[0]!.click();
    reference = undefined;
    sector.value = room;
    inspect();
    focusMap();
  },
  selectExit,
});
function selectExit(id: string) {
  if (![...destination.options].some(option => option.value === id)) return;
  if (document.body.dataset.view) views[0]!.click();
  reference = undefined;
  sector.value = '';
  destination.value = id;
  guideAction();
  inspect();
  focusMap(byId('overview'));
  destination.scrollIntoView({ block: 'nearest' });
}

let directions = '';
const survey = createSurvey(
  () => ({ view, lines: watch.lines, visible: watch.environment.visibleTiles, directions, walking: stride.enabled }),
  {
    file: openFile, discover: reviewTimeline, locate: locateRecord, symbol,
    walk(mark) {
      survey.leave();
      setRoute(mark, true);
    },
  },
);
const drawSills = createSchematic(grid);
const drawFieldControls = createFieldControls(controls, dispatch, reviewTimeline, locateRecord);

function locateRecord(record: MapReference) {
  notebook.close();
  survey.leave();
  if (document.body.dataset.view) views[0]!.click();
  sector.value = '';
  reference = record;
  inspect();
  focusMap();
}
follow.onclick = () => {
  reference = undefined;
  sector.value = '';
  inspect();
  (byId('display').hidden ? sector : byId('display')).focus({ preventScroll: true });
};
sector.add(new Option('Follow @', ''), 0);
sector.selectedIndex = 0;
sector.onchange = inspect;
let gridPress: typeof view | undefined;
grid.onpointerdown = event => { gridPress = event.isPrimary && event.button === 0 ? view : undefined; };
grid.onpointercancel = () => { gridPress = undefined; };
grid.onclick = event => {
  const item = cells.find(({ cell }) => cell === event.target);
  if (!item) return;
  if (event.shiftKey) return survey.show(item.pos);
  if (fieldWatch.active) {
    if (gridPress !== view) return;
    gridPress = undefined;
    const pos = item.pos;
    const actor = view.crew.find(m => m.inSight && m.pos && tileIndex(m.pos) === tileIndex(pos));
    if (actor) return fieldWatch.pick(actor.id);
    if (!fieldWatch.direct) return survey.show(pos);
    const route = routeTo(projectField(watch.environment, view), view.player.pos, pos);
    if (route?.dir) return setRoute({ pos, label: 'Floor' }, true);
    if (route?.reason) blocked(route.reason);
    return;
  }
  reference = undefined;
  sector.value = getRoomIdAt(item.pos) ?? '';
  inspect();
};
function inspect() {
  const inspecting = !!reference || !!sector.value;
  deck.focus(sector.value, reference?.pos, inspecting ? undefined : walk?.next);
  const pos = view.player.pos;
  const selected = reference ? getRoomIdAt(reference.pos) : sector.value || view.player.room;
  const room = ROOMS.find(r => r.id === selected);
  follow.hidden = !inspecting;
  const goal = reference ?? (sector.value && room ? { room: room.id } : undefined);
  navigation.display(walk, goal && chart(view, available, goal), inspecting);
  stride.display();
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
  // A corridor has no room ID. Follow the lit passage instead of
  // describing only the tile underfoot. A record still marks one fix.
  const passage = !room && !reference && new Set(watch.environment.visibleTiles.map(tileIndex));
  const inside = (p: Coord) => room ? getRoomIdAt(p) === room.id
    : passage ? !getRoomIdAt(p) && passage.has(tileIndex(p)) : tileIndex(p) === tileIndex(reference!.pos);
  const visible = view.crew.filter(m => m.alive && m.inSight && m.pos);
  const sighted = visible.filter(m => inside(m.pos!));
  const names = sighted.map(m => m.name);
  const vents = VENTS.filter(v => inside(v.coord)).map(v => position(v.coord));
  for (const outline of grid.querySelectorAll<HTMLElement>('[data-room]')) {
    outline.classList.toggle('scanned', outline.dataset.room === room?.id);
  }
  const reading = local ? `${view.localTemp}°C` : visit === undefined ? 'Unvisited' : `Last visit T${pad(visit)}`;
  // Both map modes describe the same scan. A reference or a remembered
  // sighting never becomes a contact in the live description.
  const contacts = (inspecting ? sighted : visible).filter(m => !m.isPlayer).map(m =>
    m.name + ' at ' + position(m.pos!) + (m.exposed ? ', exposed' : '') +
    (m.restrained ? ', restrained' : '') + (m.inReach ? ', in reach' : ', out of reach'));
  show('map-reading', [
    'MacReady at ' + position(pos) + ' in ' + sectorName(pos) + ', ' + view.player.hp + ' HP.',
    reference ? 'Recorded tile ' + position(reference.pos) + '.'
      : sector.value ? 'Inspecting ' + room?.name + '. ' + reading + '.' : '',
    contacts.length ? 'In sight here. ' + contacts.join('. ') + '.' : 'No other crew in sight here.',
    vents.length ? 'Vents at ' + vents.join(' and ') + '.' : 'No vent here.',
    !inspecting && walk ? 'Walking route. ' + walk.text + '.' : '',
  ].filter(Boolean).join(' '));
  const occupants = names.length ? names.join(', ') : 'No visual';
  const stamp = document.createElement('span');
  if (local) stamp.className = 'local-reading';
  stamp.textContent = reading + ' / ';
  byId('scan').replaceChildren(stamp, occupants + ' / ' + (vents.length ? 'Vent ' + vents.join(' · ') : 'No vent'));
}

function nameMap() {
  const help = view.ended ? 'Watch closed' : gameKeys() ? 'Arrow keys to move' : 'Use the direction buttons';
  const name = 'Orange parka / ' + getRoomNameAt(view.player.pos) + ' / ' + help;
  const canvas = byId('deck');
  if (canvas.getAttribute('aria-label') !== name) canvas.setAttribute('aria-label', name);
}

function drawMap() {
  const visible = view.crew.filter(m => m.alive && m.inSight);
  const field = projectField(watch.environment, view);
  deck.update(visible, view.player.pos, field, recent, watch.injuries);
  drawSills(field);
  directions = drawFieldControls(view, watch.lines, available, watch.traceSightings);
  show('step-reading', directions);
  nameMap();
  // Keep the CRT current even behind the overhead view. Compose a whole
  // tile before writing so a quiet turn doesn't replace 400 text nodes.
  const occupants = new Map<number, CrewDossier[]>();
  for (const m of visible) {
    if (!m.pos) continue;
    const index = tileIndex(m.pos);
    const group = occupants.get(index);
    if (group) group.push(m);
    else occupants.set(index, [m]);
  }
  for (const { cell, index, address, vent, furniture, doors } of cells) {
    const clues = field.clues.get(index);
    const track = field.tracks.get(index);
    const here = occupants.get(index);
    const names = here?.map(m => m.name) ?? [];
    if (furniture) names.push(furniture.label);
    for (const door of doors) names.push(door.name + ' ' + view.doors[door.id]);
    if (track) names.push((track.mine ? 'Yours · ' : 'Unknown · ') + track.tread + ' ' + track.dir);
    for (const clue of clues ?? []) names.push((clue.visibleNow ? '' : 'Remembered · ') + clue.detail);
    const title = names.length ? address + ' / ' + names.join(' / ') : address;
    const classes = vent ? ['vent'] : [];
    if (!field.lit.has(index) && !here) classes.push('fog');
    if (clues) classes.push('clue');
    let opacity = '';
    if (track && !clues && !here && !vent) {
      classes.push('track');
      if (track.mine) classes.push('mine');
      opacity = String(track.freshness);
    }
    if (here) classes.push('occupied');
    if (here?.some(m => m.isPlayer)) classes.push('player');
    const markers = here?.map(symbol).join('');
    if (markers && markers.length > 1) classes.push('compact');
    if (markers && markers.length > 2) classes.push('stack');
    const evidence = clues?.[0];
    const icon = markers || (evidence ? (evidence.visibleNow ? '◆' : '◇')
      : vent ? '+' : furniture ? '#' : track ? trackArrows[track.dir] : '.');
    const style = classes.join(' ');
    if (cell.title !== title) cell.title = title;
    if (cell.className !== style) cell.className = style;
    if (cell.style.opacity !== opacity) cell.style.opacity = opacity;
    if (cell.textContent !== icon) cell.textContent = icon;
  }
}

function whereabouts(m: CrewDossier) {
  if (m.pos) return getRoomNameAt(m.pos);
  if (!m.lastSeen) return 'Unseen';
  return `Last T${pad(m.lastSeen.turn)} · ${getRoomNameAt(m.lastSeen.pos)}`;
}

function crewLabel(member: CrewDossier) {
  return member.name + (watch.notes.get(member.id)?.flagged ? '*' : '');
}

const manifest = createManifest(openFile);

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
  const update = watch.revisedEta;
  byId('rescue').title = update ?? '';
  byId('rescue').toggleAttribute('data-revised', !!update);
  byId('bulletin').toggleAttribute('data-revised', !!update);
}

const shortcuts: Record<Exclude<Action['type'], 'MOVE'>, string> = {
  VENT_MOVE: 'v', INTERROGATE: 'i', ACCUSE: 'c', RELEASE: 'l', OBSERVE: 'o', ATTACK: 'x',
  BLOOD_TEST_START: 'b', BLOOD_TEST_HEAT: 'h', BLOOD_TEST_APPLY: 'a', WAIT: '.',
  FETCH_FUEL: 'f', REFUEL: 'u', REPAIR_GENERATOR: 'r', REPAIR_RADIO: 'p', CALL_RESCUE: 'k',
};

let available: ReturnType<typeof getAvailableActions> = [];
const commands = new Map<string, Action>();
const stride = createStride(() => ({
  view, field: watch.environment, available, route: walk, following: !sector.value && !reference,
}), ({ action, label }) => {
  dispatch(action, label, true);
  return recent;
}, turn => reviewTimeline({ turn }), deck.grip);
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
let previousTarget = '';
function render(change?: SampleChange) {
  drawHypothermia();
  const pos = view.player.pos;
  drawStation();
  document.body.classList.toggle('blizzard', view.station.stormActive);
  available = getAvailableActions(view);
  if (walk) walk = walk.arrived ? undefined : chart(view, available, walk.goal);
  drawMap();
  manifest.draw(view, crewLabel);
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
  // Only warn about a forced switch between two actual contacts. The
  // first target on a new or restored watch has no previous selection.
  const prior = view.crew.find(m => m.id === target.value);
  options(target, [...nearby].map(id => {
    const member = dossier(id);
    const alert = nearby.size > 1 && member.inSight && member.exposed;
    return new Option((alert ? '! ' : '') + member.name, id);
  }), 'No target');
  previousTarget = prior && target.value && prior.id !== target.value ? prior.name : '';
  options(destination, exits, 'Off vent');
  if (controls.disabled !== view.ended) {
    controls.disabled = view.ended;
    if (!fieldWatch.active) {
      show('jump-controls', view.ended ? 'Skip to incident report' : 'Skip to turn controls');
      byId('jump-controls').setAttribute('href', view.ended ? '#review' : '#controls');
    }
  }
  guideAction();
  inspect();
}

function dossier(id: CrewId) {
  return view.crew.find(m => m.id === id)!;
}

const contactFile = byId('contact-file');
contactFile.onclick = () => {
  const selected = view.crew.find(m => m.id === target.value);
  if (selected) openFile(selected.id);
};

// Keep the existing selection, including the subject of a command the
// player may be planning. Only a visible, selectable contact gets a switch.
function desk() {
  const selected = view.crew.find(m => m.id === target.value);
  const other = selected && !selected.exposed && !view.ended
    ? view.crew.find(m => m.inSight && m.inReach && m.exposed && [...target.options].some(o => o.value === m.id))
    : undefined;
  return { view, selected, other, commands };
}
const selectExposed = byId('select-exposed');
selectExposed.onclick = () => {
  const { other } = desk();
  if (!other) return;
  if (document.body.dataset.view) views[0]!.click();
  target.value = other.id;
  chooseTarget();
  contactFile.focus({ preventScroll: true });
  target.scrollIntoView({ block: 'nearest' });
};

function routeAdvice() {
  if (view.ended || !walk || walk.arrived || !('room' in walk.goal)) return;
  const exit = walk.duct?.exit;
  if (exit) {
    if (exit.id !== destination.value) {
      const current = VENT_BY_ID[destination.value];
      return 'Set ' + position(exit.coord) + ' for ' + walk.name +
        (current ? '. Selected ' + position(current.coord) + '.' : '.');
    }
    const foot = stayedAtGrate && chart(view, available, { room: walk.goal.room });
    if (foot) return 'Still at grate. [Z] On foot · ' + foot.distance + '.';
    return '[V] ' + walk.name + ' via ' + position(exit.coord) + '. Snags cost a turn.';
  }
  if (walk.next?.unlock) return 'Unlock the marked door to continue to ' + walk.name + '.';
  if (!walk.next) return;
  const next = walk.duct ? 'grate ' + position(walk.duct.entrance.coord) : walk.name;
  return 'Route to ' + next + ' · ' + walk.distance + '. [Z] Review route.';
}

// Open the suggested sector for inspection only. An outage can persist
// on arrival even after the suggestion changes to a repair command.
function drawSignal(signal: string, room?: RoomId) {
  const box = byId('signal');
  const current = box.querySelector<HTMLButtonElement>('#power-plan');
  if (!room || room === view.player.room) {
    if (current || box.textContent !== signal) box.textContent = signal;
    return;
  }
  if (current?.dataset.room === room) return;
  const place = ROOMS.find(r => r.id === room)!;
  const link = paperButton(signal, () => plan.show(room), 'station-plan');
  link.id = 'power-plan';
  link.dataset.room = room;
  link.title = signal + ' · Plan to ' + place.name + ' · no turn';
  link.setAttribute('aria-label', link.title);
  box.replaceChildren(link);
}

function guideAction() {
  const { selected, other } = desk();
  deck.select(target.value);
  bindActions();
  coach();
  const person = selected?.name;
  contactFile.hidden = !selected;
  contactFile.title = selected ? 'Open ' + selected.name + ' file · no turn' : '';
  contactFile.setAttribute('aria-label', contactFile.title || 'Selected file');
  contactFile.style.backgroundPosition = '';
  if (selected) portrait(contactFile, selected.id);
  const restraint = selected?.restrained ? ' / Restrained' : '';
  const switched = !!(previousTarget && selected);
  target.toggleAttribute('data-switched', switched);
  target.title = switched ? 'Target changed from ' + previousTarget + ' to ' + person : '';
  const prefix = switched ? previousTarget + ' → ' : 'In range / ';
  show('prompt', view.endReason?.replaceAll('_', ' ') ?? (selected ? prefix + person + restraint : 'No crew in range'));
  selectExposed.hidden = !other;
  show('select-exposed', other ? 'Select ' + other.name : '');
  selectExposed.title = other ? 'Select exposed ' + other.name + ' · no turn' : '';
  grid.querySelector('.current-target')?.classList.remove('current-target');
  if (target.options.length > 1 && selected?.inSight && selected.pos) {
    cells[tileIndex(selected.pos)]?.cell.classList.add('current-target');
  }
  const ventTo = walk?.duct?.exit && 'room' in walk.goal ? walk.goal.room : undefined;
  const { signal, orders, room } = bulletin({ view, selected, other, commands, ventTo }, watch.revisedEta, routeAdvice());
  powerGoal = room === view.player.room ? undefined : room;
  drawSignal(signal, room);
  show('orders', keyHints(orders));
  byId('bulletin').classList.toggle('exposure', !!selected?.exposed && !view.ended);
  document.body.classList.toggle('emergency', !view.powerOn);
}
function chooseTarget() {
  previousTarget = '';
  guideAction();
}
target.onchange = chooseTarget;
destination.onchange = () => {
  guideAction();
  if (walk?.duct) inspect();
};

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
  // A hidden receiver has no scroll extent. Reading its geometry here
  // would also force the visible map to lay out in the middle of a step.
  if (container !== log || !document.body.classList.contains('in-field')) container.scrollTop = container.scrollHeight;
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
  if (document.activeElement === ack) byId('receipt').focus({ preventScroll: true });
  ack.textContent = 'Filed';
  ack.disabled = true;
  mixer.relay();
};

const recall = byId('recall');
let latestReply: string | undefined;
function transmission(message?: string) {
  latestReply = message;
  recall.hidden = true;
  recall.textContent = '';
  recall.onclick = null;
  show('receipt', message ?? (gameKeys()
    ? 'Link established / [M] Mission briefing & local tape · [?] Field manual'
    : 'Link established / Station · Mission briefing & local tape / Field manual'));
}

function blocked(reason: string) {
  stride.reset();
  mixer.bump();
  fieldWatch.blocked(reason);
  // A bump is not a new transmission. Hold the first receipt through
  // repeated blocked steps, including its acknowledgement state.
  if (recall.hidden) {
    const more = !turnLog.hidden, acknowledge = !ack.hidden;
    recall.hidden = false;
    recall.textContent = '↩ T' + pad(view.turn);
    recall.onclick = () => {
      transmission(latestReply);
      turnLog.hidden = !more;
      ack.hidden = !acknowledge;
      byId('receipt').focus({ preventScroll: true });
    };
  }
  turnLog.hidden = ack.hidden = true;
  show('receipt', 'Blocked / ' + reason);
}

// Disabled controls cannot dispatch a click. A direct press can still
// explain the public step blocker on devices without hover or a keyboard.
controls.querySelector('.directions')!.addEventListener('pointerdown', event => {
  const button = event.target;
  if (!view.ended && button instanceof HTMLButtonElement && button.disabled && button.title
      && button.closest('.directions')) blocked(button.title);
}, true);

function dispatch(action: PlayerAction, label?: string, walking = false) {
  if (view.ended) return;
  if (!walking) stride.reset();
  const focused = document.activeElement;
  const keyboard = focused instanceof HTMLButtonElement && focused.matches(':focus-visible');
  const before = view;
  const offset = watch.lines.length;
  const command = action.type === 'VENT_MOVE'
    ? 'Vent to ' + getRoomNameAt(VENT_BY_ID[action.destVentId]!.coord) : label;
  view = watch.advance(action, command);
  stayedAtGrate = action.type === 'VENT_MOVE' && tileIndex(before.player.pos) === tileIndex(view.player.pos);
  reference = undefined;
  if (action.type === 'MOVE' || action.type === 'VENT_MOVE' || action.type === 'DOOR') sector.value = '';
  recent = watch.lines.slice(offset);
  drawLog(offset);
  const sample = sampleChange(before, view, recent);
  render(sample);
  const priority = recent.find(e => e.type === 'CONTRADICTION')
    ?? recent.find(e => e.type === 'TELL')
    ?? recent.find(e => e.type === 'BLOOD_TEST_RESULT')
    ?? recent.find(e => e.category === 'Alerts')
    ?? recent.find(e => action.type === 'DOOR' && e.type === 'DOOR')
    ?? recent.find(e => e.category === 'Evidence');
  const primary = priority ?? recent[0];
  const fallback = watch.revisedEta ? 'Rescue ' + watch.revisedEta : 'No new transmissions.';
  const result = primary?.message ?? ((command ?? 'Turn complete') + ' / ' + fallback);
  transmission(result);
  exchange.show(view, recent, watch.injuries, primary);
  show('last-action', result);
  // A single long transmission still needs a full-size reading on a phone.
  const fullCopy = recent.length === 1 && !!priority && result.length > 48;
  turnLog.hidden = view.ended || (recent.length < 2 && !fullCopy);
  delete turnLog.dataset.extra;
  if (fullCopy && !view.ended) {
    turnLog.textContent = 'T' + pad(view.turn) + ' ↗';
    turnLog.title = 'Full transmission · T' + pad(view.turn) + ' in Timeline';
    turnLog.setAttribute('aria-label', turnLog.title);
  } else if (!turnLog.hidden) {
    const others = recent.filter(e => e !== primary);
    const alert = others.find(e => e.category === 'Alerts');
    const reply = others.find(e => e.type === 'INTERROGATE');
    if (alert) turnLog.dataset.extra = 'alert';
    else if (reply) turnLog.dataset.extra = 'reply';
    const extra = alert ? 'alert' : reply ? 'reply' : 'more';
    const health = alert && before.player.hp !== view.player.hp
      ? 'HP ' + before.player.hp + '→' + view.player.hp : undefined;
    turnLog.textContent = '+' + others.length + (health ? '\n' + health : ' ' + (others.length === 1 ? extra : 'more'));
    const types = new Set(others.map(e => e.type ? labels[e.type] : e.category));
    turnLog.title = 'Review all ' + recent.length + ' transmissions from T' + pad(view.turn)
      + ' · Also received / ' + [...types].join(', ');
    turnLog.setAttribute('aria-label', turnLog.textContent + ' · ' + turnLog.title);
  }
  ack.hidden = view.ended || !priority || priority.category === 'Station';
  ack.disabled = false;
  ack.textContent = 'Ack';
  const cue = mixer.turn(before, recent, action.type, view, sample, walk?.arrived);
  if (view.ended) incident();
  if (fieldWatch.active) return fieldWatch.after(before, action, sample, cue);
  if (!view.ended && keyboard && (document.activeElement === document.body ||
    (document.activeElement === focused && (focused.disabled || !focused.getClientRects().length)))) {
    // The command was spent or replaced. Leave the reader at its reply,
    // never on a different turn command that Enter might then dispatch.
    byId('receipt').focus({ preventScroll: true });
    byId('receipt').scrollIntoView({ block: 'nearest' });
  }
}

const arrows: Record<string, string> = { ArrowUp: 'n', ArrowDown: 's', ArrowRight: 'e', ArrowLeft: 'w' };
for (const button of controls.querySelectorAll<HTMLButtonElement>('button[data-key]')) {
  const key = button.dataset.key!;
  buttons.set(key, button);
  guardCommandPress(button, () => commands.get(key));
  const arrow = Object.keys(arrows).find(a => arrows[a] === key);
  button.setAttribute('aria-keyshortcuts', (arrow ? arrow + ' ' : '') + key.toUpperCase());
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

bindGameKeys(() => {
  nameMap();
  guideAction();
  if (latestReply === undefined && recall.hidden) transmission();
});
const manualKey = createManual(desk, plan.drawInset);

document.addEventListener('keydown', event => {
  if (event.altKey || event.ctrlKey || event.metaKey || event.isComposing) return;
  // A native button repeats Enter even when command shortcuts ignore it.
  // One physical keypress can submit at most one action or new incident.
  if (event.repeat && event.key === 'Enter' && (event.target instanceof HTMLButtonElement || event.target === seed)) {
    event.preventDefault();
    return;
  }
  if (event.target === log) {
    if (event.key === 'Escape') log.blur();
    if (Object.hasOwn(arrows, event.key)) return;
  }
  if (event.repeat) {
    if (gameKeys() && Object.hasOwn(arrows, event.key) && !document.querySelector('dialog[open]') &&
        !(event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ||
          event.target instanceof HTMLTextAreaElement)) event.preventDefault();
    return;
  }
  // Modal keyboard input must never reach a turn command or restart the game.
  if (manualKey(event) || !gameKeys()) return;
  if (!setup.open && event.target === adaptive && event.key.toLowerCase() === 'g') {
    form.requestSubmit();
    return;
  }
  if (document.querySelector('dialog[open]') || event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement) return;
  if (event.target instanceof HTMLSelectElement) {
    if (event.key === 'Escape') event.target.blur();
    return;
  }
  if (fieldWatch.active && ['m', 'escape'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    byId('field-menu').click();
    return;
  }
  if (event.key.toLowerCase() === 'm') {
    byId('menu').click();
    return;
  }
  if (event.key.toLowerCase() === 'd') {
    survey.show();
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
  if (key === 'y' && !byId('walk').hidden) {
    event.preventDefault();
    byId('walk').click();
  }
  else if (key === 'g') {
    if (fieldWatch.active) byId('field-zone').click();
    else form.requestSubmit();
  }
  else if (buttons.has(key)) {
    event.preventDefault();
    const button = buttons.get(key)!;
    if (!view.ended && button.disabled && button.title) blocked(button.title);
    else {
      const action = commands.get(key);
      if (action?.type === 'MOVE' && stride.hold(event, action.dir)) return;
      button.click();
    }
  }
});

const views = document.querySelectorAll<HTMLButtonElement>('[data-view]');
byId('jump-controls').onclick = event => {
  event.preventDefault();
  if (fieldWatch.active) return byId('field-act').focus();
  if (view.ended) return byId('review').focus();
  if (document.body.dataset.view) views[0]!.click();
  // Focus the group so pressing Enter again cannot spend a turn.
  controls.focus({ preventScroll: true });
  // Keep the map in view if the first row is already visible. The
  // fieldset can also contain several rows of inactive station controls.
  controls.querySelector('.directions')!.scrollIntoView({ block: 'nearest' });
};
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
  receiptOrder.onchange = null;
  receiptOrder.hidden = true;
  receiptOrder.value = 'rank';
  byId('evidence-key').hidden = true;
  notes.value = '';
  memo.clear();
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
  manifest.rename(id, crewLabel(dossier(id)));
}

// Reading a statement or a file is free. Both may return to a named
// contact only if the existing command selector offers that person.
function targetChoice(id: CrewId, focus: HTMLElement = target) {
  if (view.ended || ![...target.options].some(option => option.value === id)) return;
  return () => {
    target.value = id;
    chooseTarget();
    file.close();
    timeline.panel.close();
    notebook.close();
    survey.leave();
    if (document.body.dataset.view) views[0]!.click();
    if (fieldWatch.active) return fieldWatch.pick(id);
    focus.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'nearest' });
  };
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
  byId('evidence-key').hidden = member.isPlayer;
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
  const logged = new Set(watch.lines.map(line => line.turn));
  for (const turn of watch.commandLog().keys()) logged.add(turn);
  showReceipts(member, records, receiptOrder, {
    logged, quote: memo.quote,
    log: timeline.panel.open ? undefined : turn => {
      file.close();
      reviewTimeline({ turn });
    },
    alibi(turn) {
      file.close();
      timeline.panel.close();
      notebook.review(turn);
    },
  });
  sources.populate(member);
  byId('file-channels').hidden = !fileEntries.length && !records.childElementCount;
  notes.value = watch.notes.get(id)?.text ?? '';
  memo.sync();
  flag.checked = watch.notes.get(id)?.flagged ?? false;
  notes.oninput = flag.onchange = () => {
    updateNote(id, notes.value, flag.checked);
    notebook.noteChanged();
  };
  trace.hidden = timeline.panel.open;
  trace.onclick = () => {
    file.close();
    timeline.show(id, fileChannels.value);
    watch.progress.reviewed = true;
    coach();
  };
  const choose = targetChoice(id);
  pick.disabled = !choose;
  const distant = member.alive && !member.isPlayer && member.inSight && !member.inReach && !view.ended;
  pick.textContent = distant ? 'In sight · Out of reach' : pick.disabled ? 'Unavailable' : 'Select ' + member.name;
  pick.onclick = choose ?? null;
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
function incident(explicit = false) {
  const data = watch.reconstruction;
  if (!data) return;
  const result = data.report;
  show('watch-course', course(data));
  showFlight(data, reconstruct);
  const { endReason, endDetail, stats, crew } = result;
  function openRecord(id: CrewId, orders = false) {
    const archive = watch.reconstruction;
    const member = archive?.report.crew.find(m => m.id === id);
    if (archive && member) personnel.show(archive, view.crew, member, turn => replay.show(archive, turn, 'record'), orders);
  }
  showCrewOrders(data, id => openRecord(id, true));
  const [title, message] = endings[endReason];
  show('verdict', title);
  show('rescue-verdict', endDetail ? ` · ${endDetail.replaceAll('_', ' ')}` : '');
  show('dispatch', endDetail ? result.headline : message);
  const last = data.readings.get(result.turns);
  const prior = data.readings.get(result.turns - 1);
  lastOrder.hidden = !last?.command;
  if (last?.command) {
    const hp = prior && prior.hp !== last.hp ? prior.hp + '→' + last.hp : String(last.hp);
    const order = document.createElement('b');
    order.textContent = 'T' + pad(result.turns) + ' · ' + last.command;
    const final = document.createElement('span');
    final.textContent = sectorName(last.pos) + ' · ' + position(last.pos) + ' / HP\u00a0' + hp;
    const link = document.createElement('strong');
    link.textContent = 'Review last turn\u00a0↗';
    lastOrder.replaceChildren(order, final, link);
  }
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
    const history = paperButton(member.name, () => openRecord(member.id), 'personnel');
    history.dataset.personnel = member.id;
    history.setAttribute('aria-label', 'Individual record for ' + member.name);
    row.insertCell().append(history);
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
  if (explicit || !fieldWatch.active) report.showModal();
  report.scrollTop = report.querySelector('.paper')!.scrollTop = 0;
  const highlights = byId('highlights');
  print(highlights, watch.lines.filter(e => e.category === 'Evidence' || e.category === 'Alerts'));
  if (!highlights.childElementCount) highlights.textContent = 'No transmissions recorded.';
}
byId('review').onclick = () => incident(true);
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

const mixer = createMixer(() => view);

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

function recordTape() {
  rememberSelection();
  return watch.tape();
}
const checkTapes = bindTapes({
  current: () => watch,
  record: recordTape,
  load(saved) {
    menu.close();
    initialize(saved);
  },
});

byId('menu').onclick = () => {
  checkTapes(previous);
  menu.showModal();
  menu.querySelector('.paper')!.scrollTop = 0;
};
byId('brief').onclick = () => {
  menu.close();
  byId('help').click();
};

function initialize(nextWatch: typeof watch) {
  fieldWatch.reset();
  stride.reset();
  if (nextWatch !== watch) {
    // A watch can start from the footer, a file tab or the tape menu.
    // Bring the new incident back into view, even on a short phone.
    if (document.body.dataset.view) views[0]!.click();
    window.scrollTo(0, 0);
    rememberSelection();
    if (view.turn || watch.notes.size || watch.hunches.length) previous = watch;
    else if (nextWatch === previous) previous = undefined;
    byId('undo').hidden = !previous;
  }
  watch = nextWatch;
  clearFile();
  notebook.clear();
  replay.clear();
  lastOrder.hidden = true;
  lastOrder.replaceChildren();
  showFlight(null, reconstruct);
  showCrewOrders(null);
  personnel.clear();
  survey.leave();
  deck.reset();
  walk = undefined;
  stayedAtGrate = false;
  view = watch.view;
  mixer.reset();
  seed.value = '';
  advanced.open = false;
  expanded = false;
  recent = [];
  turnLog.hidden = ack.hidden = true;
  exchange.clear();
  turnLog.title = turnLog.textContent = '';
  turnLog.removeAttribute('aria-label');
  delete turnLog.dataset.extra;
  for (const id of ['last-action', 'lesson', 'lesson-cost', 'advice', 'try-action']) show(id, '');
  tryAction.onclick = null;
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
  transmission(view.turn ? 'Watch restored. Review the log for recent events.' : undefined);
  drawLog();
  render();
  for (const [select, value] of [[target, watch.selection.target], [destination, watch.selection.exit]] as const) {
    if ([...select.options].some(option => option.value === value)) select.value = value;
  }
  guideAction();
  if (view.ended) {
    incident();
    if (fieldWatch.active) fieldWatch.finish();
  }
  fieldWatch.paint();
}
const advanced = byId('incident-options') as HTMLDetailsElement;
advanced.ontoggle = () => { if (!advanced.open) seed.value = ''; };
seed.oninvalid = () => { advanced.open = true; };

// Dock the original controls here. The footer and Station use exactly the
// same preset defaults, input validation and single new-game submit path.
const setup = byId('watch-setup') as HTMLDialogElement;
const formHome = form.parentElement!;
function setupReading() {
  if (!setup.open) return;
  const id = seed.value === '' ? 'Auto ID' : 'ID ' + seed.valueAsNumber;
  const limit = DIFFICULTY_PRESETS[chosenPreset()].maxTurns;
  const label = adaptive.checked ? 'Adaptive' : 'Classic';
  show('setup-preview', seed.validity.valid
    ? [id, chosenPreset(), label, limit + ' turns'].join(' · ')
    : 'Check incident ID.');
}
function returnControls() {
  setup.close();
  formHome.append(form);
}
byId('open-setup').onclick = () => {
  const prior = { id: seed.value, preset: difficulty.value, adaptive: adaptive.checked, open: advanced.open };
  function cancel() {
    returnControls();
    advanced.open = prior.open;
    seed.value = prior.id;
    difficulty.value = prior.preset;
    adaptive.checked = prior.adaptive;
  }
  setup.oncancel = event => { event.preventDefault(); cancel(); };
  byId('setup-cancel').onclick = cancel;
  show('setup-current', ['ID ' + watch.seed, watch.preset, modeLabel[watch.mode]].join(' / '));
  byId('setup-fields').append(form);
  advanced.open = true;
  setup.showModal();
  byId('setup-paper').scrollTop = 0;
  setupReading();
};
byId('setup-repeat').onclick = () => {
  seed.value = String(watch.seed);
  difficulty.value = watch.preset;
  adaptive.checked = watch.mode === 'adaptive';
  setupReading();
};
byId('setup-fresh').onclick = () => {
  seed.value = '';
  setupReading();
};
difficulty.addEventListener('change', setupReading);
adaptive.addEventListener('change', setupReading);
seed.addEventListener('input', setupReading);
form.onsubmit = event => {
  event.preventDefault();
  seed.blur();
  adaptive.blur();
  difficulty.blur();
  if (setup.open) {
    returnControls();
    menu.close();
  }
  // A clock-based incident number is an input to the deterministic simulation.
  const incidentId = seed.value ? seed.valueAsNumber : Number(String(Date.now()).slice(-9));
  initialize(start(incidentId, chosenPreset(), adaptive.checked ? 'adaptive' : 'classic'));
};
const fieldWatch = createFieldWatch({
  read: () => ({
    view, environment: watch.environment, available, selected: desk().selected, injuries: watch.injuries, recent, walk, powerGoal, walking: stride.enabled,
    passing: stride.passing, inspecting: !!sector.value || !!reference, observed: watch.progress.observed,
    questioned: watch.progress.questioned, seed: watch.seed, preset: watch.preset, mode: watch.mode,
  }),
  choose(id) {
    if (target.value === id || ![...target.options].some(o => o.value === id)) return;
    target.value = id;
    chooseTarget();
  },
  attend(id, listening) { deck.attend(id); mixer.listen(!!listening); },
  sighting: turn => watch.sightings().find(s => s.turn === turn),
  file: openFile, review: turn => reviewTimeline({ turn }), compare: turn => notebook.review(turn),
  overheard: id => watch.lines.filter(e => e.partnerId && (e.subjectId === id || e.partnerId === id)).at(-1),
  hunches: () => watch.hunches,
  reviewHunches: () => view.ended === true ? reviewHunches(watch.report, watch.hunches) : [],
  playback: () => view.ended ? playback(view, watch.reconstruction) : [],
  replayAt(turn) {
    if (!view.ended) return;
    incident(true);
    reconstruct(turn);
  },
  route: setRoute, plan: room => plan.show(room), issue: dispatch,
  setup: (seed, preset, mode) => initialize(start(seed, preset, mode)),
  previewTapes: () => checkTapes(previous),
  passGroup: stride.passGroup, resetStride: stride.reset,
}, deck.compose);
stride.listen(fieldWatch.pace);
initialize(watch);
if (fieldStart) fieldWatch.enter(true);

const tutorial = createTutorial(() => setGuidance('guided'));
byId('tutorial-open').onclick = () => tutorial.show();
byId('tutorial-replay').onclick = () => {
  fieldWatch.leave();
  tutorial.show();
};
const simpleStart = byId('field-start');
simpleStart.onclick = () => {
  tutorial.panel.close();
  fieldWatch.enter();
};
if (!fieldWatch.active && tutorial.enabled()) {
  // Only the untouched launch can start a different incident here.
  // Replaying the tour always keeps the current watch, notes and orders.
  const resume = simpleStart.onclick;
  simpleStart.textContent = 'First watch · Simple controls';
  simpleStart.onclick = () => {
    tutorial.panel.close();
    initialize(start(first.id, first.preset, first.mode));
    fieldWatch.enter(true);
  };
  tutorial.panel.addEventListener('close', () => {
    simpleStart.onclick = resume;
    simpleStart.textContent = 'Switch to Field view';
  }, { once: true });
  tutorial.show();
}

// The receiver warms up without taking focus or swallowing the first command.
if (!fieldWatch.active && !tutorial.panel.open && !stillFrames()) {
  const boot = byId('boot');
  const events = new AbortController();
  const frames = ['USAP / 31   ·   Tuning receiver…', 'Carrier locked   ·   Winter 1982', 'Night watch   /   MacReady'];
  let frame = 0;
  const stop = () => {
    clearInterval(timer);
    events.abort();
    boot.hidden = true;
    if (frame < frames.length) mixer.relay();
  };
  const timer = setInterval(() => {
    const line = frames[++frame];
    if (line) show('carrier', line);
    else stop();
  }, 750);
  onMotionChange(stop, events.signal);
  show('carrier', frames[0]!);
  boot.hidden = false;
  document.addEventListener('keydown', event => {
    if (event.key !== 'Tab') stop();
  }, { capture: true, signal: events.signal });
  for (const event of ['pointerdown', 'click']) {
    document.addEventListener(event, stop, { capture: true, signal: events.signal });
  }
}
