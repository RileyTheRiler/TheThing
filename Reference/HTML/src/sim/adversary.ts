import { getLocalTemperature, openlyAdjacent, getRoomCenter, getRoomIdAt, inSameRoomOrAdjacent, manhattan, ROOM_BY_ID } from './map';
import type { CrewId, CrewMember, RoomId, SimState } from './types';

/**
 * Milestone 5 — adaptive adversary.
 *
 * In `adaptive` mode the Things share a hive memory of what MacReady has shown
 * them and change tactics in response:
 * - Wire avoidance: once they've seen the copper-wire test, hidden Things leave
 *   the room when MacReady starts heating the wire on someone else.
 * - Cold avoidance: once a Thing has been caught by breath vapor, hidden Things
 *   stay out of freezing rooms whenever MacReady is close.
 * - Pack ambush: when MacReady is alone, nearby hidden Things converge on him,
 *   and two or more together jump him with a bonus.
 * - Alibi discipline: each time a Thing is caught in a contradiction the hive's
 *   lies get tighter (stop claiming MacReady's room, keep stories consistent,
 *   stop naming companions).
 *
 * `classic` mode (the default) leaves Milestone 1–4 behaviour and RNG streams untouched.
 * The hive memory is ground truth: it is never part of the PlayerView.
 */

export type AdversaryMode = 'classic' | 'adaptive';

export interface HiveMemory {
  mode: AdversaryMode;
  /** Blood tests the Things have watched MacReady start. */
  testsSeen: number;
  /** A Thing has been caught by the breath-vapor tell. */
  vaporLearned: boolean;
  /** 0–3: how disciplined the Things' lies have become. */
  alibiDiscipline: number;
}

export const MAX_ALIBI_DISCIPLINE = 3;
export const PACK_AMBUSH_BONUS = 1;
export const PACK_CONVERGE_RANGE = 10;
export const COLD_AVOID_RANGE = 6;

export function createHiveMemory(mode: AdversaryMode = 'classic'): HiveMemory {
  return { mode, testsSeen: 0, vaporLearned: false, alibiDiscipline: 0 };
}

export function isAdaptive(state: SimState): boolean {
  return state.adversary.mode === 'adaptive';
}

/** Folds the turn's events into the hive memory. RNG-free; runs in every mode. */
export function updateHive(state: SimState, fromIndex: number): void {
  const hive = state.adversary;
  for (let i = fromIndex; i < state.events.length; i++) {
    const e = state.events[i]!;
    if (e.type === 'BLOOD_TEST_START') hive.testsSeen += 1;
    if (e.type === 'CONTRADICTION') {
      // Only lessons the Things can learn from: one of their own was caught.
      const caught = state.forensics.contradictions.some(
        (c) => c.turn === e.turn && c.crewIds.some((id) => state.crew[id].infected),
      );
      if (caught) hive.alibiDiscipline = Math.min(MAX_ALIBI_DISCIPLINE, hive.alibiDiscipline + 1);
    }
  }
  if (state.forensics.tells.some((t) => t.turn === state.turn && t.kind === 'BREATH_VAPOR')) {
    hive.vaporLearned = true;
  }
}

// ---------------------------------------------------------------------------
// Tactical decisions (pure; the engine performs the moves)
// ---------------------------------------------------------------------------

export type AdaptiveIntent =
  | { kind: 'FLEE'; to: { x: number; y: number } }
  | { kind: 'CONVERGE'; to: { x: number; y: number } }
  | { kind: 'AMBUSH'; victimId: CrewId; bonus: number }
  | null;

const WARM_ROOMS: readonly RoomId[] = ['generator', 'rec_room', 'mess_hall', 'infirmary', 'sleeping_quarters'];

function hiddenThings(state: SimState): CrewMember[] {
  return state.crewOrder
    .map((id) => state.crew[id])
    .filter((m) => m.alive && m.infected && !m.exposed && state.social.restrained[m.id] === undefined);
}

function roomMatesOf(state: SimState, m: CrewMember): CrewMember[] {
  const room = getRoomIdAt(m.pos);
  return state.crewOrder
    .map((id) => state.crew[id])
    .filter(
      (o) =>
        o.id !== m.id &&
        o.alive &&
        (room !== null ? getRoomIdAt(o.pos) === room : openlyAdjacent(o.pos, m.pos)),
    );
}

