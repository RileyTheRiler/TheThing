import { describe, expect, it } from 'vitest';
import {
  createGame,
  CREW_IDS,
  deserializeState,
  getPlayerView,
  getRoomCenter,
  inSameRoomOrAdjacent,
  ROOMS,
  serializeState,
  step,
  WIRE_COOL_RATE,
  WIRE_READY_TEMP,
  type Action,
  type CrewId,
  type SimState,
} from '../../src/sim';

/**
 * A blood-test action that bloodTest.ts rejects must not spend the turn on the
 * wire: it is an idle turn, so the wire cools and the walk-away cancel runs exactly
 * as on WAIT. Accepted START / HEAT / APPLY keep the wire hot as before.
 */

const clone = (s: SimState): SimState => deserializeState(serializeState(s));

/** The whole saved game after one step (events and RNG included). */
function after(state: SimState, action: Action): string {
  const c = clone(state);
  step(c, action);
  return serializeState(c);
}

function bloodTestAfter(state: SimState, action: Action) {
  const c = clone(state);
  step(c, action);
  return c.bloodTest;
}

/** Seed 1982: MacReady starts Garry's test (wire 15°C), heats once → 58°C, turn 2. */
function seed1982Heated(): SimState {
  const state = createGame(1982);
  step(state, { type: 'BLOOD_TEST_START', targetId: 'garry' });
  step(state, { type: 'BLOOD_TEST_HEAT' });
  return state;
}

function farCrew(state: SimState): CrewId {
  const id = CREW_IDS.find(
    (c) => !state.crew[c].isPlayer && state.crew[c].alive && !inSameRoomOrAdjacent(state.crew.macready.pos, state.crew[c].pos),
  );
  if (!id) throw new Error('fixture: nobody out of reach');
  return id;
}

/** Actions bloodTest.ts rejects while Garry's wire is HEATING and Garry is in reach. */
function rejectedWhileHeating(state: SimState): Action[] {
  return [
    { type: 'BLOOD_TEST_APPLY' }, // wire not READY
    { type: 'BLOOD_TEST_START', targetId: 'macready' }, // cannot test yourself
    { type: 'BLOOD_TEST_START', targetId: farCrew(state) }, // nobody to draw blood from
  ];
}

describe('Rejected blood-test actions cool the wire like WAIT (seed 1982 repro)', () => {
  it('reproduces the reported fixture: Garry HEATING at 58°C on turn 2; WAIT cools to 48°C', () => {
    const state = seed1982Heated();
    expect(state.turn).toBe(2);
    expect(state.bloodTest).toMatchObject({ phase: 'HEATING', targetId: 'garry', wireTemp: 58 });
    expect(bloodTestAfter(state, { type: 'WAIT' })).toMatchObject({ phase: 'HEATING', targetId: 'garry', wireTemp: 48 });
    expect(58 - WIRE_COOL_RATE).toBe(48);
  });

  it('a rejected BLOOD_TEST_APPLY cools 58 → 48', () => {
    const state = seed1982Heated();
    expect(bloodTestAfter(state, { type: 'BLOOD_TEST_APPLY' })).toEqual({
      phase: 'HEATING',
      targetId: 'garry',
      wireTemp: 48,
      startedTurn: 1,
    });
  });

  it('an invalid BLOOD_TEST_START targeting macready cools 58 → 48 and keeps Garry as the subject', () => {
    const state = seed1982Heated();
    expect(bloodTestAfter(state, { type: 'BLOOD_TEST_START', targetId: 'macready' })).toEqual({
      phase: 'HEATING',
      targetId: 'garry',
      wireTemp: 48,
      startedTurn: 1,
    });
  });

  it('every rejected blood-test action leaves the whole game exactly as WAIT would (RNG, NPCs, events)', () => {
    const state = seed1982Heated();
    const waited = after(state, { type: 'WAIT' });
    for (const action of rejectedWhileHeating(state)) {
      expect(after(state, action), JSON.stringify(action)).toBe(waited);
    }
  });

  it('PlayerView shows the cooled wire after a rejected action, the same as after WAIT', () => {
    const state = seed1982Heated();
    const waited = clone(state);
    step(waited, { type: 'WAIT' });
    for (const action of rejectedWhileHeating(state)) {
      const c = clone(state);
      step(c, action);
      expect(getPlayerView(c).bloodTest).toEqual(getPlayerView(waited).bloodTest);
      expect(getPlayerView(c).bloodTest.wireTemp).toBe(48);
    }
  });
});

