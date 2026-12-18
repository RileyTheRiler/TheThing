import { createGame, step } from '../sim/engine';
import type { Action, CrewId, SimState } from '../sim/types';
import { getPlayerView, type PlayerLogEntry } from '../sim/perception';
import { deserializeState, serializeState } from '../sim/save';
import { ROOMS, VENTS } from '../sim/map';

type Category = 'Evidence' | 'Alerts' | 'Movement' | 'Station';
export interface Entry {
  turn: number;
  message: string;
  category: Category;
  subject?: CrewId;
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

export function start(seed: number) {
  return createWatch(createGame(seed));
}

function createWatch(state: SimState) {
  let view = getPlayerView(state);
  const selection = { target: '', exit: '' };
  const notes = new Map<CrewId, Note>();
  const lines: Entry[] = [
    { turn: 0, category: 'Station', message: `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.` },
    { turn: 0, category: 'Station', message: 'Find and eliminate the Things. Select nearby crew to observe or test.' },
  ];
  function appendLog(offset: number) {
    for (const { turn, type, message, subjectId } of view.log.slice(offset)) {
      lines.push({ turn, message, subject: subjectId, category: categories[type] });
    }
  }
  appendLog(0);

  function advance(action: Action) {
    const offset = view.log.length;
    step(state, action);
    view = getPlayerView(state);
    appendLog(offset);
    return view;
  }

  function tape() {
    // Keep UI annotations outside the simulation payload in the same atomic write.
    const envelope = JSON.parse(serializeState(state));
    return JSON.stringify({ ...envelope, ui: { selection, notes: [...notes] } });
  }
  return { seed: state.seed, get view() { return view; }, selection, advance, lines, notes, tape };
}

export function restore(raw: string) {
  const data = JSON.parse(raw);
  const legacy = data.schema === undefined && data.version === 1;
  const watch = legacy ? replayLegacy(data) : createWatch(deserializeState(raw));
  const ui = legacy ? data : data.ui;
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

// Pre-schema Station Watch tapes recorded inputs instead of a snapshot.
function replayLegacy(data: { seed: number; interviews: boolean; actions: Action[] }) {
  if (!Number.isInteger(data.seed) || data.seed < 0 || data.seed > 0xffffffff) throw Error();
  const watch = start(data.seed);
  if (data.interviews !== true || !Array.isArray(data.actions) ||
      data.actions.length > watch.view.maxTurns) throw Error();
  for (const action of data.actions) {
    if (watch.view.ended) throw Error();
    switch (action.type) {
      case 'MOVE':
        if (!['N','S','E','W'].includes(action.dir)) throw Error();
        break;
      case 'VENT_MOVE':
        if (!VENTS.some(v => v.id === action.destVentId)) throw Error();
        break;
      case 'INTERROGATE':
      case 'OBSERVE':
      case 'ATTACK':
      case 'BLOOD_TEST_START':
        if (!watch.view.crew.some(m => m.id === action.targetId && !m.isPlayer)) throw Error();
        break;
      case 'BLOOD_TEST_HEAT': case 'BLOOD_TEST_APPLY': case 'REPAIR_GENERATOR': case 'WAIT': break;
      default: throw Error();
    }
    watch.advance(action);
  }
  return watch;
}
