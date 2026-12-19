import {
  applyBloodTestWire,
  coolBloodTestWire,
  createIdleBloodTest,
  heatBloodTestWire,
  startBloodTest,
} from './bloodTest';
import { CREW_IDS, createInitialCrew } from './crew';
import {
  applyObserveForensics,
  createEmptyForensics,
  interrogate,
  recordPhysicalClues,
  recordWhereabouts,
} from './forensics';
import { createEmptyPerception, perceiveTurn } from './perception';
import { accuse, createInitialSocial, isRestrained, release, updateSocial } from './social';
import { chooseAdaptiveIntent, createHiveMemory, isAdaptive, updateHive } from './adversary';
import {
  advanceWeather,
  burnFuel,
  createStation,
  fetchFuel,
  maybeSabotageRadio,
  mechanicTopUp,
  refuel,
  repairRadio,
  stormThermalAdjustment,
} from './station';
import { callRescue, delayRescueForStorm, END_REASON_FOR_DETAIL, rescueArrivalDetail, type EndDetail } from './gameloop';
import {
  applyDoorAction,
  canStep,
  createEnvironment,
  forceLockedDoor,
  markBlood,
  markBody,
  markVentDisturbed,
  nextStep,
  noteBlockedByLock,
  pathDistance,
  recordFootstep,
  stepBlocker,
  updateEnvironment,
  type PlayerAction,
} from './environment';
import {
  computeThermalDecay,
  directionToward,
  doorBetween,
  getNearestVent,
  getRoomCenter,
  getRoomIdAt,
  getRoomNameAt,
  getVentAt,
  HYPOTHERMIA_DAMAGE,
  HYPOTHERMIA_INTERVAL,
  HYPOTHERMIA_TEMP,
  inSameRoomOrAdjacent,
  manhattan,
  nextHypothermiaTurn,
  openlyAdjacent,
  ROOMS,
  stepCoord,
  VENT_BY_ID,
} from './map';
import { resolve2d6, SeededRng } from './rng';
import type { CrewId, CrewMember, EndReason, SimConfig, SimState } from './types';

const DEFAULT_CONFIG: Required<SimConfig> = {
  initialInfectedCount: 2,
  maxTurns: 120,
  startingTemp: 12,
  freezeTemp: -45,
  adversary: 'classic',
};

export function createGame(seed: number, config: SimConfig = {}): SimState {
  const cfg = { ...DEFAULT_CONFIG, ...config };
  const rng = new SeededRng(seed);
  const crew = createInitialCrew(rng, cfg.initialInfectedCount);

  const state: SimState = {
    seed,
    rngState: rng.state,
    turn: 0,
    maxTurns: cfg.maxTurns,
    powerOn: true,
    generatorDamaged: false,
    stationTemp: cfg.startingTemp,
    exteriorTemp: -40,
    freezeTemp: cfg.freezeTemp,
    paranoia: 10,
    crew,
    crewOrder: [...CREW_IDS],
    bloodTest: createIdleBloodTest(),
    forensics: createEmptyForensics(),
    perception: createEmptyPerception(),
    social: createInitialSocial(CREW_IDS),
    adversary: createHiveMemory(cfg.adversary),
    station: createStation(seed),
    environment: createEnvironment(),
    ended: false,
    endReason: null,
    endDetail: null,
    events: [],
  };
  recordWhereabouts(state);
  perceiveTurn(state, 0);
  return state;
}

export function getLivingCrew(state: SimState): CrewMember[] {
  return state.crewOrder.map((id) => state.crew[id]).filter((c) => c.alive);
}

export function getCrewInSameRoom(state: SimState, actor: CrewMember): CrewMember[] {
  const room = getRoomIdAt(actor.pos);
  return getLivingCrew(state).filter((other) => {
    if (other.id === actor.id) return false;
    if (room !== null) {
      return getRoomIdAt(other.pos) === room;
    }
    return openlyAdjacent(actor.pos, other.pos);
  });
}

interface EndCheck {
  reason: EndReason;
  detail: EndDetail | null;
}

