import { createGame, getCrewInSameRoom, getLivingCrew, step } from './engine';
import {
  directionToward,
  getRoomCenter,
  getRoomIdAt,
  getVentAt,
  inSameRoomOrAdjacent,
  manhattan,
  VENT_BY_ID,
} from './map';
import type { Action, CrewMember, EndReason, SimConfig, SimState } from './types';

function moveActionToward(player: CrewMember, target: { x: number; y: number }): Action {
  const vent = getVentAt(player.pos);
  if (vent) {
    let bestId: string | null = null;
    let bestDist = manhattan(player.pos, target);
    for (const nId of vent.neighbors) {
      const n = VENT_BY_ID[nId];
      if (!n) continue;
      const d = manhattan(n.coord, target);
      if (d + 3 < bestDist) {
        bestDist = d;
        bestId = n.id;
      }
    }
    if (bestId) {
      return { type: 'VENT_MOVE', destVentId: bestId };
    }
  }

  const dir = directionToward(player.pos, target);
  if (!dir) return { type: 'WAIT' };
  return { type: 'MOVE', dir };
}

/**
 * Deterministic heuristic MacReady bot used by the Monte Carlo balance harness.
 * Never peeks at hidden `.infected` state — uses only information available to the player.
 */
export function chooseBotAction(state: SimState): Action {
  const player = state.crew.macready;
  const roomMates = getCrewInSameRoom(state, player);

  // 1. Immediately fight any exposed Thing in the same room.
  const exposedHere = roomMates.find((c) => c.exposed);
  if (exposedHere) {
    return { type: 'ATTACK', targetId: exposedHere.id };
  }

  // 2. Finish an in-progress blood test if target is still present.
  if (state.bloodTest.phase !== 'IDLE' && state.bloodTest.targetId) {
    const btTarget = state.crew[state.bloodTest.targetId];
    if (btTarget.alive && inSameRoomOrAdjacent(player.pos, btTarget.pos)) {
      if (state.bloodTest.phase === 'READY') {
        return { type: 'BLOOD_TEST_APPLY' };
      }
      return { type: 'BLOOD_TEST_HEAT' };
    }
  }

  // 3. Hunt exposed Things elsewhere before they assimilate others.
  const exposedElsewhere = getLivingCrew(state)
    .filter((c) => !c.isPlayer && c.exposed)
    .sort((a, b) => manhattan(player.pos, a.pos) - manhattan(player.pos, b.pos))[0];
  if (exposedElsewhere) {
    return moveActionToward(player, exposedElsewhere.pos);
  }

  // 4. Emergency generator repair if Outpost 31 is getting dangerously cold.
  if (!state.powerOn && state.stationTemp <= -4) {
    if (getRoomIdAt(player.pos) === 'generator') {
      return { type: 'REPAIR_GENERATOR' };
    }
    return moveActionToward(player, getRoomCenter('generator'));
  }

  // 5. Blood-test untested or stale-tested (>18 turns ago) crew in the same room.
  const isStale = (c: CrewMember): boolean =>
    !c.testedHuman || c.testedTurn === null || state.turn - c.testedTurn > 18;

  const testableHere = roomMates
    .filter((c) => !c.exposed && isStale(c))
    .sort((a, b) => b.suspicion - a.suspicion)[0];
  if (testableHere) {
    return { type: 'BLOOD_TEST_START', targetId: testableHere.id };
  }

  // 6. Navigate toward the nearest untested / stale-tested living crew member.
  const others = getLivingCrew(state).filter((c) => !c.isPlayer);
  const candidates = others.filter(isStale);
  const pool = candidates.length > 0 ? candidates : others;

  if (pool.length > 0) {
    pool.sort((a, b) => {
      const scoreA = manhattan(player.pos, a.pos) - a.suspicion * 0.15;
      const scoreB = manhattan(player.pos, b.pos) - b.suspicion * 0.15;
      return scoreA - scoreB;
    });
    return moveActionToward(player, pool[0]!.pos);
  }

  return { type: 'WAIT' };
}

export interface BotRunSummary {
  seed: number;
  turns: number;
  endReason: EndReason;
  humansAlive: number;
  thingsAlive: number;
  finalTemp: number;
}

export function runBotGame(seed: number, config: SimConfig = {}): BotRunSummary {
  const state = createGame(seed, config);
  const hardGuard = state.maxTurns + 5;
  let iterations = 0;

  while (!state.ended) {
    iterations += 1;
    if (iterations > hardGuard) {
      throw new Error(`Infinite loop detected on seed ${seed} at turn ${state.turn}`);
    }
    const action = chooseBotAction(state);
    step(state, action);
  }

  const living = getLivingCrew(state);
  return {
    seed,
    turns: state.turn,
    endReason: state.endReason!,
    humansAlive: living.filter((c) => !c.infected).length,
    thingsAlive: living.filter((c) => c.infected).length,
    finalTemp: state.stationTemp,
  };
}
