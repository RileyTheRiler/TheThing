import type { AdversaryMode } from '../sim/adversary';
import { DIFFICULTY_PRESETS, getEndgameReport, type DifficultyName } from '../sim/gameloop';
import { createGame, step } from '../sim/engine';
import { getEnvironmentView, type PlayerAction } from '../sim/environment';
import type { Coord, CrewId, SimState } from '../sim/types';
import { getPlayerView, type DeathReport, type PlayerView, type PlayerLogEntry } from '../sim/perception';
import { deserializeState, serializeState } from '../sim/save';
import { station } from './station';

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
export interface Entry {
  turn: number;
  message: string;
  category: Category;
  type?: PlayerLogEntry['type'] | 'DOOR' | 'EVIDENCE_FOUND';
  subjectId?: CrewId;
}
export interface Note { text: string; flagged: boolean }

const categories: Record<PlayerLogEntry['type'], Category> = {
  MOVE: 'Movement', VENT: 'Movement',
  OBSERVE: 'Evidence', INTERROGATE: 'Evidence', CONTRADICTION: 'Evidence',
  TELL: 'Evidence', BLOOD_TEST_RESULT: 'Evidence',
  ACCUSE: 'Alerts', RESTRAIN: 'Alerts', MUTINY: 'Alerts', ASSIMILATION: 'Alerts',
  ATTACK: 'Alerts', SABOTAGE: 'Alerts', REPAIR: 'Alerts', THERMAL: 'Alerts',
  DEATH: 'Alerts', GAME_END: 'Alerts', BLOOD_TEST_START: 'Station', BLOOD_TEST_HEAT: 'Station',
};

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
    { turn: 0, category: 'Station', message: `Station link established. ${station.rooms.length} rooms / ${station.vents.length} vents.` },
    { turn: 0, category: 'Station', message: 'Find and eliminate the Things. Select nearby crew to observe or test.' },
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
      additions.push({ ...entry, message, category: categories[entry.type] });
    }
    // Environment events have a bounded history. Use turns, not an array
    // offset, so a full buffer still delivers the newest public entries.
    for (const event of environment.events) {
      if (event.turn <= afterTurn) continue;
      const found = event.kind === 'EVIDENCE_FOUND';
      additions.push({
        turn: event.turn, type: found ? 'EVIDENCE_FOUND' : 'DOOR',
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
