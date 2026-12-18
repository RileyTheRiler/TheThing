import { getRoomNameAt, inSameRoomOrAdjacent } from './map';
import { computeEvidenceScore } from './perception';
import { resolve2d6, type SeededRng } from './rng';
import type { CrewId, CrewMember, SimState } from './types';

/**
 * Milestone 4 — social dynamics.
 *
 * Every crew member keeps a private trust score (0–100) toward every other one.
 * MacReady can ACCUSE someone in front of witnesses; persuasive accusations get
 * the suspect tied up (RESTRAINED), and a restrained crew member cannot act until
 * the blood test exposes them or MacReady RELEASEs them. Accusations that fall
 * flat, or attacks on people who look human, cost MacReady the crew's trust,
 * and if that trust collapses the crew mutinies and ties *him* up.
 *
 * Trust updates are RNG-free; only the ACCUSE roll consumes the seeded RNG.
 */

export type MutinyPhase = 'NONE' | 'WARNING' | 'MUTINY';
export type CrewMood = 'hostile' | 'wary' | 'guarded' | 'steady' | 'trusting';

export interface SocialState {
  /** trust[observer][subject], 0–100. */
  trust: Record<CrewId, Partial<Record<CrewId, number>>>;
  /** Turn each crew member was restrained (absent = free). */
  restrained: Partial<Record<CrewId, number>>;
  mutiny: MutinyPhase;
}

export const TRUST_DEFAULT = 50;
export const MUTINY_WARNING_TRUST = 35;
export const MUTINY_TRUST = 20;
export const RESTRAIN_TRUST = 30;
/** Milestone 9: evidence at which MacReady can tie someone up with no witnesses. */
export const SOLO_RESTRAIN_EVIDENCE = 50;

export const TRUST_ACCUSE_SUCCESS = 25;
export const TRUST_ACCUSE_BACKFIRE = 12;
export const TRUST_ACCUSE_CLEARED_BACKFIRE = 20;
export const TRUST_ATTACK_WITNESSED = 25;
export const TRUST_ATTACK_HEARD = 10;
export const TRUST_NEGATIVE_TEST = 15;
export const TRUST_TEST_CREDIT = 5;

/** Deterministic starting biases, echoing the prototype's station politics. */
const INITIAL_BIASES: readonly [CrewId, CrewId, number][] = [
  ['garry', 'macready', 40],
  ['childs', 'macready', 40],
  ['macready', 'childs', 40],
  ['palmer', 'macready', 60],
  ['norris', 'macready', 55],
  ['copper', 'garry', 60],
  ['blair', 'fuchs', 65],
  ['fuchs', 'blair', 65],
  ['childs', 'palmer', 60],
  ['palmer', 'childs', 60],
];

export function createInitialSocial(crewIds: readonly CrewId[]): SocialState {
  const trust = {} as Record<CrewId, Partial<Record<CrewId, number>>>;
  for (const a of crewIds) {
    trust[a] = {};
    for (const b of crewIds) {
      if (a !== b) trust[a]![b] = TRUST_DEFAULT;
    }
  }
  for (const [a, b, v] of INITIAL_BIASES) {
    if (trust[a] && a !== b) trust[a]![b] = v;
  }
  return { trust, restrained: {}, mutiny: 'NONE' };
}

const clamp = (v: number): number => Math.max(0, Math.min(100, v));

export function getTrust(state: SimState, observer: CrewId, subject: CrewId): number {
  return state.social.trust[observer]?.[subject] ?? TRUST_DEFAULT;
}

export function adjustTrust(state: SimState, observer: CrewId, subject: CrewId, delta: number): void {
  if (observer === subject) return;
  const row = (state.social.trust[observer] ??= {});
  row[subject] = clamp((row[subject] ?? TRUST_DEFAULT) + delta);
}

export function isRestrained(state: SimState, id: CrewId): boolean {
  return state.social.restrained[id] !== undefined;
}

/** Crew whose opinion of MacReady counts: alive, free, not openly a Thing. */
function voters(state: SimState): CrewMember[] {
  return state.crewOrder
    .map((id) => state.crew[id])
    .filter((m) => !m.isPlayer && m.alive && !m.exposed && !isRestrained(state, m.id));
}