describe('Rejected blood-test actions run the walk-away cancel like WAIT', () => {
  /** Garry's test is live, but MacReady has stepped out of reach of Garry. */
  function walkedAway(): SimState {
    const state = seed1982Heated();
    const room = ROOMS.map((r) => getRoomCenter(r.id))
      .find((p) => !inSameRoomOrAdjacent(p, state.crew.garry.pos));
    if (!room) throw new Error('fixture: no room out of reach');
    state.crew.macready.pos = { ...room };
    state.crew.macready.inVent = false;
    return state;
  }

  it('WAIT cancels the test; so do a rejected APPLY and an invalid START', () => {
    const state = walkedAway();
    const waited = after(state, { type: 'WAIT' });
    expect(bloodTestAfter(state, { type: 'WAIT' }).phase).toBe('IDLE');
    const actions: Action[] = [
      { type: 'BLOOD_TEST_APPLY' },
      { type: 'BLOOD_TEST_START', targetId: 'macready' },
      { type: 'BLOOD_TEST_START', targetId: 'garry' }, // Garry is out of reach too
    ];
    for (const action of actions) {
      const bt = bloodTestAfter(state, action);
      expect(bt.phase, JSON.stringify(action)).toBe('IDLE');
      expect(bt.targetId).toBeNull();
      expect(after(state, action), JSON.stringify(action)).toBe(waited);
    }
  });

  it('a rejected START on a dead crew member also cools / cancels like WAIT', () => {
    const state = seed1982Heated();
    const victim = CREW_IDS.find((c) => c !== 'macready' && c !== 'garry')!;
    state.crew[victim].alive = false;
    state.crew[victim].hp = 0;
    expect(after(state, { type: 'BLOOD_TEST_START', targetId: victim })).toBe(after(state, { type: 'WAIT' }));
    expect(bloodTestAfter(state, { type: 'BLOOD_TEST_START', targetId: victim }).wireTemp).toBe(48);
  });
});

describe('A READY wire left idle by a rejected action drops back to HEATING', () => {
  it('rejected START at 95°C cools to 85°C and loses READY, like WAIT', () => {
    const state = seed1982Heated();
    state.bloodTest.wireTemp = 95;
    state.bloodTest.phase = 'READY';
    const waited = bloodTestAfter(state, { type: 'WAIT' });
    expect(waited).toMatchObject({ phase: 'HEATING', wireTemp: 85 });
    expect(bloodTestAfter(state, { type: 'BLOOD_TEST_START', targetId: 'macready' })).toEqual(waited);
    expect(after(state, { type: 'BLOOD_TEST_START', targetId: 'macready' })).toBe(after(state, { type: 'WAIT' }));
    expect(85).toBeLessThan(WIRE_READY_TEMP);
  });
});

