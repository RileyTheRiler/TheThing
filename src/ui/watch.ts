import { isAdaptive, type AdversaryMode } from '../sim/adversary';
import { DIFFICULTY_PRESETS, getEndgameReport, type DifficultyName } from '../sim/gameloop';
import { createGame, step } from '../sim/engine';
import { getEnvironmentView, type EnvironmentEvent, type PlayerAction } from '../sim/environment';
import type { Coord, CrewId, SimState } from '../sim/types';
import { buildEvidenceReceipt, getPlayerView, type CrewDossier, type DeathReport, type EvidenceReceiptItem, type PlayerView, type PlayerLogEntry } from '../sim/perception';
import { deserializeState, serializeState } from '../sim/save';
import { getRoomIdAt, getRoomNameAt, ROOMS, VENTS } from '../sim/map';

export const modeLabel = { classic: 'Classic', adaptive: 'Adaptive Things' };
export const pad = (n: number) => String(n).padStart(2, '0');
export const shortRoom = (name: string) => name === 'Sleeping Quarters' ? 'Bunks' : name;
// Use next to a separate coordinate stamp. getRoomNameAt already includes
// the unpadded coordinates for a corridor on its own.
export const sectorName = (pos: Coord) => getRoomIdAt(pos) ? getRoomNameAt(pos) : 'Corridor';
export const position = ({ x, y }: Coord) => `${pad(x)},${pad(y)}`;

export function deathDetails(view: PlayerView, report: DeathReport) {
  const name = (id: CrewId) => view.crew.find(member => member.id === id)!.name;
  const { location, method, discovererId } = report;
  const lines = [
    discovererId ? method + ' / Discovered by ' + name(discovererId) : method.replaceAll('_', ' '),
    'Body at ' + location.roomName + ' (' + position(location.pos) + ')',
  ];
  if (report.witnessed) {
    if (report.witnesses.length) lines.push('Witnesses: ' + report.witnesses.map(name).join(', '));
    if (report.cause) lines.push('Cause: ' + report.cause);
  }
  return lines;
}

type Category = 'Evidence' | 'Alerts' | 'Movement' | 'Station';
export type Channel = 'SOCIAL' | 'PHYSICAL' | 'SYSTEM';
export interface Entry {
  turn: number;
  message: string;
  category: Category;
  channel: Channel;
  event?: EnvironmentEvent;
  partnerId?: CrewId;
  type?: PlayerLogEntry['type'] | 'DOOR' | 'EVIDENCE_FOUND';
  subjectId?: CrewId;
}
export interface Note { text: string; flagged: boolean }
export interface Hunch {
  id: CrewId;
  trust: boolean;
  turn: number;
  clue?: { label: string; text: string; turn: number };
}

const categories: Record<PlayerLogEntry['type'], Category> = {
  MOVE: 'Movement', VENT: 'Movement',
  OBSERVE: 'Evidence', INTERROGATE: 'Evidence', CONTRADICTION: 'Evidence',
  TELL: 'Evidence', BLOOD_TEST_RESULT: 'Evidence',
  ACCUSE: 'Alerts', RESTRAIN: 'Alerts', MUTINY: 'Alerts', ASSIMILATION: 'Alerts',
  ATTACK: 'Alerts', SABOTAGE: 'Alerts', REPAIR: 'Alerts', THERMAL: 'Alerts',
  DEATH: 'Alerts', GAME_END: 'Alerts', BLOOD_TEST_START: 'Station', BLOOD_TEST_HEAT: 'Station',
};

// A witnessed check-in has one subject and names both people in the public
// report. Cross-file only that explicit pair. Unrecognized wording stays an
// ordinary observation; neither proximity nor private trust is evidence.
function checkInPartner(line: PlayerLogEntry, crew: PlayerView['crew']) {
  if (line.type !== 'OBSERVE' || !line.subjectId) return;
  const speaker = crew.find(m => m.id === line.subjectId);
  if (!speaker) return;
  return crew.find(m => m.id !== speaker.id && line.message.startsWith(
    `${speaker.name} and ${m.name} trade a few quiet words (`,
  ))?.id;
}

