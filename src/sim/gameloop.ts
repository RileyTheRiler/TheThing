import { getRoomIdAt, getVentAt, VENT_BY_ID } from './map';
import { canStep } from './environment';
import type { PlayerView } from './perception';
import { STORM_LENGTH } from './station';
import type { Action, CrewId, Direction, EndReason, SimConfig, SimState } from './types';

/**
 * Milestone 7 — the game loop.
 *
 * - Rescue: with the radio working, MacReady can CALL_RESCUE from the Radio Room.
 *   A helicopter lands RESCUE_DELAY turns later (held off while a blizzard blows).
 *   If every surviving Thing is tied up, the rescue team takes them: a win
 *   (HUMANS_WIN / RESCUED). If any Thing is loose, it rides out with the
 *   rescuers: a loss (THINGS_WIN / RESCUE_CONTAMINATED).
 * - getAvailableActions(view): the legal action list for a UI, from the view alone.
 * - getEndgameReport(state): the post-game reveal and score.
 * - DIFFICULTY_PRESETS: named SimConfig bundles.
 *
 * Rescue endings reuse the existing EndReason values plus `state.endDetail`, so
 * UI code with exhaustive EndReason tables keeps compiling.
 */

export type EndDetail = 'RESCUED' | 'RESCUE_CONTAMINATED';

export const RESCUE_DELAY = 20;

/**
 * The longest a blizzard can ground the helicopter: one whole storm. Storms last at
 * most STORM_LENGTH[1] turns and are at least STORM_GAP[0] turns apart, so an
 * arrival is caught by one storm at most.
 */
export const MAX_STORM_DELAY = STORM_LENGTH[1];

/**
 * Last turn a rescue call is accepted. A call on or before it sets an ETA no later
 * than `maxTurns - MAX_STORM_DELAY`, so even a full blizzard on the arrival turn
 * clears in time to land by `maxTurns`: a rescue called in play never lands in a
 * blizzard and never runs the game into TURN_LIMIT. Later calls are refused.
 */
export function rescueCallDeadline(maxTurns: number): number {
  return maxTurns - RESCUE_DELAY - MAX_STORM_DELAY;
}

export function callRescue(state: SimState): boolean {
  const s = state.station;
  if (getRoomIdAt(state.crew.macready.pos) !== 'radio_room' || s.radio !== 'ONLINE' || s.rescueEta !== null) {
    return false;
  }
  if (state.turn > rescueCallDeadline(state.maxTurns)) {
    state.events.push({
      turn: state.turn,
      type: 'REPAIR',
      actorId: 'macready',
      message: 'MacReady raises McMurdo, but no helicopter can reach Outpost 31 before the watch ends.',
    });
    return false;
  }
  s.rescueEta = state.turn + RESCUE_DELAY;
  state.events.push({
    turn: state.turn,
    type: 'REPAIR',
    actorId: 'macready',
    message: `MacReady raises McMurdo. A helicopter is coming: ETA turn ${s.rescueEta}, weather permitting.`,
  });
  return true;
}

/**
 * Rescue timing policy. The weather of record for a turn is decided at the very
 * start of that turn (the engine runs `advanceWeather` before MacReady acts, so a
 * landing always sees the current turn's weather). Then, once per turn: if a
 * blizzard is blowing and the helicopter is due this turn or next, its ETA slips
 * one turn (and never stays at or before the current turn). Consequences:
 * - it never lands while a blizzard blows (except the cap below);
 * - a blizzard starting on the arrival turn grounds it until the storm clears;
 * - a blizzard still blowing the turn before arrival slips it a turn, so one that
 *   clears exactly on the arrival turn lands it the turn after;
 * - `rescueEta` (and `PlayerView.station.rescueEta`) always names the next possible landing.
 * One storm delays a landing by at most MAX_STORM_DELAY turns.
 * Deadline cap (PR #299): the ETA is never pushed past `maxTurns`. Rescues called in
 * play can't reach it (see `rescueCallDeadline`); it only guards ETAs set outside the
 * deadline (older saves), which then land at `maxTurns` rather than stall.
 * Call once per turn, right after `advanceWeather`. RNG-free.
 */
