import { describe, expect, it } from 'vitest';
import {
  checkEndCondition,
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  getAvailableActions,
  getEndgameReport,
  getPlayerView,
  getRoomCenter,
  deserializeState,
  MAX_STORM_DELAY,
  RESCUE_DELAY,
  rescueArrivalDetail,
  rescueArrivalOutcome,
  rescueCallDeadline,
  serializeState,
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
    // Room for the flight and for one full blizzard on the arrival turn.
    expect(deadline).toBe(60 - RESCUE_DELAY - MAX_STORM_DELAY);

    state.turn = deadline - 1; // the next step is turn `deadline`: still allowed
    expect(getAvailableActions(getPlayerView(state)).some((o) => o.action.type === 'CALL_RESCUE')).toBe(true);
    const ok = structuredClone(state);
    step(ok, { type: 'CALL_RESCUE' });
    expect(ok.station.rescueEta).toBe(60 - MAX_STORM_DELAY);

    state.turn = deadline; // the next step is past the deadline
    expect(getAvailableActions(getPlayerView(state)).some((o) => o.action.type === 'CALL_RESCUE')).toBe(false);
    step(state, { type: 'CALL_RESCUE' });
    expect(state.station.rescueEta).toBeNull();
    expect(getPlayerView(state).log.at(-1)?.message).toContain('before the watch ends');
  });

  it('even an endless blizzard cannot hold the helicopter past the end of the watch (PR #299 cap)', () => {
    const state = station(['norris'], 'radio_room', 60);
    tie(state, 'norris');
    step(state, { type: 'CALL_RESCUE' });
    expect(state.station.rescueEta).toBe(state.turn + RESCUE_DELAY);
    state.station.stormActive = true; // a storm that never blows out (real storms last <= 9 turns)
    waitUntilEnded(state);
    // Held to the last turn of the watch, then the cap lands it: no TURN_LIMIT stall.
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

describe('Blizzard on the arrival turn (full step() integration)', () => {
  /** A rescue inbound into weather we control; `clearsOn` is the turn the storm blows out. */
  function stormy(eta: number, opts: { turn?: number; clearsOn?: number; storm?: boolean; things?: CrewId[]; tied?: boolean } = {}): SimState {
    const state = station(opts.things ?? ['norris']);
    if (opts.tied ?? true) tie(state, ...(opts.things ?? ['norris']));
    state.turn = opts.turn ?? 5;
    state.station.stormActive = opts.storm ?? true;
    state.station.stormChangeTurn = opts.clearsOn ?? 12;
    state.station.rescueEta = eta;
    return state;
  }

  /** Steps WAIT to the end, checking the landing invariants every turn. */
  function playToLanding(state: SimState): number[] {
    const etas: number[] = [];
    let guard = 0;
    while (!state.ended) {
      if (guard++ > 200) throw new Error('never landed');
      step(state, { type: 'WAIT' });
      const view = getPlayerView(state);
      expect(view.station.rescueEta).toBe(state.station.rescueEta); // view stays in sync
      expect(view.station.stormActive).toBe(state.station.stormActive);
      if (!state.ended) {
        // While inbound, the ETA always names a future turn, never past the watch.
        expect(state.station.rescueEta!).toBeGreaterThan(state.turn);
        expect(state.station.rescueEta!).toBeLessThanOrEqual(state.maxTurns);
        etas.push(state.station.rescueEta!);
      }
    }
    if (state.endDetail) expect(state.station.stormActive).toBe(false); // never lands in a blizzard
    return etas;
  }

  it('reported repro: seed 1982, turn 5, blizzard until 12, rescue due turn 6 -> WAIT grounds it', () => {
    const state = createGame(1982);
    state.turn = 5;
    state.station.stormActive = true;
    state.station.stormChangeTurn = 12;
    state.station.rescueEta = 6;
    step(state, { type: 'WAIT' });
    expect(state.turn).toBe(6);
    expect(state.station.stormActive).toBe(true);
    expect(state.ended).toBe(false);
    expect(state.endDetail).toBeNull();
    expect(state.station.rescueEta).toBe(7);
    expect(getPlayerView(state).station.rescueEta).toBe(7);
  });

  it('1. storm with rescue due next turn: grounded until the storm clears, then lands', () => {
    const state = stormy(6);
    const etas = playToLanding(state);
    expect(etas).toEqual([7, 8, 9, 10, 11, 12]); // one-turn delays on turns 6..11
    expect(state.turn).toBe(12); // the blizzard blows out on turn 12: lands that turn
    expect(state.endDetail).toBe('RESCUED');
  });

  it('2. storm with rescue due in two turns: slips a turn while the storm blows the turn before (7 -> 8)', () => {
    const state = stormy(7);
    step(state, { type: 'WAIT' }); // turn 6: still storming, due next turn -> slips
    expect(state.turn).toBe(6);
    expect(state.ended).toBe(false);
    expect(state.station.rescueEta).toBe(8);
    expect(getPlayerView(state).station.rescueEta).toBe(8);
    const etas = playToLanding(state);
    expect(etas).toEqual([9, 10, 11, 12, 13, 13]); // turns 7..11 slip; turn 12 is clear and not yet due
    // The storm blows out on turn 12; the slipped ETA (13) is the landing turn.
    expect(state.turn).toBe(13);
  });

  it('3. many consecutive storm turns: exactly one delay per turn, never a double delay', () => {
    const state = stormy(6, { clearsOn: 20 });
    const etas = playToLanding(state);
    etas.forEach((eta, i) => expect(eta).toBe(7 + i));
    expect(state.turn).toBe(20);
  });

  it('4. a blizzard beginning on the arrival turn grounds the helicopter', () => {
    const state = stormy(10, { storm: false, clearsOn: 10 }); // next weather change: storm starts on turn 10
    playToLanding(state);
    expect(state.turn).toBeGreaterThan(10);
    // It lands on the turn that storm blows out, as the seeded schedule says.
    const landed = state.turn;
    const replay = stormy(10, { storm: false, clearsOn: 10 });
    while (replay.turn < 10) step(replay, { type: 'WAIT' });
    expect(replay.station.stormActive).toBe(true);
    expect(replay.station.stormChangeTurn).toBe(landed);
  });

  it('5. a blizzard clearing around the arrival turn', () => {
    // Clears two turns early (blowing only on turn 6): never within a turn of arrival, on time.
    const early = stormy(8, { clearsOn: 7 });
    playToLanding(early);
    expect(early.turn).toBe(8);
    // Still blowing the turn before arrival (turn 7), clears on the arrival turn: slips one turn.
    const onTime = stormy(8, { clearsOn: 8 });
    playToLanding(onTime);
    expect(onTime.turn).toBe(9);
    // Blowing on the arrival turn too, clears the turn after: lands the turn after that.
    const late = stormy(8, { clearsOn: 9 });
    playToLanding(late);
    expect(late.turn).toBe(10);
  });

  it('6–7. clear weather: lands on its ETA, clean or contaminated', () => {
    const clean = stormy(9, { storm: false, clearsOn: 10_000 });
    playToLanding(clean);
    expect([clean.turn, clean.endReason, clean.endDetail]).toEqual([9, 'HUMANS_WIN', 'RESCUED']);
    const dirty = stormy(9, { storm: false, clearsOn: 10_000, things: ['norris', 'palmer'], tied: false });
    tie(dirty, 'norris');
    playToLanding(dirty);
    expect([dirty.turn, dirty.endReason, dirty.endDetail]).toEqual([9, 'THINGS_WIN', 'RESCUE_CONTAMINATED']);
  });

  it('8. MacReady dying or assimilated first still takes priority, storm or no storm', () => {
    for (const storm of [false, true]) {
      const dead = stormy(6, { storm, clearsOn: storm ? 6 : 10_000 }); // lands on turn 6 either way
      dead.crew.macready.hp = 0;
      dead.crew.macready.alive = false;
      step(dead, { type: 'WAIT' });
      expect([dead.endReason, dead.endDetail]).toEqual(['MACREADY_DEAD', null]);

      const taken = stormy(6, { storm, clearsOn: storm ? 6 : 10_000 });
      taken.crew.macready.infected = true;
      step(taken, { type: 'WAIT' });
      expect([taken.endReason, taken.endDetail]).toEqual(['MACREADY_ASSIMILATED', null]);
    }
  });

  it('9. save/load mid-delay round-trips and lands on the same turn with the same ending', () => {
    const state = stormy(6, { things: ['norris', 'palmer'], tied: false });
    tie(state, 'norris');
    step(state, { type: 'WAIT' });
    step(state, { type: 'WAIT' });
    expect(state.station.rescueEta).toBe(8); // turn 7, ETA slipped twice
    const json = serializeState(state);
    const loaded = deserializeState(json);
    expect(loaded).toEqual(state);
    playToLanding(state);
    playToLanding(loaded);
    expect(serializeState(loaded)).toBe(serializeState(state));
    expect([loaded.turn, loaded.endDetail]).toEqual([12, 'RESCUE_CONTAMINATED']);
  });

  it('10. replays deterministically through a delayed rescue', () => {
    const run = (): string => {
      const s = createGame(1982);
      s.turn = 5;
      s.station.stormActive = true;
      s.station.stormChangeTurn = 12;
      s.station.rescueEta = 6;
      for (let i = 0; i < 12 && !s.ended; i++) step(s, { type: 'WAIT' });
      return serializeState(s);
    };
    expect(run()).toBe(run());
  });

  it('a rescue called on the deadline into a full-length blizzard still lands by the end of the watch', () => {
    const state = station(['norris'], 'radio_room', 60);
    tie(state, 'norris');
    state.turn = rescueCallDeadline(60) - 1;
    step(state, { type: 'CALL_RESCUE' });
    const eta = state.station.rescueEta!;
    expect(eta).toBe(60 - MAX_STORM_DELAY);
    // A maximum-length blizzard that starts on the arrival turn and clears on turn 60.
    state.station.stormChangeTurn = eta;
    while (state.turn < eta - 1) step(state, { type: 'WAIT' });
    state.station.stormChangeTurn = eta; // storm starts on the arrival turn...
    step(state, { type: 'WAIT' });
    expect(state.station.stormActive).toBe(true);
    state.station.stormChangeTurn = eta + MAX_STORM_DELAY; // ...and lasts the longest a storm can
    playToLanding(state);
    expect([state.turn, state.endReason, state.endDetail]).toEqual([60, 'HUMANS_WIN', 'RESCUED']);
  });

  it('a full-length blizzard starting the turn before arrival also clears in time', () => {
    const state = station(['norris'], 'radio_room', 60);
    tie(state, 'norris');
    state.turn = rescueCallDeadline(60) - 1;
    step(state, { type: 'CALL_RESCUE' });
    const eta = state.station.rescueEta!;
    state.station.stormChangeTurn = eta - 1; // storm starts the turn before arrival...
    while (state.turn < eta - 1) step(state, { type: 'WAIT' });
    expect(state.station.stormActive).toBe(true);
    state.station.stormChangeTurn = eta - 1 + MAX_STORM_DELAY; // ...and lasts 9 turns
    playToLanding(state);
    expect(state.turn).toBeLessThanOrEqual(60);
    expect([state.endReason, state.endDetail]).toEqual(['HUMANS_WIN', 'RESCUED']);
  });

  it('in real seeded games with the rescue bot, the helicopter never lands in a blizzard or stalls', () => {
    let landings = 0;
    for (const adversary of ['classic', 'adaptive'] as const) {
      for (let seed = 1; seed <= 300; seed++) {
        const s = createGame(seed, { adversary });
        while (!s.ended) {
          step(s, chooseFairBotAction(getPlayerView(s), { social: true, rescue: true }));
          if (!s.ended && s.station.rescueEta !== null) {
            expect(s.station.rescueEta).toBeGreaterThan(s.turn);
            expect(s.station.rescueEta).toBeLessThanOrEqual(s.maxTurns);
          }
        }
        expect(s.endReason).not.toBe('TURN_LIMIT');
        if (s.endDetail) {
          landings += 1;
          expect(s.station.stormActive).toBe(false);
        }
      }
    }
    expect(landings).toBeGreaterThan(0);
  });
});
