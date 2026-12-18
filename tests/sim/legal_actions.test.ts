import { describe, expect, it } from 'vitest';
import {
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  deserializeState,
  getAvailableActions,
  getPlayerView,
  getRoomCenter,
  serializeState,
  step,
  type Action,
  type BotOptions,
  type CrewId,
  type PlayerView,
  type SimConfig,
  type SimState,
} from '../../src/sim';

/**
 * Milestone 7 — legal actions come from the PlayerView alone. Every listed action
 * must do something the engine accepts, station actions left off the list must be
 * no-ops, and hidden ground truth must never change what is listed.
 */

const clone = (s: SimState): SimState => deserializeState(serializeState(s));

/** Everything that matters to the simulation, minus the narrative logs. */
function gameEffect(s: SimState): string {
  const { events: _events, perception, ...rest } = s;
  const { log: _log, ...seen } = perception;
  return JSON.stringify({ ...rest, perception: seen });
}

const STATION_ACTIONS: readonly Action[] = [
  { type: 'FETCH_FUEL' },
  { type: 'REFUEL' },
  { type: 'REPAIR_RADIO' },
  { type: 'CALL_RESCUE' },
  { type: 'REPAIR_GENERATOR' },
];

const MODES: readonly { label: string; config: SimConfig; bot: BotOptions }[] = [
  { label: 'classic', config: {}, bot: { social: true, rescue: true } },
  { label: 'adaptive', config: { adversary: 'adaptive' }, bot: { social: true, rescue: true } },
];

/** Walks a few seeded games with the fair rescue bot, calling `visit` on every turn. */
function walk(visit: (s: SimState) => void): void {
  for (const mode of MODES) {
    for (const seed of [2, 7, 19, 64]) {
      const state = createGame(seed, mode.config);
      for (let t = 0; t < 60 && !state.ended; t++) {
        visit(state);
        step(state, chooseFairBotAction(getPlayerView(state), mode.bot));
      }
    }
  }
}