// The same public OBSERVE code covers conversation, observation and traces.
// Only the matching dossier record can identify an observation as physical.
function channelOf(entry: PlayerLogEntry, crew: PlayerView['crew']): Channel {
  switch (entry.type) {
    case 'OBSERVE':
      return crew.find(m => m.id === entry.subjectId)?.physicalClues.some(
        c => c.turn === entry.turn && c.detail === entry.message,
      ) ? 'PHYSICAL' : 'SOCIAL';
    case 'CONTRADICTION':
      return crew.some(m => m.contradictions.some(
        c => c.kind === 'PHYSICAL' && c.turn === entry.turn && c.message === entry.message,
      )) ? 'PHYSICAL' : 'SOCIAL';
    case 'ACCUSE': case 'INTERROGATE': case 'RESTRAIN': case 'MUTINY': case 'TELL':
      return 'SOCIAL';
    case 'BLOOD_TEST_START': case 'BLOOD_TEST_HEAT': case 'BLOOD_TEST_RESULT':
    case 'ASSIMILATION': case 'ATTACK': case 'DEATH':
      return 'PHYSICAL';
    case 'MOVE': case 'VENT': case 'SABOTAGE': case 'REPAIR': case 'THERMAL': case 'GAME_END':
      return 'SYSTEM';
  }
}

export function start(seed: number, preset: DifficultyName = 'normal', adversary?: AdversaryMode) {
  const config = DIFFICULTY_PRESETS[preset];
  const mode = adversary ?? config.adversary ?? 'classic';
  return createWatch(createGame(seed, { ...config, adversary: mode }), preset, mode);
}

// A lost health point belongs to the person whose public readings changed.
// A new arrival, a gap in sight and a distant coat supply no comparison.
export interface Injury {
  id: CrewId;
  name: string;
  isPlayer: boolean;
  from: number;
  to: number;
}

export function visibleInjuries(before: PlayerView, after: PlayerView): Injury[] {
  return after.crew.flatMap(m => {
    if (!m.alive || !m.inSight || m.hp === null) return [];
    const old = before.crew.find(who => who.id === m.id);
    if (!old?.alive || !old.inSight || old.hp === null || old.hp <= m.hp) return [];
    return [{ id: m.id, name: m.name, isPlayer: m.isPlayer, from: old.hp, to: m.hp }];
  }).sort((a, b) => Number(b.isPlayer) - Number(a.isPlayer));
}

// Share the actual sight change between the stop caption and the order
// record. A name reappearing after a gap is a sighting, never an arrival
// from an inferred room or a new message from the crew.
export function contactChange(before: PlayerView, m: CrewDossier) {
  if (m.isPlayer || !m.alive || !m.inSight || !m.pos) return;
  const old = before.crew.find(who => who.id === m.id);
  if (m.exposed && (!old?.inSight || !old.exposed)) return 'exposed';
  if (!old?.inSight) return 'in sight';
  if (m.inReach && !old.inReach) return 'in reach';
}

// Compare public readings before and after an issued order. These are
// simultaneous changes, not a claim that the order caused them.
function changes(before: PlayerView, after: PlayerView, injuries: Injury[], rescue?: string) {
  const list: string[] = [];
  const change = (label: string, a: number | string, b: number | string, unit = '') => {
    if (a !== b) list.push(label + ' ' + a + unit + ' → ' + b + unit);
  };
  change('HP', before.player.hp, after.player.hp);
  for (const { isPlayer, name, from, to } of injuries) if (!isPlayer) change(name + ' HP', from, to);
  change('Paranoia', before.paranoia, after.paranoia, '%');
  change('Crew', before.crewMood, after.crewMood);
  change('Mutiny', before.mutiny, after.mutiny);
  if (before.powerOn !== after.powerOn) list.push(after.powerOn ? 'Power restored' : 'Power lost');
  const a = before.station, b = after.station;
  if (a.stormActive !== b.stormActive) list.push(b.stormActive ? 'Blizzard' : 'Storm cleared');
  if (a.carryingFuel !== b.carryingFuel) list.push(b.carryingFuel ? 'Carrying fuel' : 'No fuel carried');
  if (rescue) list.push('Rescue ' + rescue);
  if (before.hypothermia.active !== after.hypothermia.active)
    list.push(after.hypothermia.active ? 'Hypothermia warning' : 'Cold warning cleared');
  return list;
}

// Match exact public receipts. A report may describe an earlier turn.
// Keep this distinction the same in live files and in the order history.
export function receiptOrigin(member: CrewDossier, { kind, turn, text }: EvidenceReceiptItem) {
  const conflict = kind === 'CONTRADICTION' ? member.contradictions.find(
    c => c.turn === turn && text === c.kind + ': ' + c.message,
  ) : undefined;
  const clue = kind === 'PHYSICAL' || kind === 'TRACKS' ? member.physicalClues.find(
    c => c.turn === turn && c.detail === text,
  ) : undefined;
  const claim = kind === 'STATEMENT' ? member.statements.find(
    s => s.turn === turn && s.text === text,
  ) : undefined;
  return { conflict, clue, about: conflict?.aboutTurn ?? clue?.placedTurn ?? claim?.aboutTurn };
}