/** Farthest-from-MacReady room centre, preferring warm rooms. */
function retreatPoint(state: SimState, from: CrewMember, warmOnly: boolean): { x: number; y: number } {
  const player = state.crew.macready;
  const playerRoom = getRoomIdAt(player.pos);
  const rooms = (warmOnly ? WARM_ROOMS : (Object.keys(ROOM_BY_ID) as RoomId[])).filter((r) => r !== playerRoom);
  let best = rooms[0]!;
  let bestScore = -Infinity;
  for (const r of rooms) {
    const c = getRoomCenter(r);
    // Away from MacReady, but not across the whole station.
    const score = manhattan(c, player.pos) - 0.5 * manhattan(c, from.pos);
    if (score > bestScore) {
      bestScore = score;
      best = r;
    }
  }
  return getRoomCenter(best);
}

/**
 * Decides an adaptive override for a hidden Thing this turn, or null to fall
 * back to the classic behaviour. Never called in classic mode.
 */
export function chooseAdaptiveIntent(state: SimState, npc: CrewMember): AdaptiveIntent {
  const hive = state.adversary;
  const player = state.crew.macready;
  if (!player.alive || npc.exposed || !npc.infected) return null;

  // Endgame: MacReady is the last human. Nothing is left to hide from or protect,
  // so the hive stops fleeing and hunts him the classic way (with walls, a Thing
  // that kept fleeing could otherwise dodge him through the vents until the clock ran out).
  const otherHumans = state.crewOrder.some((id) => id !== 'macready' && state.crew[id].alive && !state.crew[id].infected);
  if (!otherHumans) return null;

  const nearPlayer = inSameRoomOrAdjacent(npc.pos, player.pos);

  // 1. Wire avoidance.
  if (
    hive.testsSeen > 0 &&
    state.bloodTest.phase !== 'IDLE' &&
    state.bloodTest.targetId !== npc.id &&
    nearPlayer
  ) {
    return { kind: 'FLEE', to: retreatPoint(state, npc, false) };
  }

  // 2. Cold avoidance.
  if (
    hive.vaporLearned &&
    getLocalTemperature(state.stationTemp, npc.pos) <= 0 &&
    manhattan(npc.pos, player.pos) <= COLD_AVOID_RANGE
  ) {
    return { kind: 'FLEE', to: retreatPoint(state, npc, true) };
  }

  // 3. Pack ambush on a lone MacReady.
  const pack = hiddenThings(state);
  if (pack.length >= 2) {
    const mates = roomMatesOf(state, npc);
    const humansHere = mates.filter((m) => !m.infected);
    const thingsHere = mates.filter((m) => m.infected && !m.exposed);
    if (humansHere.length === 1 && humansHere[0]!.isPlayer && thingsHere.length >= 1) {
      return { kind: 'AMBUSH', victimId: 'macready', bonus: PACK_AMBUSH_BONUS };
    }
    const playerAlone = roomMatesOf(state, player).every((m) => m.infected && !m.exposed);
    if (playerAlone && getRoomIdAt(player.pos) !== null && manhattan(npc.pos, player.pos) <= PACK_CONVERGE_RANGE) {
      return { kind: 'CONVERGE', to: { ...player.pos } };
    }
  }

  return null;
}

/**
 * Alibi discipline: adjusts a Thing's fabricated claim so it avoids the kinds
 * of contradictions the hive has learned to fear. Returns the candidate rooms
 * a lie may name and whether to name companions at all.
 */
export function disciplinedLie(
  state: SimState,
  speaker: CrewId,
  aboutTurn: number,
  actualRoom: RoomId | null,
  playerRoomThen: RoomId | null | undefined,
): { rooms: RoomId[]; fixedRoom: RoomId | null; allowCompanions: boolean } {
  const d = isAdaptive(state) ? state.adversary.alibiDiscipline : 0;
  let rooms = (Object.keys(ROOM_BY_ID) as RoomId[]).filter((r) => r !== actualRoom && r !== 'generator');
  if (d >= 1 && playerRoomThen) {
    const filtered = rooms.filter((r) => r !== playerRoomThen);
    if (filtered.length > 0) rooms = filtered;
  }
  let fixedRoom: RoomId | null = null;
  if (d >= 2) {
    const prior = state.forensics.statements.find((s) => s.speakerId === speaker && s.aboutTurn === aboutTurn);
    if (prior && prior.claimedRoom !== null) fixedRoom = prior.claimedRoom;
  }
  return { rooms, fixedRoom, allowCompanions: d < MAX_ALIBI_DISCIPLINE };
}