function evaluateEnd(state: SimState): EndCheck | null {
  const player = state.crew.macready;
  if (!player.alive) {
    return { reason: 'MACREADY_DEAD', detail: null };
  }
  if (player.infected) {
    return { reason: 'MACREADY_ASSIMILATED', detail: null };
  }

  const living = getLivingCrew(state);
  const livingThings = living.filter((c) => c.infected);
  const livingHumans = living.filter((c) => !c.infected);

  if (livingThings.length === 0) {
    return { reason: 'HUMANS_WIN', detail: null };
  }
  if (livingHumans.length === 0) {
    return { reason: 'THINGS_WIN', detail: null };
  }
  const rescue = rescueArrivalDetail(state);
  if (rescue) {
    return { reason: END_REASON_FOR_DETAIL[rescue], detail: rescue };
  }
  if (state.social.mutiny === 'MUTINY') {
    return { reason: 'MACREADY_RESTRAINED', detail: null };
  }
  if (state.stationTemp <= state.freezeTemp) {
    return { reason: 'FROZEN_OUTPOST', detail: null };
  }
  if (state.turn >= state.maxTurns) {
    return { reason: 'TURN_LIMIT', detail: null };
  }
  return null;
}

/** Pure: which ending (if any) the current state has reached. Never mutates `state`. */
export function checkEndCondition(state: SimState): EndReason | null {
  return evaluateEnd(state)?.reason ?? null;
}

function finalizeIfEnded(state: SimState): boolean {
  const end = evaluateEnd(state);
  if (end) {
    const reason = end.reason;
    state.ended = true;
    state.endReason = reason;
    state.endDetail = end.detail;
    state.events.push({
      turn: state.turn,
      type: 'GAME_END',
      message: `Simulation ended on turn ${state.turn}: ${reason}.`,
    });
    return true;
  }
  return false;
}

function applyDamage(
  state: SimState,
  target: CrewMember,
  amount: number,
  sourceLabel: string,
): void {
  if (!target.alive || amount <= 0) return;
  target.hp = Math.max(0, target.hp - amount);
  // Wounds bleed; the cold does not.
  if (sourceLabel !== 'hypothermia') markBlood(state, target.pos);
  if (target.hp <= 0) {
    target.alive = false;
    markBody(state, target);
    state.events.push({
      turn: state.turn,
      type: 'DEATH',
      targetId: target.id,
      message: `${target.name} was killed by ${sourceLabel}.`,
    });
  }
}

function resolveCombatAttack(
  state: SimState,
  rng: SeededRng,
  attacker: CrewMember,
  defender: CrewMember,
): void {
  if (!attacker.alive || !defender.alive) return;
  if (!inSameRoomOrAdjacent(attacker.pos, defender.pos)) return;

  const exposedBonus = attacker.isPlayer && defender.exposed ? 2 : 0;
  const mod = attacker.stats.prowess - 2 + exposedBonus;
  const roll = resolve2d6(rng, mod, 10);

  let dmg = 0;
  let counterDmg = 0;
  if (roll.outcome === 'CRITICAL') {
    dmg = 3;
  } else if (roll.outcome === 'SUCCESS') {
    dmg = 2;
  } else if (roll.outcome === 'PARTIAL') {
    dmg = 1;
    counterDmg = 1;
  } else {
    counterDmg = defender.exposed ? 2 : 1;
  }

  state.events.push({
    turn: state.turn,
    type: 'ATTACK',
    actorId: attacker.id,
    targetId: defender.id,
    message: `${attacker.name} attacks ${defender.name} (2d6+${mod}=${roll.total}, ${roll.outcome}) for ${dmg} dmg.`,
  });

  if (attacker.isPlayer && !defender.infected && !defender.exposed) {
    state.paranoia = Math.min(100, state.paranoia + 20);
  }

  applyDamage(state, defender, dmg, attacker.name);
  if (defender.alive && counterDmg > 0) {
    applyDamage(state, attacker, counterDmg, `${defender.name}'s counterattack`);
  }
}

