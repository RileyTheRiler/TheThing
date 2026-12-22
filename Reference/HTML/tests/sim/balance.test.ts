import { describe, expect, it } from 'vitest';
import {
  chooseCautiousStep,
  chooseRandomBotAction,
  createGame,
  CREW_IDS,
  DARK_BONUS,
  DARK_BONUS_VS_PLAYER,
  getAvailableActions,
  getPlayerView,
  getRoomCenter,
  runBotGame,
  SeededRng,
  step,
  type RoomId,
  type SimState,
} from '../../src/sim';

/** MacReady in `room` with `company`; everyone else far away in the kennel corridor. */
function staged(room: RoomId, company: string[]): SimState {
  const state = createGame(31, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.pos = id === 'macready' || company.includes(id) ? getRoomCenter(room) : { x: 2, y: 17 };
  }
  state.turn = 10;
  return state;
}

describe('Milestone 9 balance rules', () => {
  it('MacReady\'s flares blunt the blackout bonus against him only', () => {
    expect(DARK_BONUS).toBe(2);
    expect(DARK_BONUS_VS_PLAYER).toBe(1);
  });
});

describe('Random bot (skill floor)', () => {
  it('only ever picks an action listed for the current view', () => {
    const state = createGame(4);
    const rng = new SeededRng(99);
    while (!state.ended && state.turn < 60) {
      const view = getPlayerView(state);
      const legal = getAvailableActions(view).map((o) => JSON.stringify(o.action));
      const action = chooseRandomBotAction(view, rng);
      expect(legal).toContain(JSON.stringify(action));
      step(state, action);
    }
  });

  it('is deterministic per seed and differs across seeds', () => {
    expect(runBotGame(5, {}, { random: true })).toEqual(runBotGame(5, {}, { random: true }));
    const outcomes = new Set([1, 2, 3, 4, 5, 6].map((s) => JSON.stringify(runBotGame(s, {}, { random: true }))));
    expect(outcomes.size).toBeGreaterThan(1);
  });
});

describe('Cautious bot (buddy system)', () => {
  it('leaves a dark room it shares only with uncleared crew', () => {
    const state = staged('lab', ['garry']);
    state.powerOn = false;
    const step_ = chooseCautiousStep(getPlayerView(state));
    expect(step_?.type).toBe('MOVE');
  });

  it('stays put with the lights on, with a cleared buddy, in a crowd, or mid-test', () => {
    const lit = staged('lab', ['garry']);
    expect(chooseCautiousStep(getPlayerView(lit))).toBeNull();

    const buddy = staged('lab', ['garry', 'childs']);
    buddy.powerOn = false;
    buddy.perception.bloodResults.childs = { turn: 8, verdict: 'HUMAN' };
    expect(chooseCautiousStep(getPlayerView(buddy))).toBeNull();

    const crowd = staged('lab', ['garry', 'childs', 'blair']);
    crowd.powerOn = false;
    expect(chooseCautiousStep(getPlayerView(crowd))).toBeNull();

    const testing = staged('lab', ['garry']);
    testing.powerOn = false;
    testing.bloodTest.phase = 'HEATING';
    testing.bloodTest.targetId = 'garry';
    expect(chooseCautiousStep(getPlayerView(testing))).toBeNull();
  });
});
