import type { AdversaryMode } from '../sim/adversary';
import { DIFFICULTY_PRESETS, getEndgameReport, type DifficultyName } from '../sim/gameloop';
import { createGame, step } from '../sim/engine';
import { getEnvironmentView, type EnvironmentEvent, type PlayerAction } from '../sim/environment';
import type { Contradiction, Coord, CrewId, SimState } from '../sim/types';
import { getPlayerView, type DeathReport, type PlayerView, type PlayerLogEntry } from '../sim/perception';
import { deserializeState, serializeState } from '../sim/save';
import { SaveSlot, sha256Hex, type SlotStorage } from '../sim/saveSlot';
import { ROOMS, VENTS } from '../sim/map';

export const pad = (n: number) => String(n).padStart(2, '0');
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
  conflict?: Contradiction;
  partnerId?: CrewId;
  type?: PlayerLogEntry['type'] | 'DOOR' | 'EVIDENCE_FOUND';
  subjectId?: CrewId;
}
export interface Note { text: string; flagged: boolean }

// Event codes also cover failed attempts. A survivor who fights off an
// ambush gets an ASSIMILATION event in the public log.
const labels: Record<NonNullable<Entry['type']>, string> = {
  MOVE: 'Movement', VENT: 'Vent', OBSERVE: 'Observation', INTERROGATE: 'Questioning',
  BLOOD_TEST_START: 'Blood sample', BLOOD_TEST_HEAT: 'Wire heat', BLOOD_TEST_RESULT: 'Blood result',
  ATTACK: 'Combat', ASSIMILATION: 'Ambush', DEATH: 'Death', SABOTAGE: 'Station alert',
  REPAIR: 'Station report', THERMAL: 'Temperature', GAME_END: 'End of watch',
  CONTRADICTION: 'Contradiction', TELL: 'Tell', ACCUSE: 'Accusation', RESTRAIN: 'Restraint',
  MUTINY: 'Crew unrest', DOOR: 'Door', EVIDENCE_FOUND: 'Field evidence',
};