function handlePlayerAction(state: SimState, rng: SeededRng, action: PlayerAction): void {
  const player = state.crew.macready;
  let heatedThisTurn = false;

  switch (action.type) {
    case 'MOVE': {
      const next = stepCoord(player.pos, action.dir);
      const blocker = stepBlocker(state.environment.doors, player.pos, action.dir);
      if (blocker === null) {
        player.pos = next;
        player.inVent = false;
        recordFootstep(state, player, action.dir);
        state.events.push({
          turn: state.turn,
          type: 'MOVE',
          actorId: 'macready',
          message: `MacReady moves ${action.dir} to ${getRoomNameAt(next)}.`,
        });
      } else if (blocker === 'LOCKED') {
        const door = doorBetween(player.pos, next);
        if (door) noteBlockedByLock(state, door);
      }
      break;
    }

    case 'VENT_MOVE': {
      const currentVent = getVentAt(player.pos);
      const destVent = VENT_BY_ID[action.destVentId];
      if (currentVent && destVent && currentVent.neighbors.includes(destVent.id)) {
        const roll = resolve2d6(rng, player.stats.prowess - 2, 7);
        if (roll.total >= 7) {
          player.pos = { ...destVent.coord };
          player.inVent = true;
          markVentDisturbed(state, destVent.coord);
          state.events.push({
            turn: state.turn,
            type: 'VENT',
            actorId: 'macready',
            message: `MacReady crawls through vents to ${getRoomNameAt(player.pos)}.`,
          });
        } else {
          state.events.push({
            turn: state.turn,
            type: 'VENT',
            actorId: 'macready',
            message: `MacReady snags in the duct (roll ${roll.total}) and stays put.`,
          });
        }
      }
      break;
    }

    case 'OBSERVE': {
      const target = state.crew[action.targetId];
      if (target && target.alive && !target.isPlayer && inSameRoomOrAdjacent(player.pos, target.pos)) {
        const roll = resolve2d6(rng, player.stats.logic - 2, 8);
        if (roll.passed) {
          if (target.infected) {
            target.suspicion = Math.min(100, target.suspicion + 35);
          } else {
            target.suspicion = Math.max(0, target.suspicion - 15);
          }
          state.events.push({
            turn: state.turn,
            type: 'OBSERVE',
            actorId: 'macready',
            targetId: target.id,
            message: `MacReady observes ${target.name} (${target.infected ? 'subtle anomaly noticed' : 'behavior appears normal'}).`,
          });
        }
        applyObserveForensics(state, rng, target, roll);
      }
      break;
    }

    case 'INTERROGATE': {
      interrogate(state, rng, action.targetId);
      break;
    }

    case 'ACCUSE': {
      accuse(state, rng, action.targetId);
      break;
    }

    case 'RELEASE': {
      release(state, action.targetId);
      break;
    }

    // Only a blood-test action bloodTest.ts accepts spends the turn on the wire.
    // A rejected one (no target in reach, wire not READY, ...) is an idle turn:
    // the wire cools and the walk-away cancel runs exactly as on WAIT.
    case 'BLOOD_TEST_START': {
      heatedThisTurn = startBloodTest(state, action.targetId);
      break;
    }

    case 'BLOOD_TEST_HEAT': {
      heatedThisTurn = heatBloodTestWire(state, rng);
      break;
    }

    case 'BLOOD_TEST_APPLY': {
      heatedThisTurn = applyBloodTestWire(state, rng).applied;
      break;
    }

    case 'ATTACK': {
      const target = state.crew[action.targetId];
      if (target && target.alive && !target.isPlayer) {
        resolveCombatAttack(state, rng, player, target);
      }
      break;
    }

    case 'FETCH_FUEL': {
      fetchFuel(state);
      break;
    }

    case 'REFUEL': {
      refuel(state);
      break;
    }

    case 'REPAIR_RADIO': {
      repairRadio(state, rng);
      break;
    }

    case 'CALL_RESCUE': {
      callRescue(state);
      break;
    }

    case 'REPAIR_GENERATOR': {
      if (getRoomIdAt(player.pos) === 'generator' && !state.powerOn && state.station.fuel === 0) {
        state.events.push({
          turn: state.turn,
          type: 'REPAIR',
          actorId: 'macready',
          message: 'MacReady checks the gauge: the tank is bone dry. It needs fuel first.',
        });
      } else if (getRoomIdAt(player.pos) === 'generator' && !state.powerOn) {
        const roll = resolve2d6(rng, player.stats.logic - 1, 8);
        if (roll.passed) {
          state.powerOn = true;
          state.generatorDamaged = false;
          state.events.push({
            turn: state.turn,
            type: 'REPAIR',
            actorId: 'macready',
            message: `MacReady restores generator power (roll ${roll.total}).`,
          });
        } else {
          state.events.push({
            turn: state.turn,
            type: 'REPAIR',
            actorId: 'macready',
            message: `MacReady fails to restart the generator (roll ${roll.total}).`,
          });
        }
      }
      break;
    }

    case 'DOOR': {
      applyDoorAction(state, action);
      break;
    }

    case 'WAIT': {
      break;
    }
  }

  if (!heatedThisTurn && state.bloodTest.phase !== 'IDLE') {
    coolBloodTestWire(state);
    // Cancel test if player walked away from target.
    const btTarget = state.bloodTest.targetId ? state.crew[state.bloodTest.targetId] : null;
    if (!btTarget || !btTarget.alive || !inSameRoomOrAdjacent(player.pos, btTarget.pos)) {
      state.bloodTest = createIdleBloodTest();
    }
  }
}