// Snapshot what the player could read before issuing a crew order.
// The current target can change while a different sample is on the wire.
// No scoring, private annotations or end-of-watch data enter this record.
function orderFile(view: PlayerView, action: PlayerAction) {
  const subject = 'targetId' in action ? action.targetId :
    action.type === 'BLOOD_TEST_HEAT' || action.type === 'BLOOD_TEST_APPLY' ? view.bloodTest.targetId : null;
  if (!subject) return;
  const member = view.crew.find(m => m.id === subject);
  if (!member) return;
  const { id, name, evidenceScore, exposed, restrained, bloodTest } = member;
  const filed = buildEvidenceReceipt(member).sort((a, b) => b.turn - a.turn);
  return {
    id, name, turn: view.turn, evidenceScore, exposed, restrained, bloodTest,
    // Keep ties, including two different sources filed on the same turn.
    latest: filed.filter(row => row.turn === filed[0]?.turn).map(item => ({
      turn: item.turn, kind: item.kind, text: item.text, about: receiptOrigin(member, item).about,
    })),
  };
}

function reading(view: PlayerView, command?: string, previous?: PlayerView, action?: PlayerAction) {
  const { pos, hp, maxHp } = view.player;
  const injuries = previous ? visibleInjuries(previous, view) : [];
  // An ETA can move without a new transmission. Keep the first reading
  // after a load separate from a change witnessed during this session.
  const eta = view.station.rescueEta, prior = previous?.station.rescueEta;
  const rescue = eta !== null && eta !== prior ? {
    revised: prior != null,
    text: 'ETA ' + (prior != null ? 'T' + pad(prior) + ' → ' : '') + 'T' + pad(eta),
  } : undefined;
  return {
    command, kind: action?.type, pos, hp, maxHp, doors: view.doors, visits: view.roomVisits, rescue,
    file: command && previous && action ? orderFile(previous, action) : undefined,
    injuries, changes: previous ? changes(previous, view, injuries, rescue?.text) : [],
    contacts: view.crew.flatMap(m => !m.isPlayer && m.inSight && m.pos ? [{
      id: m.id, name: m.name, pos: m.pos, change: previous && contactChange(previous, m),
    }] : []),
    stamp: [
      sectorName(pos), position(pos), view.localTemp + '°C',
      view.powerOn ? 'Power on' : 'Power off', view.station.stormActive ? 'Blizzard' : 'Clear',
      'Crew ' + view.crewMood,
    ].join(' · '),
  };
}

export type WatchFix = ReturnType<typeof reading>;
export type Sighting = Pick<WatchFix, 'pos' | 'contacts' | 'doors'> & { turn: number };

