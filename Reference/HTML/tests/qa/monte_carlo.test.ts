import { expect, it } from 'vitest';
import {
  chooseFairBotStep, createGame, deserializeState, DIFFICULTY_PRESETS, getAvailableActions, getDoorActions,
  getPlayerView, SeededRng, serializeState, step,
  type Direction, type PlayerAction, type PlayerView,
} from '../../src/sim';

const reverse: Record<Direction, Direction> = { N: 'S', E: 'W', S: 'N', W: 'E' };

function choicesAt(view: PlayerView, seed: number) {
  const choices = [...getAvailableActions(view), ...getDoorActions(view)].map(o => o.action);
  // WAIT is always offered. It must never hide a dead end.
  if (!choices.some(a => a.type !== 'WAIT')) throw new Error(`No way out at seed ${seed}, turn ${view.turn}`);
  return choices;
}

// Keep the input stream independent of the watch, even across a save and resume.
// Only the driver below owns the game. The bot sees exactly the public choices.
function distractedPlayer(seed: number) {
  const rng = new SeededRng(seed ^ 0x64524157);
  let waiting = 0;
  return (view: PlayerView, last?: PlayerAction): PlayerAction => {
    const choices = choicesAt(view, seed);
    if (!waiting && rng.nextInt(1, 8) === 1) waiting = rng.nextInt(2, 4);
    if (waiting) {
      waiting--;
      const wait = choices.find(a => a.type === 'WAIT');
      if (!wait) throw new Error(`Lost Wait at seed ${seed}, turn ${view.turn}`);
      return wait;
    }
    if (last?.type === 'MOVE' && rng.nextFloat() < 0.5) {
      const back = choices.find(a => a.type === 'MOVE' && a.dir === reverse[last.dir]);
      if (back) return back;
    }
    // Start a test and wander off, even when the wire is ready.
    if (view.bloodTest.phase !== 'IDLE' && rng.nextFloat() < 0.5) {
      const exits = choices.filter(a => a.type === 'MOVE' || a.type === 'VENT_MOVE');
      if (exits.length) return rng.pick(exits);
    }
    return rng.pick(choices);
  };
}

// Fork at the halfway mark, without looking ahead at the outcome. The player
// returns to the investigation from this exact save while the original keeps wandering.
function refocus(save: string, seed: number, before: PlayerView) {
  const state = deserializeState(save);
  if (JSON.stringify(getPlayerView(state)) !== JSON.stringify(before)) throw new Error(`Resume drift on seed ${seed}`);
  let turn = before.turn;
  while (!state.ended) {
    const view = getPlayerView(state);
    const action = chooseFairBotStep(view, { social: true, rescue: true });
    if (!choicesAt(view, seed).some(a => JSON.stringify(a) === JSON.stringify(action))) {
      throw new Error(`Missing ${action.type} at seed ${seed}, turn ${turn}`);
    }
    step(state, action);
    turn++;
    if (state.turn !== turn || turn > before.maxTurns) throw new Error(`Stuck on resume at seed ${seed}, turn ${turn}`);
  }
  const outcome = getPlayerView(state).endReason;
  if (!outcome || outcome === 'TURN_LIMIT') throw new Error(`Unresolved after resuming seed ${seed}`);
  return outcome;
}

function play(seed: number) {
  const preset = (['easy', 'normal', 'hard'] as const)[seed % 3]!;
  let state = createGame(seed, DIFFICULTY_PRESETS[preset]);
  const choose = distractedPlayer(seed);
  const route: PlayerAction[] = [];
  let recovered = null;
  let backtracks = 0, waitPairs = 0, interruptions = 0, reopens = 0;
  while (!state.ended) {
    const view = getPlayerView(state);
    const where = `seed ${seed}, ${preset}, turn ${view.turn}`;
    if (route.length >= view.maxTurns || route.length !== view.turn) throw new Error(`Stuck or reset at ${where}`);
    if (view.turn === seed % 7) {
      // Idling on a page must be free. WAIT below is an actual command.
      const saved = serializeState(state);
      getAvailableActions(getPlayerView(state));
      if (serializeState(state) !== saved) throw new Error(`Reading changed the watch at ${where}`);
      state = deserializeState(saved);
      if (JSON.stringify(getPlayerView(state)) !== JSON.stringify(view)) throw new Error(`Resume drift at ${where}`);
      reopens++;
    }
    if (view.turn === Math.floor(view.maxTurns / 2)) recovered = refocus(serializeState(state), seed, view);
    const last = route.at(-1);
    const action = choose(view, last);
    if (action.type === 'MOVE' && last?.type === 'MOVE' && action.dir === reverse[last.dir]) backtracks++;
    if (action.type === 'WAIT' && last?.type === 'WAIT') waitPairs++;
    if (view.bloodTest.phase !== 'IDLE' && (action.type === 'MOVE' || action.type === 'VENT_MOVE')) interruptions++;
    step(state, action);
    route.push(action);
    if (state.turn !== route.length) throw new Error(`No progress at ${where} after ${action.type}`);
  }
  const result = getPlayerView(state);
  if (!result.endReason) throw new Error(`Missing ending on ${preset} seed ${seed}`);
  return { route, outcome: result.endReason, recovered, backtracks, waitPairs, interruptions, reopens };
}

it('Monte Carlo / distracted player can resume and refocus across 768 watches', () => {
  const totals = { turns: 0, backtracks: 0, waitPairs: 0, interruptions: 0, reopens: 0, forks: 0 };
  const timeouts: number[] = [];
  for (let seed = 1; seed <= 768; seed++) {
    const run = play(seed);
    if (seed <= 3) expect(play(seed)).toEqual(run);
    if (run.recovered) totals.forks++;
    if (run.outcome === 'TURN_LIMIT') {
      timeouts.push(seed);
      expect(run.recovered, `seed ${seed} must resolve on the resumed path`).toBeTruthy();
    }
    totals.turns += run.route.length;
    totals.backtracks += run.backtracks;
    totals.waitPairs += run.waitPairs;
    totals.interruptions += run.interruptions;
    totals.reopens += run.reopens;
  }
  // Pin the clock losses separately, like the win counts in the balance matrix.
  // Both must still have alternatives on every turn and a playable recovery path.
  console.log('Distracted player', totals, 'uninterrupted TURN_LIMIT seeds', timeouts);
  expect(timeouts).toEqual([187, 665]);
  expect(totals.forks).toBeGreaterThan(0);
  expect(totals.backtracks).toBeGreaterThan(768);
  expect(totals.waitPairs).toBeGreaterThan(768);
  expect(totals.interruptions).toBeGreaterThan(0);
  expect(totals.reopens).toBeGreaterThan(700);
}, 30_000);