export function recordLabel(line: Entry) {
  if (line.partnerId) return 'Check-in';
  if (line.type === 'THERMAL' && line.subjectId) return 'Hypothermia warning';
  if (line.channel === 'PHYSICAL' && line.type === 'OBSERVE') return 'Physical clue';
  if (line.conflict?.kind === 'PHYSICAL') return 'Physical contradiction';
  return line.type ? labels[line.type] : line.category;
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
function channelOf(entry: PlayerLogEntry, crew: PlayerView['crew'], conflict?: Contradiction): Channel {
  switch (entry.type) {
    case 'OBSERVE':
      return crew.find(m => m.id === entry.subjectId)?.physicalClues.some(
        c => c.turn === entry.turn && c.detail === entry.message,
      ) ? 'PHYSICAL' : 'SOCIAL';
    case 'CONTRADICTION':
      return conflict?.kind === 'PHYSICAL' ? 'PHYSICAL' : 'SOCIAL';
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
  return createWatch(createGame(seed, { ...config, adversary: adversary ?? config.adversary }), preset);
}

function createWatch(state: SimState, preset: DifficultyName) {
  let view = getPlayerView(state);
  let environment = getEnvironmentView(state);
  const selection = { target: '', exit: '' };
  const notes = new Map<CrewId, Note>();
  const lines: Entry[] = [
    { turn: 0, category: 'Station', channel: 'SYSTEM', message: `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.` },
    { turn: 0, category: 'Station', channel: 'SYSTEM', message: 'Winter 1982. MacReady has the watch. Keep the heat on. Find and eliminate the Things.' },
  ];
  function appendLog(offset: number, afterTurn: number) {
    const additions: Entry[] = [];
    for (const entry of view.log.slice(offset)) {
      let message = entry.message;
      if (entry.type === 'DEATH' && entry.subjectId) {
        const victim = view.crew.find(member => member.id === entry.subjectId)!;
        const report = view.deathReports.find(r => r.victimId === victim.id && r.turn === entry.turn);
        message = victim.name + ' found dead';
        if (report) message += ' / ' + deathDetails(view, report).join(' · ');
      }
      // One public dispute may be filed under two names. Keep the exact
      // record, including the turn in question, across all three readers.
      const conflict = entry.type === 'CONTRADICTION' ? view.crew.flatMap(m => m.contradictions)
        .find(c => c.turn === entry.turn && c.message === entry.message) : undefined;
      const channel = channelOf(entry, view.crew, conflict);
      const partnerId = channel === 'SOCIAL' ? checkInPartner(entry, view.crew) : undefined;
      additions.push({ ...entry, message, category: categories[entry.type], channel, partnerId, conflict });
    }
    // Environment events have a bounded history. Use turns, not an array
    // offset, so a full buffer still delivers the newest public entries.
    for (const event of environment.events) {
      if (event.turn <= afterTurn) continue;
      const found = event.kind === 'EVIDENCE_FOUND';
      additions.push({
        turn: event.turn, type: found ? 'EVIDENCE_FOUND' : 'DOOR',
        event, channel: found ? 'PHYSICAL' : 'SYSTEM',
        category: found ? 'Evidence' : event.kind === 'DOOR_BROKEN' ? 'Alerts' : 'Station',
        message: event.pos ? event.message + ' / ' + position(event.pos) : event.message,
      });
    }
    lines.push(...additions.sort((a, b) => a.turn - b.turn));
  }
  appendLog(0, -1);

  function advance(action: PlayerAction) {
    const turn = view.turn;
    const offset = view.log.length;
    step(state, action);
    view = getPlayerView(state);
    environment = getEnvironmentView(state);
    appendLog(offset, turn);
    return view;
  }

  function tape() {
    // Keep UI annotations outside the simulation payload in the same atomic write.
    const envelope = JSON.parse(serializeState(state));
    return JSON.stringify({ ...envelope, ui: { preset, selection, notes: [...notes] } });
  }
  return {
    seed: state.seed, mode: state.adversary.mode, preset,
    get view() { return view; },
    get environment() { return environment; },
    get report() { return view.ended ? getEndgameReport(state) : null; },
    selection, advance, lines, notes, tape,
  };
}

export function restore(raw: string) {
  const state = deserializeState(raw);
  const { ui } = JSON.parse(raw);
  // Legacy tapes predate the preset selector. Never infer a preset from hidden crew data.
  const preset = ui?.preset ?? 'normal';
  if (typeof preset !== 'string' || !Object.hasOwn(DIFFICULTY_PRESETS, preset)) throw Error();
  const watch = createWatch(state, preset as DifficultyName);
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

const legacyKey = 'rose.watch.v3';
const mirrorKey = legacyKey + '.mirror';
type TapeSource = 'current' | 'legacy' | 'recovered';
type Tape = {
  status: TapeSource;
  text: string;
  watch: ReturnType<typeof start>;
} | { status: 'empty' | 'damaged' | 'incompatible' };

function inspectTape(text: string, status: TapeSource): Tape {
  try {
    return { status, text, watch: restore(text) };
  } catch {
    return { status: 'incompatible' };
  }
}

// Use the text API so the verified generation covers the whole watch, including
// the notes, flags and selections that are intentionally outside SimState.
export function createWatchSlot(storage: SlotStorage) {
  const slot = new SaveSlot(storage, legacyKey + '.');

  function read(): Tape {
    const text = slot.loadText();
    if (text === null) {
      if (slot.recovered) return { status: 'damaged' };
      try {
        const legacy = storage.read(legacyKey);
        return legacy === null ? { status: 'empty' } : inspectTape(legacy, 'legacy');
      } catch {
        return { status: 'damaged' };
      }
    }

    // Never use the unverified mirror to bypass recovery or a newer schema.
    const current = inspectTape(text, slot.recovered ? 'recovered' : 'current');
    if (current.status !== 'current') return current;
    try {
      // Older clients can still replace the plain tape. Only accept a valid
      // edit if this exact generation was successfully mirrored first.
      const copy = storage.read(legacyKey);
      if (copy !== null && copy !== text && storage.read(mirrorKey) === sha256Hex(text)) {
        const legacy = inspectTape(copy, 'legacy');
        return legacy.status === 'legacy' ? legacy : { ...current, status: 'recovered' };
      }
    } catch { /* The verified generation is still readable. */ }
    return current;
  }

  function save(text: string) {
    // Preview and Load never write. On the first explicit Save, keep a
    // readable legacy tape as the fallback for the new generation.
    const prior = read();
    if (prior.status === 'legacy' && prior.text !== text && !slot.saveText(prior.text)) return 'failed';
    if (!slot.saveText(text)) return 'failed';
    try {
      storage.write(legacyKey, text);
      // A dropped write must not mark the previous plain copy as a new edit.
      if (storage.read(legacyKey) !== text) return 'slot-only';
      const digest = sha256Hex(text);
      storage.write(mirrorKey, digest);
      if (storage.read(mirrorKey) !== digest) return 'slot-only';
    } catch {
      return 'slot-only';
    }
    return 'saved';
  }

  return { read, save };
}