export function delayRescueForStorm(state: SimState): void {
  const s = state.station;
  if (s.rescueEta !== null && s.stormActive && s.rescueEta <= state.turn + 1 && s.rescueEta < state.maxTurns) {
    s.rescueEta = Math.min(state.maxTurns, Math.max(s.rescueEta + 1, state.turn + 1));
  }
}

/**
 * Which helicopter ending happens if the rescue lands this turn, or null if no
 * rescue is landing. Pure: the engine records `endDetail` when it ends the game.
 */
export function rescueArrivalDetail(state: SimState): EndDetail | null {
  const eta = state.station.rescueEta;
  if (eta === null || state.turn < eta) return null;
  const looseThings = state.crewOrder.some((id) => {
    const m = state.crew[id];
    return m.alive && m.infected && state.social.restrained[id] === undefined;
  });
  return looseThings ? 'RESCUE_CONTAMINATED' : 'RESCUED';
}

/** The EndReason a rescue landing this turn produces (null if none). Pure. */
export function rescueArrivalOutcome(state: SimState): EndReason | null {
  const detail = rescueArrivalDetail(state);
  return detail === null ? null : END_REASON_FOR_DETAIL[detail];
}

/** The EndReason each EndDetail refines. */
export const END_REASON_FOR_DETAIL: Readonly<Record<EndDetail, EndReason>> = Object.freeze({
  RESCUED: 'HUMANS_WIN',
  RESCUE_CONTAMINATED: 'THINGS_WIN',
});

// ---------------------------------------------------------------------------
// Legal actions (from the PlayerView only)
// ---------------------------------------------------------------------------

export interface ActionOption {
  action: Action;
  /** Short label a UI can show. */
  label: string;
}

const DIRECTIONS: readonly Direction[] = ['N', 'S', 'E', 'W'];

/**
 * Every action MacReady can sensibly take right now, built from the PlayerView
 * alone (no ground truth), with no duplicate action/target pairs. The engine still
 * validates. Every listed action is accepted by the engine. A few accepted actions
 * are deliberately left off as tactical guidance, and a UI need not expose them:
 * - OBSERVE / BLOOD_TEST_START / RELEASE on an exposed Thing;
 * - BLOOD_TEST_START while a test is already under way (it would restart it);
 * - BLOOD_TEST_HEAT once the wire is READY (more heat is wasted);
 * - REPAIR_GENERATOR on a tank MacReady has read as dry.
 * Every other action the engine accepts is listed (checked by tests/sim/legal_actions.test.ts).
 */
