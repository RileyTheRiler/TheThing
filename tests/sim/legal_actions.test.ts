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
