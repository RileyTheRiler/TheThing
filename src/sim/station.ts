import { getRoomIdAt } from './map';
import { resolve2d6, SeededRng } from './rng';
import type { CrewMember, SimEvent, SimState } from './types';

/**
 * Milestone 6 — station systems (kept lean).
 *
 * - Fuel: the generator burns FUEL_BURN per turn while running. Spare drums sit
 *   in Storage; MacReady can FETCH_FUEL there and REFUEL at the Generator, and
 *   the mechanics top the tank up when they are at the generator. A dry tank
 *   kills the power and no repair can restart it until it is refuelled.
 * - Radio: the Radio Room set can be sabotaged by a hidden Thing left alone with
 *   it, and fixed with REPAIR_RADIO. (Milestone 7 uses it to call for rescue.)
 * - Blizzards: a seeded storm schedule. While a storm blows, an unpowered station
 *   loses an extra 1°C per turn and a powered one warms 1°C slower.
 *
 * The storm schedule uses its own RNG stream (`weatherRngState`), so the main
 * simulation stream is untouched by weather.
 */

export type RadioStatus = 'ONLINE' | 'SABOTAGED';

export interface StationState {
  /** Generator tank, 0–FUEL_TANK_MAX. */
  fuel: number;
  /** Full drums left in Storage. */
  fuelDrums: number;
  /** MacReady is hauling a drum. */
  carryingFuel: boolean;
  radio: RadioStatus;
  stormActive: boolean;
  /** Turn the current storm ends (if active) or the next one begins (if not). */
  stormChangeTurn: number;
  weatherRngState: number;
  /** Milestone 7: turn the rescue helicopter is due (null until called). */
  rescueEta: number | null;
}

export const FUEL_TANK_MAX = 100;
export const FUEL_START = 70;
export const FUEL_BURN = 1;
export const FUEL_DRUM = 40;
export const FUEL_DRUMS_START = 3;
export const MECHANIC_TOPUP_BELOW = 30;
export const STORM_GAP = [14, 24] as const;
export const STORM_LENGTH = [5, 9] as const;
const WEATHER_SALT = 0x5eed_b112;

/**
 * A fresh station for `seed`. With `atTurn > 0` (used when migrating pre-v5 saves
 * that had no station), the seeded storm schedule is fast-forwarded through turn
 * `atTurn`, so the weather matches what a v5+ game of that seed would have had.
 * Fuel, drums and the radio start fresh: older saves carry no history for them.
 */
export function createStation(seed: number, atTurn = 0): StationState {
  const weather = new SeededRng((seed ^ WEATHER_SALT) >>> 0);
  const station: StationState = {
    fuel: FUEL_START,
    fuelDrums: FUEL_DRUMS_START,
    carryingFuel: false,
    radio: 'ONLINE',
    stormActive: false,
    stormChangeTurn: weather.nextInt(STORM_GAP[0], STORM_GAP[1]),
    weatherRngState: weather.state,
    rescueEta: null,
  };
  // Same transitions advanceWeather makes, one per schedule change up to atTurn.
  while (station.stormChangeTurn <= atTurn) {
    const at = station.stormChangeTurn;
    station.stormActive = !station.stormActive;
    station.stormChangeTurn =
      at + (station.stormActive ? weather.nextInt(STORM_LENGTH[0], STORM_LENGTH[1]) : weather.nextInt(STORM_GAP[0], STORM_GAP[1]));
  }
  station.weatherRngState = weather.state;
  return station;
}

/**
 * Station events reuse existing event types (REPAIR / SABOTAGE / THERMAL) so the
 * UI's exhaustive event tables keep compiling without a new type.
 */