/**
 * One move toward `target`. Vent users hop to a neighbouring vent when that saves
 * more than two steps of walking; otherwise everyone walks the next step of the
 * shortest path around walls and furniture. A locked door on the path costs the
 * move: exposed Things smash it, everyone else unlocks it (nobody is ever stuck).
 */
function moveCrewToward(
  state: SimState,
  member: CrewMember,
  target: { x: number; y: number },
  canUseVents: boolean,
): void {
  const doors = state.environment.doors;
  if (canUseVents) {
    const vent = getVentAt(member.pos);
    if (vent) {
      let bestNeighbor = null;
      let bestDist = pathDistance(doors, member.pos, target);
      for (const nId of vent.neighbors) {
        const n = VENT_BY_ID[nId];
        if (!n) continue;
        const d = pathDistance(doors, n.coord, target);
        if (d + 2 < bestDist) {
          bestDist = d;
          bestNeighbor = n;
        }
      }
      if (bestNeighbor) {
        member.pos = { ...bestNeighbor.coord };
        member.inVent = true;
        markVentDisturbed(state, bestNeighbor.coord);
        return;
      }
    }
  }

  const next = nextStep(doors, member.pos, target);
  if (next) {
    if (next.locked && next.door) {
      forceLockedDoor(state, member, next.door);
      return;
    }
    member.pos = next.to;
    member.inVent = false;
    recordFootstep(state, member, next.dir);
    return;
  }
  // No path (target stands on furniture in an old save): a plain step if one is open.
  const dir = directionToward(member.pos, target);
  if (dir && canStep(doors, member.pos, dir)) {
    member.pos = stepCoord(member.pos, dir);
    member.inVent = false;
    recordFootstep(state, member, dir);
  }
}

/** Assimilation bonus in a blackout. */
export const DARK_BONUS = 2;
/** MacReady carries flares: the dark helps a Thing less against him. */
export const DARK_BONUS_VS_PLAYER = 1;

function attemptAssimilation(
  state: SimState,
  rng: SeededRng,
  thing: CrewMember,
  victim: CrewMember,
  bonus = 0,
): void {
  let mod = bonus;
  // In a blackout the dark favours the Thing, less so against MacReady's flares.
  if (!state.powerOn) mod += victim.isPlayer ? DARK_BONUS_VS_PLAYER : DARK_BONUS;
  if (victim.hp < victim.maxHp) mod += 1;
  if (victim.isPlayer) mod -= 1;
  if (victim.stats.prowess >= 4) mod -= 1;

  const roll = resolve2d6(rng, mod, 10);

  if (roll.passed) {
    victim.infected = true;
    victim.infectedOnTurn = state.turn;
    victim.testedHuman = false;
    victim.testedTurn = null;
    state.events.push({
      turn: state.turn,
      type: 'ASSIMILATION',
      actorId: thing.id,
      targetId: victim.id,
      message: `${victim.name} was silently assimilated in ${getRoomNameAt(victim.pos)}.`,
    });
  } else if (roll.outcome === 'PARTIAL') {
    applyDamage(state, victim, 1, `${thing.name}'s covert attack`);
    thing.suspicion = Math.min(100, thing.suspicion + 35);
    if (victim.isPlayer) {
      thing.exposed = true;
      state.paranoia = Math.min(100, state.paranoia + 15);
    }
    state.events.push({
      turn: state.turn,
      type: 'ASSIMILATION',
      actorId: thing.id,
      targetId: victim.id,
      message: `${victim.name} fights off an ambush by ${thing.name} (-1 HP).`,
    });
  } else {
    applyDamage(state, thing, 1, `${victim.name}'s defense`);
    if (victim.isPlayer) {
      thing.exposed = true;
    } else if (thing.alive) {
      const escapeVent = getNearestVent(thing.pos);
      moveCrewToward(state, thing, escapeVent.coord, true);
    }
  }
}

