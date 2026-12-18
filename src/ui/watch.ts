import { createGame, step } from '../sim/engine';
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
export const interviews = (state: SimState) => 'forensics' in state;

const categories: Record<string, Category> = {
  MOVE: 'Movement', VENT: 'Movement',
  OBSERVE: 'Evidence', INTERROGATE: 'Evidence', CONTRADICTION: 'Evidence',
  TELL: 'Evidence', BLOOD_TEST_RESULT: 'Evidence',
  ATTACK: 'Alerts', SABOTAGE: 'Alerts', REPAIR: 'Alerts', THERMAL: 'Alerts',
  DEATH: 'Alerts', GAME_END: 'Alerts', BLOOD_TEST_START: 'Station', BLOOD_TEST_HEAT: 'Station',
};

export function start(seed: number) {
  const state = createGame(seed);
  const selection = { target: '', exit: '' };
  const actions: Action[] = [];
  const notes = new Map<CrewId, Note>();
  const negatives = new Map<CrewId, number>();
  const lines: Entry[] = [
    { turn: 0, category: 'Station', message: `Station link established. ${ROOMS.length} rooms / ${VENTS.length} vents.` },
    { turn: 0, category: 'Station', message: 'Find and eliminate the Things. Select nearby crew to observe or test.' },
  ];
  let lastSample: Entry | undefined;
  function advance(action: Action) {
    const first = lines.length;
    const offset = state.events.length;
    const sample = state.bloodTest.targetId;
    step(state, action);
    actions.push(action);
    const events = state.events.slice(offset);
    const turn = state.turn;
    if (action.type === 'WAIT') lines.push({ turn, category: 'Station', message: 'Waiting.' });
    if (action.type === 'OBSERVE' && !events.some(e => e.type === 'OBSERVE')) {
      lines.push({ turn, category: 'Evidence', subject: action.targetId,
        message: `${state.crew[action.targetId].name} / Observation inconclusive.` });
    }
    // Only approved public event types enter the log, dossiers and report.
    // Never index by actor. Sabotage events carry a private actor ID.
    for (const event of events) {
      const category = categories[event.type];
      if (!category) continue;
      const subject = event.targetId;
      let message = event.message;
      if (event.type === 'DEATH') {
        message = subject ? state.crew[subject].name + ' died.' : 'Death reported.';
      }
      if (event.type === 'BLOOD_TEST_RESULT' && subject && message.startsWith('NEGATIVE')) {
        negatives.set(subject, turn);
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
  return { state, selection, advance, lines, notes, negatives, tape, get lastSample() { return lastSample; } };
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
    if (state.ended) throw Error();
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
  return watch;
}