export function getAvailableActions(view: PlayerView): ActionOption[] {
  if (view.ended) return [];
  const out: ActionOption[] = [];
  const me = view.player;
  const listed = new Set<string>();
  const add = (action: Action, label: string): void => {
    const key = JSON.stringify(action);
    if (listed.has(key)) return; // one entry per action/target combination
    listed.add(key);
    out.push({ action, label });
  };

  for (const dir of DIRECTIONS) {
    if (canStep(view.doors, me.pos, dir)) add({ type: 'MOVE', dir }, `Move ${dir}`);
  }
  const vent = getVentAt(me.pos);
  if (vent) {
    for (const id of vent.neighbors) {
      const dest = VENT_BY_ID[id];
      if (dest) add({ type: 'VENT_MOVE', destVentId: id }, `Crawl to vent ${id}`);
    }
  }

  const here = view.crew.filter((c) => !c.isPlayer && c.alive && c.inReach);
  const bt = view.bloodTest;
  for (const c of here) {
    if (c.exposed) {
      // An exposed Thing can still be questioned: forensics.interrogate() accepts any
      // living crew member in sight, and its slips and contradictions are evidence.
      // OBSERVE, BLOOD_TEST_START and RELEASE would also be accepted but are left
      // off on purpose (tactical guidance: it is already known to be a Thing).
      add({ type: 'ATTACK', targetId: c.id }, `Attack ${c.name}`);
      add({ type: 'INTERROGATE', targetId: c.id }, `Question ${c.name}`);
      continue;
    }
    add({ type: 'OBSERVE', targetId: c.id }, `Observe ${c.name}`);
    add({ type: 'INTERROGATE', targetId: c.id }, `Question ${c.name}`);
    if (bt.phase === 'IDLE') add({ type: 'BLOOD_TEST_START', targetId: c.id }, `Blood test ${c.name}`);
    if (c.restrained) add({ type: 'RELEASE', targetId: c.id }, `Untie ${c.name}`);
    else add({ type: 'ACCUSE', targetId: c.id }, `Accuse ${c.name}`);
    add({ type: 'ATTACK', targetId: c.id }, `Attack ${c.name}`);
  }
  if (bt.phase === 'HEATING') add({ type: 'BLOOD_TEST_HEAT' }, 'Heat the wire');
  if (bt.phase === 'READY') add({ type: 'BLOOD_TEST_APPLY' }, 'Apply the wire');

  const st = view.station;
  if (me.room === 'generator') {
    // The gauge is read every turn MacReady stands here: a dry tank can't be restarted.
    const knownDry = st.readings.fuel !== null && st.readings.fuel.value === 0;
    if (!view.powerOn && !knownDry) add({ type: 'REPAIR_GENERATOR' }, 'Restart the generator');
    if (st.carryingFuel) add({ type: 'REFUEL' }, 'Pour fuel into the generator');
  }
  if (me.room === 'storage' && !st.carryingFuel && (st.readings.fuelDrums?.value ?? 1) > 0) {
    add({ type: 'FETCH_FUEL' }, 'Pick up a fuel drum');
  }
  if (me.room === 'radio_room') {
    const radio = st.readings.radio?.value;
    if (radio === 'SABOTAGED') add({ type: 'REPAIR_RADIO' }, 'Repair the radio');
    if (radio === 'ONLINE' && st.rescueEta === null && view.turn + 1 <= rescueCallDeadline(view.maxTurns)) {
      add({ type: 'CALL_RESCUE' }, 'Call McMurdo for rescue');
    }
  }

  add({ type: 'WAIT' }, 'Wait');
  return out;
}

// ---------------------------------------------------------------------------
// Endgame report
// ---------------------------------------------------------------------------

export type EndgameOutcome = 'VICTORY' | 'DEFEAT';

export interface CrewFate {
  id: CrewId;
  name: string;
  /** Revealed at game end. */
  wasThing: boolean;
  infectedOnTurn: number | null;
  alive: boolean;
  restrained: boolean;
}

export interface EndgameReport {
  outcome: EndgameOutcome;
  endReason: EndReason;
  endDetail: EndDetail | null;
  headline: string;
  turns: number;
  score: number;
  stats: {
    bloodTests: number;
    thingsExposed: number;
    humansCleared: number;
    accusations: number;
    accusationsOnThings: number;
    contradictionsFound: number;
    humansSurviving: number;
    thingsSurviving: number;
  };
  crew: CrewFate[];
}

const HEADLINES: Record<EndReason, string> = {
  HUMANS_WIN: 'Outpost 31 is clean.',
  THINGS_WIN: 'Outpost 31 belongs to the Thing.',
  MACREADY_DEAD: 'MacReady is dead.',
  MACREADY_ASSIMILATED: 'MacReady is no longer MacReady.',
  FROZEN_OUTPOST: 'Outpost 31 froze solid.',
  MACREADY_RESTRAINED: 'The crew tied MacReady up.',
  TURN_LIMIT: 'The watch ran out.',
};