function stepInfectedNpc(state: SimState, rng: SeededRng, npc: CrewMember): void {
  const roomMates = getCrewInSameRoom(state, npc);
  const humansHere = roomMates.filter((c) => !c.infected);

  if (npc.exposed) {
    if (humansHere.length > 0) {
      const target = humansHere.find((h) => h.isPlayer) ?? humansHere[0]!;
      resolveCombatAttack(state, rng, npc, target);
      return;
    }
    // Hunt nearest living human, using vents to close distance.
    const humans = getLivingCrew(state).filter((c) => !c.infected);
    if (humans.length > 0) {
      humans.sort((a, b) => manhattan(npc.pos, a.pos) - manhattan(npc.pos, b.pos));
      moveCrewToward(state, npc, humans[0]!.pos, true);
    }
    return;
  }

  // Hidden Thing held for active blood test stays put unless exposed.
  if (state.bloodTest.phase !== 'IDLE' && state.bloodTest.targetId === npc.id) {
    return;
  }

  // Milestone 5: adaptive Things may flee, converge, or spring a pack ambush.
  if (isAdaptive(state)) {
    const intent = chooseAdaptiveIntent(state, npc);
    if (intent) {
      if (intent.kind === 'AMBUSH') {
        attemptAssimilation(state, rng, npc, state.crew[intent.victimId], intent.bonus);
      } else {
        moveCrewToward(state, npc, intent.to, true);
      }
      return;
    }
  }

  // Prime opportunity: isolated 1-on-1 with an uninfected human.
  if (roomMates.length === 1 && humansHere.length === 1) {
    attemptAssimilation(state, rng, npc, humansHere[0]!);
    return;
  }

  // Alone in Generator with power ON -> sabotage!
  if (getRoomIdAt(npc.pos) === 'generator' && roomMates.length === 0 && state.powerOn) {
    state.powerOn = false;
    state.generatorDamaged = rng.nextFloat() < 0.35;
    state.paranoia = Math.min(100, state.paranoia + 10);
    state.events.push({
      turn: state.turn,
      type: 'SABOTAGE',
      actorId: npc.id,
      message: 'Power cuts out across Outpost 31! The generator has been sabotaged.',
    });
    return;
  }

  // Alone with a working radio -> smash it (cuts off any hope of rescue).
  if (maybeSabotageRadio(state, npc, roomMates.length === 0)) {
    return;
  }

  // Seek isolated human prey, else head to Generator to sabotage power.
  const living = getLivingCrew(state);
  const isolatedHumans = living.filter((c) => {
    if (c.infected) return false;
    const others = getCrewInSameRoom(state, c);
    return others.length === 0;
  });

  if (isolatedHumans.length > 0) {
    isolatedHumans.sort((a, b) => manhattan(npc.pos, a.pos) - manhattan(npc.pos, b.pos));
    moveCrewToward(state, npc, isolatedHumans[0]!.pos, true);
    return;
  }

  if (state.powerOn) {
    moveCrewToward(state, npc, getRoomCenter('generator'), true);
    return;
  }

  // Otherwise drift toward nearest human via vents.
  const allHumans = living.filter((c) => !c.infected);
  if (allHumans.length > 0) {
    allHumans.sort((a, b) => manhattan(npc.pos, a.pos) - manhattan(npc.pos, b.pos));
    moveCrewToward(state, npc, allHumans[0]!.pos, true);
  }
}

