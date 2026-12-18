import { describe, expect, it } from 'vitest';
import {
  checkEndCondition,
  createGame,
  CREW_IDS,
  getAvailableActions,
  getEndgameReport,
  getPlayerView,
  getRoomCenter,
  RESCUE_DELAY,
  rescueArrivalDetail,
  rescueArrivalOutcome,
  rescueCallDeadline,
  step,
  type CrewId,
  type RoomId,
  type SimState,
} from '../../src/sim';

/**
 * Milestone 7 — rescue timing and outcomes, including contamination: the helicopter
 * judges the ground truth (loose Things), never what MacReady believes.
 */

const FAR = { x: 2, y: 17 }; // Kennel corner, out of MacReady's sight from the radio room

function station(things: CrewId[], room: RoomId = 'radio_room', maxTurns = 120): SimState {
  const state = createGame(1982, { maxTurns });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.pos = id === 'macready' ? getRoomCenter(room) : { ...FAR };
    m.infected = things.includes(id);
    m.infectedOnTurn = m.infected ? 0 : null;
    m.exposed = false;
  }
  // Calm skies unless a test raises a storm.
  state.station.stormActive = false;
  state.station.stormChangeTurn = 10_000;
  return state;
}

const tie = (state: SimState, ...ids: CrewId[]): void => {
  for (const id of ids) state.social.restrained[id] = state.turn;
};

function waitUntilEnded(state: SimState): void {
  let guard = 0;
  while (!state.ended) {
    if (guard++ > 200) throw new Error('rescue never landed');
    step(state, { type: 'WAIT' });
  }
}

describe('Rescue timing', () => {
  it('lands exactly RESCUE_DELAY turns after the call in calm weather', () => {
    const state = station(['norris']);
    tie(state, 'norris');
    step(state, { type: 'CALL_RESCUE' });
    const callTurn = state.turn;
    expect(state.station.rescueEta).toBe(callTurn + RESCUE_DELAY);
    expect(getPlayerView(state).station.rescueEta).toBe(callTurn + RESCUE_DELAY);

    for (let t = 1; t < RESCUE_DELAY; t++) step(state, { type: 'WAIT' });
    expect(state.ended).toBe(false);
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    expect(state.turn).toBe(callTurn + RESCUE_DELAY);
    expect(state.endReason).toBe('HUMANS_WIN');
    expect(state.endDetail).toBe('RESCUED');
  });

  it('a second call changes nothing once a helicopter is inbound', () => {
    const state = station(['norris']);
    step(state, { type: 'CALL_RESCUE' });
    const eta = state.station.rescueEta;
    step(state, { type: 'CALL_RESCUE' });
    expect(state.station.rescueEta).toBe(eta);
  });

  it('McMurdo refuses a call that could not land before the watch ends', () => {
    const state = station(['norris'], 'radio_room', 60);
    step(state, { type: 'WAIT' }); // read the radio gauge
    const deadline = rescueCallDeadline(60);
    expect(deadline).toBe(60 - RESCUE_DELAY);

    state.turn = deadline - 1; // the next step is turn `deadline`: still allowed
    expect(getAvailableActions(getPlayerView(state)).some((o) => o.action.type === 'CALL_RESCUE')).toBe(true);
    const ok = structuredClone(state);
    step(ok, { type: 'CALL_RESCUE' });
    expect(ok.station.rescueEta).toBe(60);

    state.turn = deadline; // the next step is past the deadline
    expect(getAvailableActions(getPlayerView(state)).some((o) => o.action.type === 'CALL_RESCUE')).toBe(false);
    step(state, { type: 'CALL_RESCUE' });
    expect(state.station.rescueEta).toBeNull();
    expect(getPlayerView(state).log.at(-1)?.message).toContain('before the watch ends');
  });

  it('a blizzard holds the helicopter off turn by turn, but never past the end of the watch', () => {
    const state = station(['norris'], 'radio_room', 60);
    tie(state, 'norris');
    step(state, { type: 'CALL_RESCUE' });
    expect(state.station.rescueEta).toBe(state.turn + RESCUE_DELAY);
    state.station.stormActive = true; // a storm that never blows out
    waitUntilEnded(state);
    // Held to the last turn of the watch, then it lands: no TURN_LIMIT stall.
    expect(state.turn).toBe(60);
    expect(state.endReason).toBe('HUMANS_WIN');
    expect(state.endDetail).toBe('RESCUED');
  });

  it('a radio smashed after the call does not recall the helicopter', () => {
    const state = station(['norris']);
    tie(state, 'norris');
    step(state, { type: 'CALL_RESCUE' });
    state.station.radio = 'SABOTAGED';
    waitUntilEnded(state);
    expect(state.endDetail).toBe('RESCUED');
  });
});