export function averageTrustInPlayer(state: SimState): number {
  const v = voters(state);
  if (v.length === 0) return TRUST_DEFAULT;
  return v.reduce((sum, m) => sum + getTrust(state, m.id, 'macready'), 0) / v.length;
}

export function moodFromTrust(trust: number): CrewMood {
  if (trust < MUTINY_TRUST) return 'hostile';
  if (trust < 40) return 'wary';
  if (trust < 60) return 'guarded';
  if (trust < 80) return 'steady';
  return 'trusting';
}

/** Living crew who can see what MacReady does right now (same room, or adjacent in corridors). */
function witnessesOf(state: SimState, exclude: CrewId[]): CrewMember[] {
  const player = state.crew.macready;
  return voters(state).filter((m) => !exclude.includes(m.id) && inSameRoomOrAdjacent(player.pos, m.pos));
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function accuseModifier(state: SimState, targetId: CrewId): number {
  const evidence = computeEvidenceScore(state, targetId);
  let mod = 0;
  if (evidence >= 80) mod += 2;
  else if (evidence >= 50) mod += 1;
  else if (evidence < 25) mod -= 2;
  const test = state.perception.bloodResults[targetId];
  if (test?.verdict === 'HUMAN' && state.turn - test.turn <= 10) mod -= 3;
  return mod;
}

/**
 * ACCUSE: 2d6 + (influence - 2) + evidence modifier vs 8, in front of witnesses.
 * - Pass: witnesses lose trust in the target. If someone is there to help and the
 *   witnesses' average trust in the target falls below RESTRAIN_TRUST (or on a
 *   CRITICAL), the target is restrained.
 * - Fail: witnesses lose trust in MacReady (more if the target was just cleared).
 */
export function accuse(state: SimState, rng: SeededRng, targetId: CrewId): boolean {
  const player = state.crew.macready;
  const target = state.crew[targetId];
  if (!player.alive || !target || !target.alive || target.isPlayer || target.exposed) return false;
  if (isRestrained(state, targetId)) return false;
  if (!inSameRoomOrAdjacent(player.pos, target.pos)) return false;

  const witnesses = witnessesOf(state, [targetId]);
  const evidenceMod = accuseModifier(state, targetId);
  const roll = resolve2d6(rng, player.stats.influence - 2 + evidenceMod, 8);
  state.paranoia = Math.min(100, state.paranoia + 5);

  if (roll.passed) {
    for (const w of witnesses) adjustTrust(state, w.id, targetId, -TRUST_ACCUSE_SUCCESS);
    const avg =
      witnesses.length === 0
        ? TRUST_DEFAULT
        : witnesses.reduce((s, w) => s + getTrust(state, w.id, targetId), 0) / witnesses.length;
    // Alone, MacReady can still tie up someone the evidence damns, at flamethrower point.
    const restrain =
      witnesses.length > 0
        ? avg < RESTRAIN_TRUST || roll.outcome === 'CRITICAL'
        : computeEvidenceScore(state, targetId) >= SOLO_RESTRAIN_EVIDENCE;
    state.events.push({
      turn: state.turn,
      type: 'ACCUSE',
      actorId: 'macready',
      targetId,
      message:
        witnesses.length === 0
          ? restrain
            ? `MacReady levels the flamethrower at ${target.name}. Nobody else is here, but the evidence is enough (2d6=${roll.total}).`
            : `MacReady accuses ${target.name}, but there is no one here to back him up (2d6=${roll.total}).`
          : `MacReady accuses ${target.name}. ${witnesses.map((w) => w.name).join(', ')} ${witnesses.length === 1 ? 'is' : 'are'} convinced (2d6=${roll.total}).`,
    });
    if (restrain) {
      state.social.restrained[targetId] = state.turn;
      state.events.push({
        turn: state.turn,
        type: 'RESTRAIN',
        actorId: 'macready',
        targetId,
        message: `${target.name} is tied to a chair (${getRoomNameAt(target.pos)}).`,
      });
    }
  } else {
    const cleared = accuseModifier(state, targetId) <= -3;
    const penalty = cleared ? TRUST_ACCUSE_CLEARED_BACKFIRE : TRUST_ACCUSE_BACKFIRE;
    for (const w of witnesses) {
      adjustTrust(state, w.id, 'macready', -penalty);
      adjustTrust(state, w.id, targetId, 5);
    }
    adjustTrust(state, targetId, 'macready', -penalty);
    state.events.push({
      turn: state.turn,
      type: 'ACCUSE',
      actorId: 'macready',
      targetId,
      message: `MacReady accuses ${target.name}. Nobody buys it (2d6=${roll.total}).`,
    });
  }
  return true;
}

/** RELEASE: untie a restrained crew member MacReady can reach. Always succeeds. */
export function release(state: SimState, targetId: CrewId): boolean {
  const target = state.crew[targetId];
  if (!target || !target.alive || !isRestrained(state, targetId)) return false;
  if (!inSameRoomOrAdjacent(state.crew.macready.pos, target.pos)) return false;
  delete state.social.restrained[targetId];
  adjustTrust(state, targetId, 'macready', 10);
  state.events.push({
    turn: state.turn,
    type: 'RESTRAIN',
    actorId: 'macready',
    targetId,
    message: `MacReady cuts ${target.name} loose.`,
  });
  return true;
}

// ---------------------------------------------------------------------------
// Per-turn social update (RNG-free)
// ---------------------------------------------------------------------------

/**
 * Folds the turn's events into the trust matrix, frees anyone who was exposed,
 * and advances the mutiny track. Returns true if the crew restrains MacReady.
 */
export function updateSocial(state: SimState, fromIndex: number): boolean {
  for (let i = fromIndex; i < state.events.length; i++) {
    const e = state.events[i]!;

    if (e.type === 'ATTACK' && e.actorId === 'macready' && e.targetId) {
      const target = state.crew[e.targetId];
      if (!target.exposed) {
        const seenBy = new Set(witnessesOf(state, [e.targetId]).map((w) => w.id));
        for (const m of voters(state)) {
          if (m.id === e.targetId) continue;
          adjustTrust(state, m.id, 'macready', seenBy.has(m.id) ? -TRUST_ATTACK_WITNESSED : -TRUST_ATTACK_HEARD);
        }
        adjustTrust(state, e.targetId, 'macready', -TRUST_ATTACK_WITNESSED);
      }
    }

    if (e.type === 'BLOOD_TEST_RESULT' && e.targetId) {
      const positive = e.message.startsWith('POSITIVE');
      for (const id of state.crewOrder) {
        if (id === e.targetId) continue;
        if (positive) {
          adjustTrust(state, id, e.targetId, -100);
        } else {
          adjustTrust(state, id, e.targetId, TRUST_NEGATIVE_TEST);
        }
        if (id !== 'macready') adjustTrust(state, id, 'macready', TRUST_TEST_CREDIT);
      }
    }
  }

  // An exposed Thing tears through its bonds.
  for (const id of state.crewOrder) {
    const m = state.crew[id];
    if (isRestrained(state, id) && (m.exposed || !m.alive)) {
      delete state.social.restrained[id];
      if (m.alive) {
        state.events.push({
          turn: state.turn,
          type: 'RESTRAIN',
          targetId: id,
          message: `${m.name} tears free of the ropes!`,
        });
      }
    }
  }

  // Mutiny track.
  const avg = averageTrustInPlayer(state);
  if (avg < MUTINY_TRUST && voters(state).length >= 2) {
    if (state.social.mutiny !== 'MUTINY') {
      state.social.mutiny = 'MUTINY';
      state.events.push({
        turn: state.turn,
        type: 'MUTINY',
        message: 'The crew has had enough. They wrestle MacReady to the floor and tie him up.',
      });
    }
    return true;
  }
  if (avg < MUTINY_WARNING_TRUST && state.social.mutiny === 'NONE') {
    state.social.mutiny = 'WARNING';
    state.events.push({
      turn: state.turn,
      type: 'MUTINY',
      message: 'Conversations stop when MacReady walks in. Someone has moved the flamethrower.',
    });
  } else if (avg >= MUTINY_WARNING_TRUST && state.social.mutiny === 'WARNING') {
    state.social.mutiny = 'NONE';
  }
  return false;
}

export function restrainedIds(state: SimState): CrewId[] {
  return state.crewOrder.filter((id) => isRestrained(state, id));
}