describe('Accepted blood-test actions are unchanged', () => {
  it('a successful START sets a fresh, uncooled wire', () => {
    const state = createGame(1982);
    step(state, { type: 'BLOOD_TEST_START', targetId: 'garry' });
    expect(state.bloodTest).toEqual({ phase: 'HEATING', targetId: 'garry', wireTemp: 15, startedTurn: 1 });
  });

  it('a successful HEAT is not cooled the same turn (15 → 58)', () => {
    expect(seed1982Heated().bloodTest.wireTemp).toBe(58);
  });

  it('START on another reachable crew member while a test is live restarts the test, uncooled', () => {
    const state = seed1982Heated();
    const other = CREW_IDS.find(
      (c) => c !== 'macready' && c !== 'garry' && state.crew[c].alive && inSameRoomOrAdjacent(state.crew.macready.pos, state.crew[c].pos),
    );
    const subject = other ?? 'garry';
    const bt = bloodTestAfter(state, { type: 'BLOOD_TEST_START', targetId: subject });
    expect(bt.phase).toBe('HEATING');
    expect(bt.targetId).toBe(subject);
    expect(bt.startedTurn).toBe(3);
    expect(bt.wireTemp).toBeLessThanOrEqual(25); // a fresh wire, not 58 - 10
  });

  it('heat to READY then APPLY still delivers a verdict and resets the test', () => {
    const state = seed1982Heated();
    let guard = 0;
    while (state.bloodTest.phase !== 'READY' && guard++ < 5) step(state, { type: 'BLOOD_TEST_HEAT' });
    expect(state.bloodTest.phase).toBe('READY');
    const before = state.events.length;
    step(state, { type: 'BLOOD_TEST_APPLY' });
    expect(state.bloodTest.phase).toBe('IDLE');
    expect(state.events.slice(before).some((e) => e.type === 'BLOOD_TEST_RESULT' && e.targetId === 'garry')).toBe(true);
  });

  it('HEAT and APPLY with no test running stay no-ops, the same as WAIT', () => {
    const state = createGame(1982);
    const waited = after(state, { type: 'WAIT' });
    expect(after(state, { type: 'BLOOD_TEST_HEAT' })).toBe(waited);
    expect(after(state, { type: 'BLOOD_TEST_APPLY' })).toBe(waited);
  });
});

describe('Determinism and saves', () => {
  it('a rejected action after a save/load round trip cools to 48 and replays identically', () => {
    const live = seed1982Heated();
    const loaded = deserializeState(serializeState(live));
    const script: Action[] = [
      { type: 'BLOOD_TEST_APPLY' },
      { type: 'BLOOD_TEST_START', targetId: 'macready' },
      { type: 'BLOOD_TEST_HEAT' },
      { type: 'WAIT' },
    ];
    for (const action of script) {
      step(live, action);
      step(loaded, action);
    }
    expect(serializeState(loaded)).toBe(serializeState(live));

    const fresh = seed1982Heated();
    step(fresh, { type: 'BLOOD_TEST_APPLY' });
    const reloaded = deserializeState(serializeState(fresh));
    expect(reloaded.bloodTest.wireTemp).toBe(48);
    expect(serializeState(reloaded)).toBe(serializeState(fresh));
  });

  it('across seeded games, any rejected BLOOD_TEST_* during a live test is indistinguishable from WAIT', () => {
    let checked = 0;
    for (const seed of [1, 4, 9, 23, 77, 1982]) {
      const state = createGame(seed);
      const subject = CREW_IDS.find(
        (c) => c !== 'macready' && inSameRoomOrAdjacent(state.crew.macready.pos, state.crew[c].pos),
      );
      if (!subject) continue;
      step(state, { type: 'BLOOD_TEST_START', targetId: subject });
      for (let t = 0; t < 6 && !state.ended && state.bloodTest.phase !== 'IDLE'; t++) {
        const waited = after(state, { type: 'WAIT' });
        const candidates: Action[] = [{ type: 'BLOOD_TEST_APPLY' }, ...CREW_IDS.map((targetId) => ({ type: 'BLOOD_TEST_START' as const, targetId }))];
        for (const action of candidates) {
          const c = clone(state);
          step(c, action);
          const accepted = c.events.some((e) => e.turn === c.turn && e.actorId === 'macready' && e.type.startsWith('BLOOD_TEST'));
          if (accepted) continue;
          expect(serializeState(c), `seed ${seed} turn ${state.turn + 1} ${JSON.stringify(action)}`).toBe(waited);
          checked += 1;
        }
        step(state, { type: 'WAIT' });
      }
    }
    expect(checked).toBeGreaterThan(20);
  });
});