function push(state: SimState, type: SimEvent['type'], message: string, actorId?: CrewMember['id']): void {
  state.events.push(actorId ? { turn: state.turn, type, actorId, message } : { turn: state.turn, type, message });
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

export function fetchFuel(state: SimState): boolean {
  const s = state.station;
  if (getRoomIdAt(state.crew.macready.pos) !== 'storage' || s.carryingFuel || s.fuelDrums <= 0) return false;
  s.fuelDrums -= 1;
  s.carryingFuel = true;
  push(state, 'REPAIR', `MacReady shoulders a fuel drum (${s.fuelDrums} left in Storage).`, 'macready');
  return true;
}

export function refuel(state: SimState): boolean {
  const s = state.station;
  if (getRoomIdAt(state.crew.macready.pos) !== 'generator' || !s.carryingFuel) return false;
  s.carryingFuel = false;
  s.fuel = Math.min(FUEL_TANK_MAX, s.fuel + FUEL_DRUM);
  push(state, 'REPAIR', `MacReady pours a drum into the generator tank (fuel ${s.fuel}).`, 'macready');
  return true;
}

/** REPAIR_RADIO: 2d6 + (logic - 1) vs 8 in the Radio Room. */
export function repairRadio(state: SimState, rng: SeededRng): boolean {
  const player = state.crew.macready;
  if (getRoomIdAt(player.pos) !== 'radio_room' || state.station.radio === 'ONLINE') return false;
  const roll = resolve2d6(rng, player.stats.logic - 1, 8);
  if (roll.passed) {
    state.station.radio = 'ONLINE';
    push(state, 'REPAIR', `MacReady gets the radio working again (roll ${roll.total}).`, 'macready');
  } else {
    push(state, 'REPAIR', `MacReady can't make sense of the torn wiring (roll ${roll.total}).`, 'macready');
  }
  return true;
}

// ---------------------------------------------------------------------------
// NPC hooks
// ---------------------------------------------------------------------------

/** A mechanic at the generator tops up a low tank from the drums. Returns true if they did. */
export function mechanicTopUp(state: SimState, npc: CrewMember): boolean {
  const s = state.station;
  if (getRoomIdAt(npc.pos) !== 'generator' || s.fuel >= MECHANIC_TOPUP_BELOW || s.fuelDrums <= 0) return false;
  s.fuelDrums -= 1;
  s.fuel = Math.min(FUEL_TANK_MAX, s.fuel + FUEL_DRUM);
  push(state, 'REPAIR', `${npc.name} hauls a drum over and refuels the generator.`, npc.id);
  return true;
}

/** A hidden Thing alone with a working radio wrecks it. Consumes no RNG. */
export function maybeSabotageRadio(state: SimState, thing: CrewMember, alone: boolean): boolean {
  if (!alone || getRoomIdAt(thing.pos) !== 'radio_room' || state.station.radio !== 'ONLINE') return false;
  state.station.radio = 'SABOTAGED';
  push(state, 'SABOTAGE', 'The radio set has been smashed and its wiring torn out.', thing.id);
  return true;
}

// ---------------------------------------------------------------------------
// Per-turn upkeep (RNG-free on the main stream)
// ---------------------------------------------------------------------------

/** Burns fuel and starves the generator when the tank runs dry. Runs before thermal decay. */
export function burnFuel(state: SimState): void {
  const s = state.station;
  if (!state.powerOn) return;
  s.fuel = Math.max(0, s.fuel - FUEL_BURN);
  if (s.fuel === 0) {
    state.powerOn = false;
    push(state, 'THERMAL', 'The generator coughs, sputters and dies. The tank is dry.');
  } else if (s.fuel === 15) {
    push(state, 'THERMAL', 'The generator note drops. Fuel is running low.');
  }
}

/** Advances the storm schedule on the weather stream. */
export function advanceWeather(state: SimState): void {
  const s = state.station;
  if (state.turn < s.stormChangeTurn) return;
  const weather = new SeededRng(s.weatherRngState);
  if (s.stormActive) {
    s.stormActive = false;
    s.stormChangeTurn = state.turn + weather.nextInt(STORM_GAP[0], STORM_GAP[1]);
    push(state, 'THERMAL', 'The blizzard blows itself out.');
  } else {
    s.stormActive = true;
    s.stormChangeTurn = state.turn + weather.nextInt(STORM_LENGTH[0], STORM_LENGTH[1]);
    push(state, 'THERMAL', 'A blizzard slams into Outpost 31. The walls groan in the wind.');
  }
  s.weatherRngState = weather.state;
}

/** Storm adjustment applied on top of the base thermal decay for this turn. */
export function stormThermalAdjustment(state: SimState, prevTemp: number): void {
  if (!state.station.stormActive) return;
  if (!state.powerOn) {
    state.stationTemp = Math.max(state.exteriorTemp - 10, state.stationTemp - 1);
  } else if (state.stationTemp > prevTemp) {
    state.stationTemp = Math.max(prevTemp, state.stationTemp - 1);
  }
}