describe('getAvailableActions validity', () => {
  /**
   * MacReady's half of the turn only: the watch ends right after his action, so no
   * NPC moves or weather blur the comparison. An accepted action either rolls dice
   * (the RNG advances) or changes the state; a rejected one is identical to WAIT.
   */
  function playerPhase(state: SimState, action: Action): string {
    const c = clone(state);
    c.maxTurns = c.turn + 1;
    step(c, action);
    return serializeState(c);
  }

  it('every listed action (except WAIT) is accepted by the engine', () => {
    let checked = 0;
    walk((state) => {
      const waited = playerPhase(state, { type: 'WAIT' });
      for (const option of getAvailableActions(getPlayerView(state))) {
        const label = `${option.label} on turn ${state.turn + 1}`;
        if (option.action.type === 'WAIT') continue;
        if (option.action.type === 'CALL_RESCUE') {
          // The rescue deadline depends on maxTurns, so check this one on a full turn.
          const c = clone(state);
          step(c, option.action);
          expect(c.station.rescueEta, label).not.toBeNull();
        } else {
          expect(playerPhase(state, option.action), label).not.toBe(waited);
        }
        checked += 1;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });

  it('station actions left off the list have no effect on the game', () => {
    let checked = 0;
    walk((state) => {
      const listed = new Set(getAvailableActions(getPlayerView(state)).map((o) => o.action.type));
      const waited = clone(state);
      step(waited, { type: 'WAIT' });
      for (const action of STATION_ACTIONS) {
        if (listed.has(action.type)) continue;
        const tried = clone(state);
        step(tried, action);
        expect(gameEffect(tried), `${action.type} on turn ${state.turn + 1}`).toBe(gameEffect(waited));
        checked += 1;
      }
    });
    expect(checked).toBeGreaterThan(1000);
  });

  it('lists every station action in its room when the gauges allow it', () => {
    const state = createGame(5, { maxTurns: 120 });
    for (const id of CREW_IDS) if (id !== 'macready') state.crew[id].pos = { x: 2, y: 17 };
    const types = (): string[] => getAvailableActions(getPlayerView(state)).map((o) => o.action.type);

    state.crew.macready.pos = getRoomCenter('storage');
    step(state, { type: 'WAIT' });
    expect(types()).toContain('FETCH_FUEL');
    step(state, { type: 'FETCH_FUEL' });
    expect(types()).not.toContain('FETCH_FUEL'); // hands full

    state.crew.macready.pos = getRoomCenter('generator');
    state.powerOn = false;
    state.station.fuel = 0;
    step(state, { type: 'WAIT' });
    // Known-dry tank: pour fuel, don't pretend a restart could work.
    expect(types()).toContain('REFUEL');
    expect(types()).not.toContain('REPAIR_GENERATOR');
    step(state, { type: 'REFUEL' });
    step(state, { type: 'WAIT' });
    expect(types()).toContain('REPAIR_GENERATOR');

    state.crew.macready.pos = getRoomCenter('radio_room');
    state.station.radio = 'SABOTAGED';
    step(state, { type: 'WAIT' });
    expect(types()).toContain('REPAIR_RADIO');
    expect(types()).not.toContain('CALL_RESCUE');
    state.station.radio = 'ONLINE';
    step(state, { type: 'WAIT' });
    expect(types()).toContain('CALL_RESCUE');
    expect(types()).not.toContain('REPAIR_RADIO');
  });
});

describe('Hidden information', () => {
  /** A state MacReady sees from the Rec Room, with crew far away in the Kennel. */
  function scene(): SimState {
    const state = createGame(1982, { maxTurns: 120 });
    for (const id of CREW_IDS) {
      const m = state.crew[id];
      m.pos = id === 'macready' ? getRoomCenter('rec_room') : { x: 2, y: 17 };
      m.exposed = false;
    }
    state.crew.garry.pos = { ...getRoomCenter('rec_room'), x: getRoomCenter('rec_room').x + 1 };
    step(state, { type: 'WAIT' });
    return state;
  }

  /** The same scene with every hidden fact flipped: infection, gauges, storm schedule, hive. */
  function withDifferentTruth(state: SimState): SimState {
    const other = clone(state);
    for (const id of CREW_IDS) {
      const m = other.crew[id];
      if (m.isPlayer) continue;
      m.infected = !m.infected;
      m.infectedOnTurn = m.infected ? 0 : null;
      m.suspicion = 50;
    }
    other.station.fuel = 3;
    other.station.fuelDrums = 0;
    other.station.radio = other.station.radio === 'ONLINE' ? 'SABOTAGED' : 'ONLINE';
    other.station.stormChangeTurn += 7;
    other.station.weatherRngState = (other.station.weatherRngState + 12345) >>> 0;
    other.adversary.testsSeen += 3;
    other.rngState = (other.rngState + 99) >>> 0;
    return other;
  }

  it('the PlayerView and the legal actions are identical across hidden ground truth', () => {
    const state = scene();
    const other = withDifferentTruth(state);
    expect(getPlayerView(other)).toEqual(getPlayerView(state));
    expect(getAvailableActions(getPlayerView(other))).toEqual(getAvailableActions(getPlayerView(state)));
  });

  it('the PlayerView never names ground-truth station or crew internals', () => {
    walk((state) => {
      const json = JSON.stringify(getPlayerView(state));
      for (const secret of ['"infected"', '"infectedOnTurn"', '"suspicion"', '"weatherRngState"', '"stormChangeTurn"', '"rngState"', '"testsSeen"']) {
        expect(json).not.toContain(secret);
      }
      const view = getPlayerView(state);
      expect(Object.keys(view.station).sort()).toEqual(['carryingFuel', 'readings', 'rescueEta', 'stormActive']);
      if (!state.ended) expect(view.endDetail).toBeNull();
    });
  });

  it('gauges are stale away from their rooms and refresh on entry', () => {
    const state = scene();
    state.crew.macready.pos = getRoomCenter('radio_room');
    step(state, { type: 'WAIT' });
    expect(getPlayerView(state).station.readings.radio?.value).toBe('ONLINE');

    state.crew.macready.pos = getRoomCenter('rec_room');
    step(state, { type: 'WAIT' });
    state.station.radio = 'SABOTAGED'; // smashed while MacReady is away
    step(state, { type: 'WAIT' });
    const away = getPlayerView(state);
    expect(away.station.readings.radio?.value).toBe('ONLINE');
    expect(away.log.some((l) => l.message.includes('radio set has been smashed'))).toBe(false);

    state.crew.macready.pos = getRoomCenter('radio_room');
    step(state, { type: 'WAIT' });
    expect(getPlayerView(state).station.readings.radio).toEqual({ value: 'SABOTAGED', turn: state.turn });
  });
});

/**
 * getAvailableActions(view) vs. engine validation. Regression for the exposed-target
 * questioning gap (seed 4: Garry ambushes MacReady, is exposed, and can still be
 * questioned into a slip and a contradiction), plus a full parity audit.
 */

const forGarry = (view: PlayerView): string[] =>
  getAvailableActions(view)
    .filter((o) => 'targetId' in o.action && o.action.targetId === 'garry')
    .map((o) => o.action.type);

describe('Seed 4: questioning an exposed Garry', () => {
  function seed4(): SimState {
    return createGame(4);
  }

  it('turn 1: questioning Garry gets MacReady ambushed and Garry exposed', () => {
    const state = seed4();
    expect(forGarry(getPlayerView(state))).toContain('INTERROGATE');
    step(state, { type: 'INTERROGATE', targetId: 'garry' });
    const garry = getPlayerView(state).crew.find((c) => c.id === 'garry')!;
    expect(garry.exposed).toBe(true);
    expect(garry.inSight).toBe(true);
  });

  it('once exposed, INTERROGATE stays listed beside ATTACK, once each, and the engine accepts it', () => {
    const state = seed4();
    step(state, { type: 'INTERROGATE', targetId: 'garry' });
    const actions = forGarry(getPlayerView(state));
    expect(actions.sort()).toEqual(['ATTACK', 'INTERROGATE']);

    const option = getAvailableActions(getPlayerView(state)).find(
      (o) => o.action.type === 'INTERROGATE' && o.action.targetId === 'garry',
    )!;
    expect(option.label).toBe('Question Garry');
    const before = state.forensics.lastInterrogatedTurn.garry;
    step(state, option.action);
    expect(state.forensics.lastInterrogatedTurn.garry).toBe(state.turn);
    expect(state.forensics.lastInterrogatedTurn.garry).not.toBe(before);
  });

  it('turns 2 and 3: the listed question yields the linguistic slip, then the Radio Room contradiction', () => {
    const state = seed4();
    const ask = (): void => {
      const option = getAvailableActions(getPlayerView(state)).find(
        (o) => o.action.type === 'INTERROGATE' && o.action.targetId === 'garry',
      );
      expect(option, `INTERROGATE Garry listed on turn ${state.turn + 1}`).toBeDefined();
      step(state, option!.action);
    };
    step(state, { type: 'INTERROGATE', targetId: 'garry' }); // turn 1: ambush, exposed
    ask(); // turn 2
    const turn2 = getPlayerView(state).log.filter((l) => l.turn === 2);
    expect(turn2.some((l) => l.type === 'TELL' && l.message.includes('station call sign'))).toBe(true);
    ask(); // turn 3
    const turn3 = getPlayerView(state).log.filter((l) => l.turn === 3);
    expect(
      turn3.some((l) => l.type === 'CONTRADICTION' && l.message.includes('Garry claims Radio Room')),
    ).toBe(true);
    const garry = getPlayerView(state).crew.find((c) => c.id === 'garry')!;
    expect(garry.tells.length).toBeGreaterThan(0);
    expect(garry.contradictionCount).toBeGreaterThan(0);
    expect(garry.evidenceScore).toBeGreaterThan(0);
  });

  it('the exposed-target listing is spoiler-free: same view, same actions, whatever the hidden truth', () => {
    const state = seed4();
    step(state, { type: 'INTERROGATE', targetId: 'garry' });
    const other = clone(state);
    for (const id of CREW_IDS) {
      if (id === 'macready' || id === 'garry') continue;
      other.crew[id].infected = !other.crew[id].infected; // flip unseen ground truth
      other.crew[id].infectedOnTurn = other.crew[id].infected ? 0 : null;
    }
    other.adversary.testsSeen += 5;
    other.adversary.vaporLearned = !other.adversary.vaporLearned;
    const view = getPlayerView(state);
    expect(getPlayerView(other)).toEqual(view);
    expect(getAvailableActions(getPlayerView(other))).toEqual(getAvailableActions(view));
    const json = JSON.stringify(view);
    for (const secret of ['"infected"', '"infectedOnTurn"', '"testsSeen"', '"vaporLearned"', '"alibiDiscipline"', '"suspicion"']) {
      expect(json).not.toContain(secret);
    }
  });
});

describe('Exclusions', () => {
  function room(): SimState {
    const state = createGame(4, { maxTurns: 200 });
    for (const id of CREW_IDS) {
      state.crew[id].pos = id === 'macready' ? getRoomCenter('rec_room') : { x: 2, y: 17 };
      state.crew[id].exposed = false;
    }
    state.crew.garry.pos = getRoomCenter('rec_room');
    state.crew.garry.exposed = true;
    state.crew.blair.pos = getRoomCenter('rec_room');
    return state;
  }
  const targets = (state: SimState): Set<CrewId> =>
    new Set(
      getAvailableActions(getPlayerView(state)).flatMap((o) => ('targetId' in o.action ? [o.action.targetId] : [])),
    );

  it('dead, out-of-sight and player targets are never offered', () => {
    const state = room();
    let t = targets(state);
    expect(t.has('garry')).toBe(true);
    expect(t.has('blair')).toBe(true);
    expect(t.has('norris')).toBe(false); // across the station
    expect(t.has('macready')).toBe(false);

    state.crew.garry.alive = false;
    state.crew.garry.hp = 0;
    state.crew.blair.pos = { x: 2, y: 17 };
    t = targets(state);
    expect(t.has('garry')).toBe(false);
    expect(t.has('blair')).toBe(false);
  });

  it('an ended game offers nothing', () => {
    const state = room();
    state.crew.macready.hp = 0;
    state.crew.macready.alive = false;
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    expect(getAvailableActions(getPlayerView(state))).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Parity audit across seeded games
// ---------------------------------------------------------------------------

/** MacReady's half of a turn only (the watch ends right after his action). */
function playerEffect(state: SimState, action: Action): string {
  const c = clone(state);
  c.maxTurns = c.turn + 1;
  step(c, action);
  const { events: _e, perception, ...rest } = c;
  const { log: _l, ...seen } = perception;
  return JSON.stringify({ ...rest, perception: seen }); // includes rngState: dice rolled = accepted
}

/** Every action MacReady could type this turn (all targets, all station actions). */
function candidates(state: SimState): Action[] {
  const out: Action[] = [];
  for (const dir of ['N', 'S', 'E', 'W'] as const) out.push({ type: 'MOVE', dir });
  for (const destVentId of ['V1', 'V2', 'V3', 'V4', 'V5', 'V6', 'V7', 'V8', 'V9', 'V10', 'V11', 'V12']) {
    out.push({ type: 'VENT_MOVE', destVentId } as Action);
  }
  for (const targetId of CREW_IDS) {
    for (const type of ['OBSERVE', 'INTERROGATE', 'ACCUSE', 'RELEASE', 'ATTACK', 'BLOOD_TEST_START'] as const) {
      out.push({ type, targetId });
    }
  }
  for (const type of ['BLOOD_TEST_HEAT', 'BLOOD_TEST_APPLY', 'FETCH_FUEL', 'REFUEL', 'REPAIR_RADIO', 'REPAIR_GENERATOR'] as const) {
    out.push({ type });
  }
  void state;
  return out;
}

/** Accepted actions the helper leaves off on purpose (documented on getAvailableActions). */
function tacticalOmission(view: PlayerView, action: Action): boolean {
  const target = 'targetId' in action ? view.crew.find((c) => c.id === action.targetId) : undefined;
  switch (action.type) {
    case 'OBSERVE':
    case 'RELEASE':
      return target?.exposed === true;
    case 'BLOOD_TEST_START':
      return target?.exposed === true || view.bloodTest.phase !== 'IDLE';
    case 'BLOOD_TEST_HEAT':
      return view.bloodTest.phase === 'READY';
    case 'REPAIR_GENERATOR':
      return view.station.readings.fuel?.value === 0;
    default:
      return false;
  }
}

/**
 * Reported engine quirk (not a listing gap): handlePlayerAction sets heatedThisTurn for
 * every BLOOD_TEST_* action, even one bloodTest.ts rejects, so a rejected APPLY on a
 * wire that is still HEATING skips that turn's cooling / walk-away cancel. The helper
 * rightly does not offer it; it only "works" through that side effect.
 */
function knownEngineQuirk(view: PlayerView, action: Action): boolean {
  return action.type === 'BLOOD_TEST_APPLY' && view.bloodTest.phase !== 'READY';
}

describe('getAvailableActions parity with engine validation', () => {
  const MODES: SimConfig[] = [{}, { adversary: 'adaptive' }];

  it('every accepted action is listed, except the documented tactical omissions; no duplicates', () => {
    let accepted = 0;
    let omitted = 0;
    for (const config of MODES) {
      for (const seed of [4, 9, 23, 77]) {
        const state = createGame(seed, config);
        for (let t = 0; t < 50 && !state.ended; t++) {
          const view = getPlayerView(state);
          const options = getAvailableActions(view);
          const keys = options.map((o) => JSON.stringify(o.action));
          expect(new Set(keys).size, `duplicates on turn ${state.turn}`).toBe(keys.length);

          const waited = playerEffect(state, { type: 'WAIT' });
          for (const action of candidates(state)) {
            if (playerEffect(state, action) === waited) continue; // rejected (no effect, no dice)
            accepted += 1;
            if (keys.includes(JSON.stringify(action))) continue;
            omitted += 1;
            expect(tacticalOmission(view, action) || knownEngineQuirk(view, action), `${JSON.stringify(action)} accepted but not listed on turn ${state.turn + 1} (seed ${seed})`).toBe(true);
          }
          step(state, chooseFairBotAction(view, { social: true, rescue: true }));
        }
      }
    }
    expect(accepted).toBeGreaterThan(1000);
    expect(omitted).toBeGreaterThan(0); // the audit really sees omissions, and each is documented
  });
});
