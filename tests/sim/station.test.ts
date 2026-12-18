import { describe, expect, it } from 'vitest';
import {
  advanceWeather,
  burnFuel,
  createGame,
  createStation,
  CREW_IDS,
  deserializeState,
  FUEL_DRUM,
  FUEL_START,
  FUEL_TANK_MAX,
  getPlayerView,
  getRoomCenter,
  maybeSabotageRadio,
  mechanicTopUp,
  resolve2d6,
  SeededRng,
  serializeState,
  step,
  stormThermalAdjustment,
  repairRadio,
  type RoomId,
  type SimState,
} from '../../src/sim';

function at(room: RoomId): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    state.crew[id].pos = id === 'macready' ? getRoomCenter(room) : { x: 2, y: 17 };
    state.crew[id].infected = false;
  }
  state.crew.norris.infected = true; // keep the game running
  return state;
}

describe('Fuel', () => {
  it('starts with a part-full tank and drums in Storage; burns while the power is on', () => {
    const state = at('rec_room');
    expect(state.station.fuel).toBe(FUEL_START);
    burnFuel(state);
    expect(state.station.fuel).toBe(FUEL_START - 1);
    state.powerOn = false;
    burnFuel(state);
    expect(state.station.fuel).toBe(FUEL_START - 1);
  });

  it('a dry tank kills the power, and the generator cannot be restarted until refuelled', () => {
    const state = at('generator');
    state.station.fuel = 1;
    burnFuel(state);
    expect(state.powerOn).toBe(false);
    expect(state.events.at(-1)!.message).toContain('dry');

    step(state, { type: 'REPAIR_GENERATOR' });
    expect(state.powerOn).toBe(false);
    expect(state.events.some((e) => e.message.includes('bone dry'))).toBe(true);
  });

  it('FETCH_FUEL in Storage then REFUEL at the Generator moves one drum into the tank', () => {
    const state = at('generator');
    step(state, { type: 'FETCH_FUEL' }); // wrong room
    expect(state.station.carryingFuel).toBe(false);

    state.crew.macready.pos = getRoomCenter('storage');
    step(state, { type: 'FETCH_FUEL' });
    expect(state.station).toMatchObject({ carryingFuel: true, fuelDrums: 2 });
    step(state, { type: 'FETCH_FUEL' }); // already carrying
    expect(state.station.fuelDrums).toBe(2);

    state.crew.macready.pos = getRoomCenter('generator');
    const before = state.station.fuel;
    step(state, { type: 'REFUEL' });
    expect(state.station.carryingFuel).toBe(false);
    // One turn of burn happens after the pour.
    expect(state.station.fuel).toBe(Math.min(FUEL_TANK_MAX, before + FUEL_DRUM) - 1);
  });

  it('mechanics top up a low tank from the drums when they are at the generator', () => {
    const state = at('rec_room');
    state.crew.childs.pos = getRoomCenter('generator');
    state.station.fuel = 50;
    expect(mechanicTopUp(state, state.crew.childs)).toBe(false);
    state.station.fuel = 10;
    expect(mechanicTopUp(state, state.crew.childs)).toBe(true);
    expect(state.station).toMatchObject({ fuel: 10 + FUEL_DRUM, fuelDrums: 2 });
  });
});

describe('Radio', () => {
  it('a hidden Thing left alone with the radio smashes it; MacReady can repair it', () => {
    const state = at('radio_room');
    state.crew.norris.pos = getRoomCenter('radio_room');
    expect(maybeSabotageRadio(state, state.crew.norris, false)).toBe(false);
    expect(maybeSabotageRadio(state, state.crew.norris, true)).toBe(true);
    expect(state.station.radio).toBe('SABOTAGED');

    let seed = 1;
    while (!resolve2d6(new SeededRng(seed), 2, 8).passed) seed++;
    expect(repairRadio(state, new SeededRng(seed))).toBe(true);
    expect(state.station.radio).toBe('ONLINE');
    expect(repairRadio(state, new SeededRng(seed))).toBe(false); // nothing to fix
  });

  it('MacReady does not hear the radio being smashed from across the station', () => {
    const state = at('rec_room');
    state.crew.norris.pos = getRoomCenter('radio_room');
    const before = state.perception.log.length;
    for (let i = 0; i < 3; i++) step(state, { type: 'WAIT' });
    if (state.station.radio === 'SABOTAGED') {
      expect(state.perception.log.slice(before).some((l) => l.message.includes('radio'))).toBe(false);
    }
  });
});