function stepHumanNpc(state: SimState, rng: SeededRng, npc: CrewMember): void {
  // Stay still while MacReady is running a blood test on this crew member.
  if (state.bloodTest.phase !== 'IDLE' && state.bloodTest.targetId === npc.id) {
    return;
  }

  const roomMates = getCrewInSameRoom(state, npc);
  const exposedHere = roomMates.find((c) => c.exposed);
  if (exposedHere) {
    resolveCombatAttack(state, rng, npc, exposedHere);
    return;
  }

  // If power is out, mechanics or engineers prioritize Generator repair.
  if (!state.powerOn && (npc.id === 'childs' || npc.id === 'palmer' || state.stationTemp <= -10)) {
    if (getRoomIdAt(npc.pos) === 'generator') {
      if (state.station.fuel === 0) {
        // Dry tank: a drum from Storage is the only fix.
        mechanicTopUp(state, npc);
        return;
      }
      const roll = resolve2d6(rng, npc.stats.logic - 1, 9);
      if (roll.passed) {
        state.powerOn = true;
        state.generatorDamaged = false;
        state.events.push({
          turn: state.turn,
          type: 'REPAIR',
          actorId: npc.id,
          message: `${npc.name} restores generator power.`,
        });
      }
      return;
    }
    moveCrewToward(state, npc, getRoomCenter('generator'), false);
    return;
  }

  // Mechanics keep the tank topped up while they're at the generator.
  if ((npc.id === 'childs' || npc.id === 'palmer') && mechanicTopUp(state, npc)) {
    return;
  }

  // Move toward exposed Things if brave enough (prowess >= 3).
  const exposedElsewhere = getLivingCrew(state).find((c) => c.exposed);
  if (exposedElsewhere && npc.stats.prowess >= 3) {
    moveCrewToward(state, npc, exposedElsewhere.pos, false);
    return;
  }

  // High paranoia draws humans toward Rec Room for safety in numbers.
  if (state.paranoia >= 35 && rng.nextFloat() < 0.65) {
    moveCrewToward(state, npc, getRoomCenter('rec_room'), false);
    return;
  }

  // Deterministic patrol among Outpost 31 rooms.
  if (rng.nextFloat() < 0.5) {
    const destRoom = rng.pick(ROOMS);
    moveCrewToward(state, npc, getRoomCenter(destRoom.id), false);
  }
}

function applyThermalTick(state: SimState): void {
  burnFuel(state);
  const prevTemp = state.stationTemp;
  state.stationTemp = computeThermalDecay(
    state.stationTemp,
    state.powerOn,
    state.generatorDamaged,
    state.exteriorTemp,
  );
  stormThermalAdjustment(state, prevTemp);

  if (prevTemp > -25 && state.stationTemp <= -25) {
    state.events.push({
      turn: state.turn,
      type: 'THERMAL',
      message: `CRITICAL COLD: Station temperature dropped to ${state.stationTemp}°C.`,
    });
  }

  applyHypothermia(state, prevTemp);
}

/** Turns within which a hypothermia warning still counts as fair notice. */
const HYPOTHERMIA_WARNING_WINDOW = HYPOTHERMIA_INTERVAL;

function warnedOfHypothermia(state: SimState, id: CrewId): boolean {
  for (let i = state.events.length - 1; i >= 0; i--) {
    const e = state.events[i]!;
    if (e.turn < state.turn - HYPOTHERMIA_WARNING_WINDOW) return false;
    if (e.turn < state.turn && e.type === 'THERMAL' && e.targetId === id) return true;
  }
  return false;
}

function pushHypothermiaWarning(state: SimState, member: CrewMember): void {
  const message = member.isPlayer
    ? 'HYPOTHERMIA WARNING: MacReady can no longer feel his hands. One more stretch in this cold will kill him.'
    : `HYPOTHERMIA WARNING: ${member.name} is shaking badly and slurring. One more stretch in this cold will kill them.`;
  state.events.push({ turn: state.turn, type: 'THERMAL', targetId: member.id, message });
}

