import { createGame, step } from '../sim/engine';
import { getPlayerView, type CrewDossier } from '../sim/perception';
import { serializeState, deserializeState } from '../sim/save';
import type { Action, CrewId, SimState } from '../sim/types';
import { ROOMS, VENTS } from '../sim/map';

type Category = 'Evidence' | 'Alerts' | 'Movement' | 'Station';
export interface Entry {
  turn: number;
  message: string;
  category: Category;
  subject?: CrewId;
  sample?: boolean;
}
export interface Note { text: string; flagged: boolean }
function project(engine: SimState) {
  const view = getPlayerView(engine);
  const crew = Object.fromEntries(view.crew.map(m => [m.id, m])) as Record<CrewId, CrewDossier>;
  return { ...view, crew, crewOrder: view.crew.map(m => m.id), seed: engine.seed,
    freezeTemp: engine.freezeTemp, interviews: 'forensics' in engine };
}
export const interviews = (state: ReturnType<typeof project>) => state.interviews;

const categories: Record<string, Category> = {
  ACCUSE: 'Evidence', RESTRAIN: 'Alerts', MUTINY: 'Alerts',
  MOVE: 'Movement', VENT: 'Movement',
  OBSERVE: 'Evidence', INTERROGATE: 'Evidence', CONTRADICTION: 'Evidence',
  TELL: 'Evidence', BLOOD_TEST_RESULT: 'Evidence',
  ASSIMILATION: 'Alerts', ATTACK: 'Alerts', SABOTAGE: 'Alerts', REPAIR: 'Alerts', THERMAL: 'Alerts',
  DEATH: 'Alerts', GAME_END: 'Alerts', BLOOD_TEST_START: 'Station', BLOOD_TEST_HEAT: 'Station',
};

export function start(seed: number) {
  let engine = createGame(seed);
  let state = project(engine);
  const selection = { target: '', exit: '' };
  const actions: Action[] = [];
  const notes = new Map<CrewId, Note>();

  const lines: Entry[] = [
    { turn: 0, category: 'Station', message: `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.` },
    { turn: 0, category: 'Station', message: 'Find and eliminate the Things. Select nearby crew to observe or test.' },
  ];
  let lastSample: Entry | undefined;
  function advance(action: Action) {
    const first = lines.length;
    const offset = state.log.length;
    const sample = state.bloodTest.targetId;
    step(engine, action);
    state = project(engine);
    actions.push(action);
    const events = state.log.slice(offset);
    const turn = state.turn;
    if (action.type === 'WAIT') lines.push({ turn, category: 'Station', message: 'Waiting.' });
    if (action.type === 'OBSERVE' && !events.some(e => e.type === 'OBSERVE')) {
      lines.push({ turn, category: 'Evidence', subject: action.targetId,
        message: `${state.crew[action.targetId].name} / Observation inconclusive.` });
    }
    // PlayerView alone determines visibility and attribution.
    for (const event of events) {
      const category = categories[event.type] ?? 'Station';
      const subject = event.subjectId;
      let message = event.message;
      if (event.type === 'BLOOD_TEST_RESULT' && subject && message.startsWith('NEGATIVE')) {
        message = `NEGATIVE. ${state.crew[subject].name}’s blood hisses normally. Human at the time of the test.`;
      }
      lines.push({ turn, category, message, subject, sample: event.type.startsWith('BLOOD_TEST_') });
    }
    if (sample && !state.bloodTest.targetId && !events.some(e => e.type === 'BLOOD_TEST_RESULT')) {
      lines.push({ turn, category: 'Alerts', subject: sample, sample: true,
        message: `${state.crew[sample].name} / Test interrupted. No result.` });
    }
    for (const line of lines.slice(first)) {
      if (line.sample) lastSample = line;
    }
  }
  // Store inputs, never the engine's private state or raw event stream.
  function tape() {
    return JSON.stringify({ version: 1, interviews: interviews(state), seed: state.seed, selection, actions, notes: [...notes] });
  }
  // Compare checkpoints in memory only. Serialized engine data contains private fields.
  function checkpoint() {
    return serializeState(engine);
  }
  function validateReplay() {
    engine = deserializeState(checkpoint());
    state = project(engine);
  }
  return {
    get state() { return state; },
    get lastSample() { return lastSample; },
    selection, advance, lines, notes, checkpoint, tape, validateReplay,
  };
}

export function restore(raw: string) {
  const data = JSON.parse(raw);
  if (data.version !== 1 || !Number.isInteger(data.seed) || data.seed < 0 || data.seed > 0xffffffff) throw Error();
  const watch = start(data.seed);
  const { state } = watch;
  if (data.interviews !== interviews(state) || !Array.isArray(data.actions) ||
      data.actions.length > state.maxTurns || !Array.isArray(data.notes)) throw Error();
  if (typeof data.selection.target !== 'string' || typeof data.selection.exit !== 'string') throw Error();
  watch.selection.target = data.selection.target;
  watch.selection.exit = data.selection.exit;
  for (const action of data.actions) {
    if (watch.state.ended) throw Error();
    switch (action.type) {
      case 'MOVE':
        if (!['N','S','E','W'].includes(action.dir)) throw Error();
        break;
      case 'VENT_MOVE':
        if (!VENTS.some(v => v.id === action.destVentId)) throw Error();
        break;
      case 'ACCUSE':
      case 'RELEASE':
      case 'INTERROGATE':
      case 'OBSERVE':
      case 'ATTACK':
      case 'BLOOD_TEST_START':
        if (!state.crewOrder.includes(action.targetId) || action.targetId === 'macready' ||
            (action.type === 'INTERROGATE' && !interviews(state))) throw Error();
        break;
      case 'BLOOD_TEST_HEAT': case 'BLOOD_TEST_APPLY': case 'REPAIR_GENERATOR': case 'WAIT': break;
      default: throw Error();
    }
    watch.advance(action);
  }
  for (const [id, note] of data.notes) {
    if (!state.crewOrder.includes(id) || typeof note.text !== 'string' ||
        note.text.length > 800 || typeof note.flagged !== 'boolean') throw Error();
    watch.notes.set(id, { text: note.text, flagged: note.flagged });
  }
  if (watch.tape() !== raw) throw Error();
  watch.validateReplay();
  return watch;
}
