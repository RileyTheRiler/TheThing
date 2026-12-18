import { getRoomIdAt, getVentAt, inBounds, stepCoord, VENT_BY_ID } from './map';
import type { PlayerView } from './perception';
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

export function callRescue(state: SimState): boolean {
  const s = state.station;
  if (getRoomIdAt(state.crew.macready.pos) !== 'radio_room' || s.radio !== 'ONLINE' || s.rescueEta !== null) {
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

/** Holds the helicopter off while a blizzard blows. RNG-free; call once per turn. */
export function delayRescueForStorm(state: SimState): void {
  const s = state.station;
  if (s.rescueEta !== null && s.stormActive && state.turn >= s.rescueEta - 1) {
    s.rescueEta += 1;
  }
}

/**
 * If the helicopter is landing this turn, decides the ending and records the
 * detail. Returns null if no rescue is landing.
 */
export function rescueArrivalOutcome(state: SimState): EndReason | null {
  const eta = state.station.rescueEta;
  if (eta === null || state.turn < eta) return null;
  const looseThings = state.crewOrder.some((id) => {
    const m = state.crew[id];
    return m.alive && m.infected && state.social.restrained[id] === undefined;
  });
  state.endDetail = looseThings ? 'RESCUE_CONTAMINATED' : 'RESCUED';
  return looseThings ? 'THINGS_WIN' : 'HUMANS_WIN';
}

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
 * alone (no ground truth). The engine still validates; this is a UI guide.
 */
export function getAvailableActions(view: PlayerView): ActionOption[] {
  if (view.ended) return [];
  const out: ActionOption[] = [];
  const me = view.player;
  const add = (action: Action, label: string): void => {
    out.push({ action, label });
  };

  for (const dir of DIRECTIONS) {
    if (inBounds(stepCoord(me.pos, dir))) add({ type: 'MOVE', dir }, `Move ${dir}`);
  }
  const vent = getVentAt(me.pos);
  if (vent) {
    for (const id of vent.neighbors) {
      const dest = VENT_BY_ID[id];
      if (dest) add({ type: 'VENT_MOVE', destVentId: id }, `Crawl to vent ${id}`);
    }
  }

  const here = view.crew.filter((c) => !c.isPlayer && c.alive && c.inSight);
  const bt = view.bloodTest;
  for (const c of here) {
    if (c.exposed) {
      add({ type: 'ATTACK', targetId: c.id }, `Attack ${c.name}`);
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
    if (!view.powerOn) add({ type: 'REPAIR_GENERATOR' }, 'Restart the generator');
    if (st.carryingFuel) add({ type: 'REFUEL' }, 'Pour fuel into the generator');
  }
  if (me.room === 'storage' && !st.carryingFuel && (st.readings.fuelDrums?.value ?? 1) > 0) {
    add({ type: 'FETCH_FUEL' }, 'Pick up a fuel drum');
  }
  if (me.room === 'radio_room') {
    const radio = st.readings.radio?.value;
    if (radio === 'SABOTAGED') add({ type: 'REPAIR_RADIO' }, 'Repair the radio');
    if (radio === 'ONLINE' && st.rescueEta === null) add({ type: 'CALL_RESCUE' }, 'Call McMurdo for rescue');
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

export const DIFFICULTY_PRESETS: Record<DifficultyName, SimConfig> = {
  easy: { initialInfectedCount: 1, adversary: 'classic', maxTurns: 150 },
  normal: { initialInfectedCount: 2, adversary: 'classic', maxTurns: 120 },
  hard: { initialInfectedCount: 3, adversary: 'adaptive', maxTurns: 120 },
};