function createWatch(state: SimState, preset: DifficultyName, mode: AdversaryMode) {
  let view = getPlayerView(state);
  let environment = getEnvironmentView(state);
  // A tape may resume mid-watch. Record only public end-of-turn readings
  // actually available in this session, never interpolate missing positions.
  const readings = new Map([[view.turn, reading(view)]]);
  // A known vent or stain can refresh beyond sight. Keep the last turn
  // we actually saw its tile, never the unseen refresh. Like positions,
  // these readings start afresh when the player resumes a tape.
  const traceSightings = new Map<number, number>();
  const selection = { target: '', exit: '' };
  const progress = { observed: false, questioned: false, reviewed: false };
  const notes = new Map<CrewId, Note>();
  // Private to this in-memory watch, like the operator's sighting history.
  // Never send to the simulation, save envelope, archive or transcript.
  const hunches: Hunch[] = [];
  const lines: Entry[] = [
    { turn: 0, category: 'Station', channel: 'SYSTEM', message: `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.` },
    { turn: 0, category: 'Station', channel: 'SYSTEM', message: 'Find and eliminate the Things. Select nearby crew to observe or test.' },
  ];
  function appendLog(offset: number, afterTurn: number) {
    for (const item of view.evidence) {
      if (item.visibleNow) traceSightings.set(item.id, view.turn);
    }
    const additions: Entry[] = [];
    for (const entry of view.log.slice(offset)) {
      let message = entry.message;
      if (entry.type === 'DEATH' && entry.subjectId) {
        const victim = view.crew.find(member => member.id === entry.subjectId)!;
        const report = view.deathReports.find(r => r.victimId === victim.id && r.turn === entry.turn);
        message = victim.name + ' found dead';
        if (report) message += ' / ' + deathDetails(view, report).join(' · ');
      }
      const channel = channelOf(entry, view.crew);
      const partnerId = channel === 'SOCIAL' ? checkInPartner(entry, view.crew) : undefined;
      additions.push({ ...entry, message, category: categories[entry.type], channel, partnerId });
    }
    // Environment events have a bounded history. Use turns, not an array
    // offset, so a full buffer still delivers the newest public entries.
    for (const event of environment.events) {
      if (event.turn <= afterTurn) continue;
      const found = event.kind === 'EVIDENCE_FOUND';
      additions.push({
        turn: event.turn, type: found ? 'EVIDENCE_FOUND' : 'DOOR',
        // Omitted for unwitnessed operators. Keep anonymous reports unlinked.
        event, subjectId: event.actorId, channel: found ? 'PHYSICAL' : 'SYSTEM',
        category: found ? 'Evidence' : event.kind === 'DOOR_BROKEN' ? 'Alerts' : 'Station',
        message: event.pos ? event.message + ' / ' + position(event.pos) : event.message,
      });
    }
    lines.push(...additions.sort((a, b) => a.turn - b.turn));
  }
  appendLog(0, -1);

  function advance(action: PlayerAction, label?: string) {
    const previous = view;
    const offset = view.log.length;
    step(state, action);
    view = getPlayerView(state);
    environment = getEnvironmentView(state);
    progress.observed ||= action.type === 'OBSERVE';
    progress.questioned ||= action.type === 'INTERROGATE';
    readings.set(view.turn, reading(view, label, previous, action));
    appendLog(offset, previous.turn);
    return view;
  }

  function tape() {
    // Keep UI annotations outside the simulation payload in the same atomic write.
    const envelope = JSON.parse(serializeState(state));
    return JSON.stringify({ ...envelope, ui: { preset, selection, progress, notes: [...notes] } });
  }
  return {
    seed: state.seed, mode, preset,
    get view() { return view; },
    get environment() { return environment; },
    get injuries(): readonly Injury[] { return readings.get(view.turn)?.injuries ?? []; },
    get traceSightings(): ReadonlyMap<number, number> { return traceSightings; },
    get revisedEta() {
      const rescue = readings.get(view.turn)?.rescue;
      return rescue?.revised ? rescue.text : undefined;
    },
    // Same-session positions from the public view. No event history,
    // endgame data, inferred positions or records from before a load.
    sightings(): Sighting[] {
      return Array.from(readings, ([turn, { pos, contacts, doors }]) => ({ turn, pos, contacts, doors }));
    },
    commandLog() {
      const orders = new Map<number, Pick<WatchFix, 'pos' | 'changes' | 'contacts'> & { command: string }>();
      for (const [turn, { command, pos, changes, contacts }] of readings) {
        if (command) orders.set(turn, { command, pos, changes, contacts });
      }
      return orders;
    },
    get report() { return state.ended === true ? getEndgameReport(state) : null; },
    // Keep the ended-watch boundary here. Neither the renderer nor its
    // controls receive a reference to the live simulation or its memory.
    get reconstruction() {
      if (state.ended !== true) return null;
      const report = getEndgameReport(state);
      const { mode, testsSeen, vaporLearned, alibiDiscipline } = state.adversary;
      return {
        report, readings, lines, seed: state.seed, preset, mode,
        events: state.events.map(event => ({ ...event })),
        lessons: mode === 'adaptive' ? { testsSeen, vaporLearned, alibiDiscipline } : null,
      };
    },
    selection, progress, advance, lines, notes, tape, hunches,
  };
}

export function restore(raw: string) {
  const state = deserializeState(raw);
  const { ui } = JSON.parse(raw);
  // Legacy tapes predate the preset selector. Never infer a preset from hidden crew data.
  const preset = ui?.preset ?? 'normal';
  if (typeof preset !== 'string' || !Object.hasOwn(DIFFICULTY_PRESETS, preset)) throw Error();
  // Legacy tapes store the setup switch only in the simulation envelope.
  const watch = createWatch(state, preset as DifficultyName, isAdaptive(state) ? 'adaptive' : 'classic');
  // On older tapes a public interrogation confirms a question. OBSERVE
  // also covers check-ins and traces, so only trust an explicit lesson flag.
  watch.progress.observed = ui?.progress?.observed === true;
  watch.progress.questioned = ui?.progress?.questioned === true || watch.view.log.some(line => line.type === 'INTERROGATE');
  watch.progress.reviewed = ui?.progress?.reviewed === true;
  if (ui === undefined) return watch;
  if (typeof ui.selection.target !== 'string' || typeof ui.selection.exit !== 'string' ||
      !Array.isArray(ui.notes)) throw Error();
  watch.selection.target = ui.selection.target;
  watch.selection.exit = ui.selection.exit;
  for (const [id, note] of ui.notes) {
    if (!watch.view.crew.some(m => m.id === id) || typeof note.text !== 'string' ||
        note.text.length > 800 || typeof note.flagged !== 'boolean') throw Error();
    watch.notes.set(id, { text: note.text, flagged: note.flagged });
  }
  return watch;
}