describe('Rescue outcomes and contamination', () => {
  /** Puts the helicopter on the pad next turn and returns the finished state. */
  function land(state: SimState): SimState {
    state.station.rescueEta = state.turn + 1;
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    return state;
  }

  it('every surviving Thing tied up: RESCUED, even with tied-up humans and dead Things', () => {
    const state = station(['norris', 'palmer', 'blair']);
    tie(state, 'norris', 'palmer', 'garry'); // garry is an innocent who was tied up anyway
    state.crew.blair.alive = false;
    state.crew.blair.hp = 0;
    land(state);
    expect(state.endReason).toBe('HUMANS_WIN');
    expect(state.endDetail).toBe('RESCUED');
  });

  it('one Thing still loose: RESCUE_CONTAMINATED, a loss', () => {
    const state = station(['norris', 'palmer']);
    tie(state, 'norris');
    land(state);
    expect(state.endReason).toBe('THINGS_WIN');
    expect(state.endDetail).toBe('RESCUE_CONTAMINATED');
    const report = getEndgameReport(state);
    expect(report.outcome).toBe('DEFEAT');
    expect(report.headline).toContain('only looks like a man');
  });

  it('only a Thing assimilated before landing counts; tying the wrong crew member contaminates', () => {
    const state = station(['norris']);
    tie(state, 'garry');
    land(state);
    expect(state.endDetail).toBe('RESCUE_CONTAMINATED');
  });

  it('contamination is judged on ground truth MacReady never saw', () => {
    const state = station(['norris']);
    // MacReady believes norris is clean: a (stale) HUMAN verdict and nothing seen since.
    state.perception.bloodResults.norris = { turn: 0, verdict: 'HUMAN' };
    const before = getPlayerView(state);
    expect(before.crew.find((c) => c.id === 'norris')!.inSight).toBe(false);
    expect(JSON.stringify(before)).not.toContain('"infected"');
    land(state);
    expect(state.endDetail).toBe('RESCUE_CONTAMINATED');
    expect(getPlayerView(state).endDetail).toBe('RESCUE_CONTAMINATED');
  });

  it('killing the last Thing on landing turn is a plain win, not a rescue', () => {
    const state = station(['norris']);
    state.crew.norris.alive = false;
    state.crew.norris.hp = 0;
    land(state);
    expect(state.endReason).toBe('HUMANS_WIN');
    expect(state.endDetail).toBeNull();
  });

  it('the RESCUED report adds the airlift bonus and its own headline', () => {
    const rescued = station(['norris']);
    tie(rescued, 'norris');
    land(rescued);
    const report = getEndgameReport(rescued);
    expect(report.outcome).toBe('VICTORY');
    expect(report.endDetail).toBe('RESCUED');
    expect(report.headline).toContain('helicopter lands');

    const plain = station(['norris']);
    tie(plain, 'norris');
    plain.crew.norris.alive = false;
    plain.crew.norris.hp = 0;
    step(plain, { type: 'WAIT' });
    expect(plain.endDetail).toBeNull();
    // Same turn, same survivors; the rescue is worth more than a plain clean-up.
    expect(report.score).toBeGreaterThan(getEndgameReport(plain).score);
  });
});

describe('End checks are pure; details only reach the view after the game ends', () => {
  it('checkEndCondition and the rescue helpers never mutate the state', () => {
    const state = station(['norris']);
    state.station.rescueEta = state.turn; // landing "now"
    const snapshot = structuredClone(state);
    expect(checkEndCondition(state)).toBe('THINGS_WIN');
    expect(rescueArrivalOutcome(state)).toBe('THINGS_WIN');
    expect(rescueArrivalDetail(state)).toBe('RESCUE_CONTAMINATED');
    expect(state).toEqual(snapshot);
    expect(state.endDetail).toBeNull();
    expect(getPlayerView(state).endDetail).toBeNull();
  });

  it('the view carries endDetail = null until the game is over', () => {
    const state = station(['norris']);
    tie(state, 'norris');
    step(state, { type: 'CALL_RESCUE' });
    while (!state.ended) {
      expect(getPlayerView(state).endDetail).toBeNull();
      expect(() => getEndgameReport(state)).toThrow('has not ended');
      step(state, { type: 'WAIT' });
    }
    expect(getPlayerView(state).endDetail).toBe('RESCUED');
  });
});