describe('Blizzards', () => {
  it('follow a deterministic per-seed schedule on their own RNG stream', () => {
    expect(createStation(7)).toEqual(createStation(7));
    expect(createStation(7).stormChangeTurn).toBeGreaterThanOrEqual(14);

    const a = createGame(7);
    const b = createGame(7);
    b.station.weatherRngState = 12345; // reshuffle the weather only
    expect(b.rngState).toBe(a.rngState);

    const state = at('rec_room');
    state.turn = state.station.stormChangeTurn;
    advanceWeather(state);
    expect(state.station.stormActive).toBe(true);
    expect(state.station.stormChangeTurn).toBeGreaterThan(state.turn);
    state.turn = state.station.stormChangeTurn;
    advanceWeather(state);
    expect(state.station.stormActive).toBe(false);
  });

  it('a storm drains an unpowered station faster and slows a powered one warming up', () => {
    const state = at('rec_room');
    state.station.stormActive = true;
    state.powerOn = false;
    state.stationTemp = -5;
    stormThermalAdjustment(state, -3);
    expect(state.stationTemp).toBe(-6);

    state.powerOn = true;
    state.stationTemp = 2;
    stormThermalAdjustment(state, 0);
    expect(state.stationTemp).toBe(1);
  });
});

describe('Station readings in the PlayerView', () => {
  it('gauges are only read in their own rooms; the storm is public', () => {
    const state = at('rec_room');
    step(state, { type: 'WAIT' });
    let view = getPlayerView(state);
    expect(view.station.readings).toEqual({ fuel: null, fuelDrums: null, radio: null });
    expect(JSON.stringify(view)).not.toContain('weatherRngState');

    state.crew.macready.pos = getRoomCenter('generator');
    step(state, { type: 'WAIT' });
    view = getPlayerView(state);
    expect(view.station.readings.fuel).toEqual({ value: state.station.fuel, turn: state.turn });

    state.station.stormActive = true;
    expect(getPlayerView(state).station.stormActive).toBe(true);
  });
});

describe('Save v5', () => {
  it('round-trips station state and readings, and rejects corrupt values', () => {
    const state = at('generator');
    step(state, { type: 'WAIT' });
    state.station.radio = 'SABOTAGED';
    expect(deserializeState(serializeState(state))).toEqual(state);

    const bad = (mutate: (e: Record<string, any>) => void, pathPart: string): void => {
      const env = JSON.parse(serializeState(state));
      mutate(env);
      expect(() => deserializeState(JSON.stringify(env))).toThrow(pathPart);
    };
    bad((e) => (e.state.station.fuel = FUEL_TANK_MAX + 1), 'station.fuel');
    bad((e) => (e.state.station.radio = 'BROKEN'), 'station.radio');
    bad((e) => delete e.state.station, 'station');
    bad((e) => (e.state.perception.readings.fuel = { value: -3, turn: 1 }), 'readings.fuel');
  });

  it('loads a v4 save with a fresh station for its seed', () => {
    const state = createGame(44);
    const env = JSON.parse(serializeState(state));
    env.version = 4;
    delete env.state.station;
    delete env.state.perception.readings;
    const loaded = deserializeState(JSON.stringify(env));
    expect(loaded.station).toEqual(createStation(44));
    expect(loaded.perception.readings).toEqual({ fuel: null, fuelDrums: null, radio: null });
  });
});