const DETAIL_HEADLINES: Record<EndDetail, string> = {
  RESCUED: 'The helicopter lands. The rescue team takes the bound ones away in chains.',
  RESCUE_CONTAMINATED: 'The helicopter lifts off with something aboard that only looks like a man.',
};

/** Post-game reveal and score. Uses ground truth: only show it once `state.ended`. */
export function getEndgameReport(state: SimState): EndgameReport {
  if (!state.ended || !state.endReason) {
    throw new Error('getEndgameReport: the game has not ended');
  }
  const reason = state.endReason;
  const detail = state.endDetail;
  const living = state.crewOrder.map((id) => state.crew[id]).filter((m) => m.alive);
  const humansSurviving = living.filter((m) => !m.infected).length;
  const thingsSurviving = living.filter((m) => m.infected).length;

  const accuseEvents = state.events.filter((e) => e.type === 'ACCUSE' && e.targetId);
  const accusationsOnThings = accuseEvents.filter((e) => {
    const target = state.crew[e.targetId!];
    return target.infected && (target.infectedOnTurn ?? 0) <= e.turn;
  }).length;
  const results = state.events.filter((e) => e.type === 'BLOOD_TEST_RESULT');
  const thingsExposed = results.filter((e) => e.message.startsWith('POSITIVE')).length;
  const humansCleared = results.filter((e) => e.message.startsWith('NEGATIVE')).length;

  const outcome: EndgameOutcome = reason === 'HUMANS_WIN' ? 'VICTORY' : 'DEFEAT';
  const score = Math.max(
    0,
    (outcome === 'VICTORY' ? 1000 : 0) +
      (detail === 'RESCUED' ? 250 : 0) +
      humansSurviving * 100 +
      thingsExposed * 75 +
      accusationsOnThings * 40 -
      (accuseEvents.length - accusationsOnThings) * 30 +
      state.forensics.contradictions.length * 10 +
      (outcome === 'VICTORY' ? Math.max(0, state.maxTurns - state.turn) * 2 : 0),
  );

  return {
    outcome,
    endReason: reason,
    endDetail: detail,
    headline: detail ? DETAIL_HEADLINES[detail] : HEADLINES[reason],
    turns: state.turn,
    score,
    stats: {
      bloodTests: state.events.filter((e) => e.type === 'BLOOD_TEST_START').length,
      thingsExposed,
      humansCleared,
      accusations: accuseEvents.length,
      accusationsOnThings,
      contradictionsFound: state.forensics.contradictions.length,
      humansSurviving,
      thingsSurviving,
    },
    crew: state.crewOrder
      .filter((id) => !state.crew[id].isPlayer)
      .map((id) => {
        const m = state.crew[id];
        return {
          id,
          name: m.name,
          wasThing: m.infected,
          infectedOnTurn: m.infectedOnTurn,
          alive: m.alive,
          restrained: state.social.restrained[id] !== undefined,
        };
      }),
  };
}

// ---------------------------------------------------------------------------
// Difficulty presets
// ---------------------------------------------------------------------------

export type DifficultyName = 'easy' | 'normal' | 'hard';

export const DIFFICULTY_NAMES: readonly DifficultyName[] = Object.freeze(['easy', 'normal', 'hard'] as const);

/** Frozen: spread a preset (`{ ...DIFFICULTY_PRESETS.hard }`) before changing it. */
export const DIFFICULTY_PRESETS: Readonly<Record<DifficultyName, Readonly<SimConfig>>> = Object.freeze({
  easy: Object.freeze({ initialInfectedCount: 1, adversary: 'classic', maxTurns: 150 }),
  normal: Object.freeze({ initialInfectedCount: 2, adversary: 'classic', maxTurns: 120 }),
  hard: Object.freeze({ initialInfectedCount: 3, adversary: 'adaptive', maxTurns: 120 }),
});