/**
 * Extreme cold inflicts hypothermia on uninfected humans every HYPOTHERMIA_INTERVAL turns.
 * Nobody dies of it unwarned: anyone whom the next strike would kill is warned the turn
 * before, and a strike that would kill someone not yet warned becomes a warning instead.
 * Warnings go by HP alone (never by infection), so a Thing at 1 HP is warned too. RNG-free.
 */
function applyHypothermia(state: SimState, prevTemp: number): void {
  if (state.stationTemp > HYPOTHERMIA_TEMP) return;
  if (prevTemp > HYPOTHERMIA_TEMP) {
    state.events.push({
      turn: state.turn,
      type: 'THERMAL',
      message: `HYPOTHERMIA RISK: Station temperature is ${state.stationTemp}°C. Exposure will cost ${HYPOTHERMIA_DAMAGE} HP every ${HYPOTHERMIA_INTERVAL} turns.`,
    });
  }
  const lethal = (m: CrewMember): boolean => m.hp <= HYPOTHERMIA_DAMAGE;
  const living = getLivingCrew(state);

  if (state.turn % HYPOTHERMIA_INTERVAL === 0) {
    const spared = new Set<CrewId>();
    for (const member of living) {
      if (lethal(member) && !warnedOfHypothermia(state, member.id)) {
        pushHypothermiaWarning(state, member);
        spared.add(member.id);
      }
    }
    for (const member of living) {
      if (!member.infected && !spared.has(member.id)) {
        applyDamage(state, member, HYPOTHERMIA_DAMAGE, 'hypothermia');
      }
    }
  } else if (nextHypothermiaTurn(state.turn) === state.turn + 1) {
    for (const member of living) {
      if (lethal(member)) pushHypothermiaWarning(state, member);
    }
  }
}

export function step(state: SimState, action: PlayerAction): SimState {
  if (state.ended) {
    return state;
  }
  const firstNewEvent = state.events.length;
  runTurn(state, action);
  // Environment: tampering marks, expiry, evidence MacReady can now see (RNG-free).
  updateEnvironment(state, firstNewEvent);
  // Environmental Forensics: physical traces MacReady watched crew leave (RNG-free).
  // Before the hive and social passes so they see any PHYSICAL contradiction it raises.
  recordPhysicalClues(state);
  // 5. Social dynamics: trust, restraints, mutiny (RNG-free).
  // Hive memory: what the Things have learned this turn (RNG-free).
  updateHive(state, firstNewEvent);
  if (!state.ended) {
    updateSocial(state, firstNewEvent);
    finalizeIfEnded(state);
  }
  // 6. Project the turn into what MacReady could perceive (RNG-free).
  perceiveTurn(state, firstNewEvent);
  return state;
}

function runTurn(state: SimState, action: PlayerAction): SimState {

  const rng = new SeededRng(state.rngState);
  state.turn += 1;

  // 0. Weather of record for this turn (own RNG stream), then ground an inbound
  //    helicopter if a blizzard is blowing on its arrival turn. Decided before
  //    anything else so a landing this turn always sees this turn's weather.
  advanceWeather(state);
  delayRescueForStorm(state);

  // 1. Player turn (MacReady).
  handlePlayerAction(state, rng, action);
  if (finalizeIfEnded(state)) {
    state.rngState = rng.state;
    return state;
  }

  // 2. Non-player crew & Thing AI turn.
  for (const id of state.crewOrder) {
    if (id === 'macready') continue;
    const npc = state.crew[id];
    if (!npc.alive) continue;
    // Tied up: no movement, no assimilation, no sabotage, no repairs.
    if (isRestrained(state, id) && !npc.exposed) continue;

    if (npc.infected) {
      stepInfectedNpc(state, rng, npc);
    } else {
      stepHumanNpc(state, rng, npc);
    }

    if (finalizeIfEnded(state)) {
      state.rngState = rng.state;
      return state;
    }
  }

  // 3. Environmental thermal decay & hypothermia.
  applyThermalTick(state);
  finalizeIfEnded(state);

  // 4. Forensic whereabouts ledger (RNG-free, so legacy seeds replay unchanged).
  recordWhereabouts(state);

  state.rngState = rng.state;
  return state;
}

export function getCrewById(state: SimState, id: CrewId): CrewMember {
  return state.crew[id];
}
