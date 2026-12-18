import { getLocalTemperature, getRoomIdAt, inSameRoomOrAdjacent } from './map';
import { averageTrustInPlayer, isRestrained, moodFromTrust, type CrewMood, type MutinyPhase } from './social';
import type { RadioStatus } from './station';
import type { EndDetail } from './gameloop';
import type {
  BloodTestState,
  Contradiction,
  Coord,
  CrewId,
  CrewMember,
  CrewStats,
  CrewStatement,
  EndReason,
  ForensicTell,
  RoomId,
  SimEvent,
  SimState,
} from './types';

/**
 * Milestone 3 — the player-observable information layer.
 *
 * The engine state holds ground truth (who is infected, where everyone is, every
 * covert act). Everything MacReady could actually know is projected here, so the
 * UI and any fair bot can render or reason without touching hidden fields.
 */

export type BloodVerdict = 'HUMAN' | 'THING';

export interface CrewSighting {
  turn: number;
  room: RoomId | null;
  pos: Coord;
}

export interface PlayerLogEntry {
  turn: number;
  type: SimEvent['type'];
  message: string;
  /** Crew member the entry is about, only when MacReady knows who it was. */
  subjectId?: CrewId;
}

export interface PerceptionState {
  log: PlayerLogEntry[];
  lastSeen: Partial<Record<CrewId, CrewSighting>>;
  bloodResults: Partial<Record<CrewId, { turn: number; verdict: BloodVerdict }>>;
  /** Turns on which MacReady saw this crew member's breath fog in the cold. */
  vaporClears: Partial<Record<CrewId, number[]>>;
  knownDead: Partial<Record<CrewId, number>>;
  /** Last turn MacReady stood in each room (fog-of-war memory). */
  roomVisits: Partial<Record<RoomId, number>>;
  /** Station gauges as MacReady last read them (each only readable in its room). */
  readings: StationReadings;
}

export interface Reading<T> {
  value: T;
  turn: number;
}

export interface StationReadings {
  fuel: Reading<number> | null;
  fuelDrums: Reading<number> | null;
  radio: Reading<RadioStatus> | null;
}

export function createEmptyReadings(): StationReadings {
  return { fuel: null, fuelDrums: null, radio: null };
}

export function createEmptyPerception(): PerceptionState {
  return {
    log: [],
    lastSeen: {},
    bloodResults: {},
    vaporClears: {},
    knownDead: {},
    roomVisits: {},
    readings: createEmptyReadings(),
  };
}

// ---------------------------------------------------------------------------
// Turn perception (called by the engine after every step)
// ---------------------------------------------------------------------------

function inSight(state: SimState, member: CrewMember): boolean {
  const player = state.crew.macready;
  if (member.isPlayer) return true;
  return player.alive && member.alive && inSameRoomOrAdjacent(player.pos, member.pos);
}

function seen(state: SimState, id: CrewId | undefined, blind: boolean): boolean {
  if (id === undefined) return false;
  if (id === 'macready') return true;
  return !blind && inSight(state, state.crew[id]);
}

function wasSilentAssimilation(state: SimState, e: SimEvent): boolean {
  if (e.type !== 'ASSIMILATION' || !e.targetId) return false;
  const victim = state.crew[e.targetId];
  return victim.infected && victim.infectedOnTurn === e.turn;
}

/**
 * Converts one engine event into what MacReady perceives, or null if he cannot.
 * `blind` treats every other crew member as out of sight (used when rebuilding
 * history from an old save, where past positions are no longer known).
 */
export function perceiveEvent(state: SimState, e: SimEvent, blind = false): PlayerLogEntry | null {
  const seen_ = (id: CrewId | undefined): boolean => seen(state, id, blind);
  const entry = (message: string, subjectId?: CrewId): PlayerLogEntry =>
    subjectId === undefined ? { turn: e.turn, type: e.type, message } : { turn: e.turn, type: e.type, message, subjectId };

  switch (e.type) {
    case 'THERMAL':
    case 'GAME_END':
      return entry(e.message);

    case 'SABOTAGE':
      // The radio is found wrecked on the next visit, not heard from across the station.
      if (e.message.includes('radio') && !seen_(e.actorId)) return null;
      return seen_(e.actorId)
        ? entry(e.message, e.actorId)
        : entry('Power cuts out across Outpost 31! Someone has been at the generator.');

    case 'REPAIR':
      if (e.actorId === 'macready') return entry(e.message, 'macready');
      if (!e.message.includes('restores')) return seen_(e.actorId) ? entry(e.message, e.actorId) : null;
      return seen_(e.actorId)
        ? entry(e.message, e.actorId)
        : entry('The generator coughs back to life. Power is restored.');

    case 'DEATH': {
      if (!e.targetId) return null;
      const name = state.crew[e.targetId].name;
      return seen_(e.targetId) || e.targetId === 'macready'
        ? entry(e.message, e.targetId)
        : entry(`${name} is found dead.`, e.targetId);
    }

    case 'ASSIMILATION':
      if (wasSilentAssimilation(state, e)) return null;
      if (e.targetId === 'macready') return entry(e.message, e.actorId);
      return seen_(e.actorId) || seen_(e.targetId) ? entry(e.message, e.actorId) : null;

    case 'ATTACK':
      if (e.actorId === 'macready' || e.targetId === 'macready') return entry(e.message, e.targetId);
      return seen_(e.actorId) || seen_(e.targetId) ? entry(e.message, e.actorId) : null;

    default:
      // MOVE, VENT, OBSERVE, BLOOD_TEST_*, INTERROGATE, CONTRADICTION, TELL:
      // all originate from MacReady's own actions.
      if (e.actorId === 'macready' || e.actorId === undefined) {
        return entry(e.message, e.targetId);
      }
      return seen_(e.actorId) ? entry(e.message, e.actorId) : null;
  }
}

/** Folds the events emitted since `fromIndex` into the player's perception. RNG-free. */
export function perceiveTurn(state: SimState, fromIndex: number, blind = false): void {
  const p = state.perception;
  const tellsThisTurn = new Set(
    state.forensics.tells.filter((t) => t.turn === state.turn).map((t) => `${t.kind}:${t.targetId}`),
  );

  for (let i = fromIndex; i < state.events.length; i++) {
    const e = state.events[i]!;
    const logged = perceiveEvent(state, e, blind);
    if (logged) p.log.push(logged);

    if (e.type === 'DEATH' && e.targetId && p.knownDead[e.targetId] === undefined) {
      p.knownDead[e.targetId] = e.turn;
    }
    if (e.type === 'BLOOD_TEST_RESULT' && e.targetId) {
      const verdict: BloodVerdict | null = e.message.startsWith('POSITIVE')
        ? 'THING'
        : e.message.startsWith('NEGATIVE')
          ? 'HUMAN'
          : null;
      if (verdict) p.bloodResults[e.targetId] = { turn: e.turn, verdict };
    }
    if (e.type === 'TELL' && e.targetId && !tellsThisTurn.has(`BREATH_VAPOR:${e.targetId}`) && e.message.includes('breath fogs')) {
      (p.vaporClears[e.targetId] ??= []).push(e.turn);
    }
  }

  const playerRoom = getRoomIdAt(state.crew.macready.pos);
  if (!blind && playerRoom !== null && state.crew.macready.alive) {
    p.roomVisits[playerRoom] = state.turn;
    if (playerRoom === 'generator') p.readings.fuel = { value: state.station.fuel, turn: state.turn };
    if (playerRoom === 'storage') p.readings.fuelDrums = { value: state.station.fuelDrums, turn: state.turn };
    if (playerRoom === 'radio_room') p.readings.radio = { value: state.station.radio, turn: state.turn };
  }

  for (const id of state.crewOrder) {
    const m = state.crew[id];
    if (!blind && !m.isPlayer && m.alive && inSight(state, m)) {
      p.lastSeen[id] = { turn: state.turn, room: getRoomIdAt(m.pos), pos: { ...m.pos } };
    }
  }
}

// ---------------------------------------------------------------------------
// Evidence scoring (public information only)
// ---------------------------------------------------------------------------

export const EVIDENCE_UNTESTED_BASE = 20;
export const EVIDENCE_STALE_PER_TURN = 2;
export const EVIDENCE_STALE_CAP = 40;
export const EVIDENCE_VAPOR_ANOMALY = 30;
export const EVIDENCE_SLIP = 15;
export const EVIDENCE_SOLO_CONTRADICTION = 25;
export const EVIDENCE_TESTIMONY_CONTRADICTION = 12;
export const EVIDENCE_VAPOR_CLEAR = 10;

/**
 * 0–100 "how worried should MacReady be" score built only from things he witnessed.
 * Evidence older than the last negative blood test is discarded.
 */
export function computeEvidenceScore(state: SimState, id: CrewId): number {
  const member = state.crew[id];
  if (member.isPlayer) return 0;
  if (member.exposed) return 100;
  const p = state.perception;
  const test = p.bloodResults[id];
  if (test?.verdict === 'THING') return 100;

  const since = test ? test.turn : -1;
  let score = test
    ? Math.min(EVIDENCE_STALE_CAP, (state.turn - test.turn) * EVIDENCE_STALE_PER_TURN)
    : EVIDENCE_UNTESTED_BASE;

  for (const t of state.forensics.tells) {
    if (t.targetId !== id || t.turn <= since) continue;
    score += t.kind === 'BREATH_VAPOR' ? EVIDENCE_VAPOR_ANOMALY : EVIDENCE_SLIP;
  }
  for (const c of state.forensics.contradictions) {
    if (c.turn <= since || !c.crewIds.includes(id)) continue;
    score += c.kind === 'TESTIMONY' ? EVIDENCE_TESTIMONY_CONTRADICTION : EVIDENCE_SOLO_CONTRADICTION;
  }
  for (const turn of p.vaporClears[id] ?? []) {
    if (turn > since) score -= EVIDENCE_VAPOR_CLEAR;
  }
  return Math.max(0, Math.min(100, score));
}

// ---------------------------------------------------------------------------
// Player view projection
// ---------------------------------------------------------------------------

export interface CrewDossier {
  id: CrewId;
  name: string;
  role: string;
  isPlayer: boolean;
  /** False only once MacReady knows of the death. */
  alive: boolean;
  inSight: boolean;
  /** Current tile, only while in sight. */
  pos: Coord | null;
  /** HP is only readable up close. */
  hp: number | null;
  maxHp: number;
  lastSeen: CrewSighting | null;
  exposed: boolean;
  bloodTest: { turn: number; verdict: BloodVerdict } | null;
  tells: ForensicTell[];
  statements: CrewStatement[];
  contradictionCount: number;
  /** Every contradiction this crew member is part of (public: MacReady found them). */
  contradictions: Contradiction[];
  /** Turns on which MacReady saw this crew member's breath fog in the cold. */
  vaporClears: number[];
  lastInterrogatedTurn: number | null;
  /** Tied up after a successful accusation (public). */
  restrained: boolean;
  evidenceScore: number;
}

export interface PlayerView {
  turn: number;
  maxTurns: number;
  powerOn: boolean;
  stationTemp: number;
  localTemp: number;
  paranoia: number;
  player: {
    pos: Coord;
    room: RoomId | null;
    hp: number;
    maxHp: number;
    stats: CrewStats;
    inVent: boolean;
  };
  crew: CrewDossier[];
  roomVisits: Partial<Record<RoomId, number>>;
  /** How the crew is treating MacReady (readable from demeanor, not exact trust). */
  crewMood: CrewMood;
  mutiny: MutinyPhase;
  station: {
    /** Public: everyone hears the wind. */
    stormActive: boolean;
    carryingFuel: boolean;
    /** Known once MacReady has called it in. */
    rescueEta: number | null;
    readings: StationReadings;
  };
  bloodTest: BloodTestState;
  log: PlayerLogEntry[];
  ended: boolean;
  endReason: EndReason | null;
  /** Milestone 7: helicopter variant of endReason (RESCUED / RESCUE_CONTAMINATED); null until the game ends. */
  endDetail: EndDetail | null;
}

/**
 * Projects ground truth into exactly what MacReady can know. The result never
 * contains `infected`, `infectedOnTurn`, the engine's hidden `suspicion`, or
 * positions of crew out of sight; it is a fresh object safe to hand to the UI.
 */
export function getPlayerView(state: SimState): PlayerView {
  const player = state.crew.macready;
  const p = state.perception;

  const crew: CrewDossier[] = state.crewOrder.map((id) => {
    const m = state.crew[id];
    const visible = inSight(state, m);
    const known = p.lastSeen[id];
    const test = p.bloodResults[id];
    return {
      id,
      name: m.name,
      role: m.role,
      isPlayer: m.isPlayer,
      alive: m.isPlayer ? m.alive : p.knownDead[id] === undefined,
      inSight: visible,
      pos: visible ? { ...m.pos } : null,
      hp: visible ? m.hp : null,
      maxHp: m.maxHp,
      lastSeen: known ? { turn: known.turn, room: known.room, pos: { ...known.pos } } : null,
      exposed: m.exposed,
      bloodTest: test ? { ...test } : null,
      tells: state.forensics.tells.filter((t) => t.targetId === id).map((t) => ({ ...t })),
      statements: state.forensics.statements
        .filter((s) => s.speakerId === id)
        .map((s) => ({ ...s, claimedCompanions: [...s.claimedCompanions] })),
      contradictionCount: state.forensics.contradictions.filter((c) => c.crewIds.includes(id)).length,
      contradictions: state.forensics.contradictions
        .filter((c) => c.crewIds.includes(id))
        .map((c) => ({ ...c, crewIds: [...c.crewIds] })),
      vaporClears: [...(p.vaporClears[id] ?? [])],
      lastInterrogatedTurn: state.forensics.lastInterrogatedTurn[id] ?? null,
      restrained: isRestrained(state, id),
      evidenceScore: computeEvidenceScore(state, id),
    };
  });

  return {
    turn: state.turn,
    maxTurns: state.maxTurns,
    powerOn: state.powerOn,
    stationTemp: state.stationTemp,
    localTemp: getLocalTemperature(state.stationTemp, player.pos),
    paranoia: state.paranoia,
    player: {
      pos: { ...player.pos },
      room: getRoomIdAt(player.pos),
      hp: player.hp,
      maxHp: player.maxHp,
      stats: { ...player.stats },
      inVent: player.inVent,
    },
    crew,
    roomVisits: { ...p.roomVisits },
    crewMood: moodFromTrust(averageTrustInPlayer(state)),
    mutiny: state.social.mutiny,
    station: {
      stormActive: state.station.stormActive,
      carryingFuel: state.station.carryingFuel,
      rescueEta: state.station.rescueEta,
      readings: {
        fuel: p.readings.fuel ? { ...p.readings.fuel } : null,
        fuelDrums: p.readings.fuelDrums ? { ...p.readings.fuelDrums } : null,
        radio: p.readings.radio ? { ...p.readings.radio } : null,
      },
    },
    bloodTest: { ...state.bloodTest },
    log: p.log.map((l) => ({ ...l })),
    ended: state.ended,
    endReason: state.endReason,
    endDetail: state.ended ? state.endDetail : null,
  };
}

// ---------------------------------------------------------------------------
// Evidence receipt (UI helper)
// ---------------------------------------------------------------------------

export type EvidenceReceiptKind = 'CONTRADICTION' | 'TELL' | 'BLOOD_TEST_RESULT' | 'VAPOR_CLEAR' | 'STATEMENT';

/** Higher is more damning. Ranking order: CONTRADICTION, TELL, BLOOD_TEST_RESULT, then the rest. */
export const EVIDENCE_SEVERITY: Record<EvidenceReceiptKind, number> = {
  CONTRADICTION: 3,
  TELL: 2,
  BLOOD_TEST_RESULT: 1,
  VAPOR_CLEAR: 0,
  STATEMENT: 0,
};

export interface EvidenceReceiptItem {
  kind: EvidenceReceiptKind;
  severity: number;
  turn: number;
  /** Positive points toward suspicion, negative toward clearing (mirrors evidenceScore). */
  weight: number;
  text: string;
}

/**
 * Builds a ranked, player-safe evidence receipt for one dossier from `getPlayerView`.
 * Sorted by severity (desc), then most recent first. Pure: no state access, no RNG.
 */
export function buildEvidenceReceipt(dossier: CrewDossier): EvidenceReceiptItem[] {
  const items: EvidenceReceiptItem[] = [];
  for (const c of dossier.contradictions) {
    items.push({
      kind: 'CONTRADICTION',
      severity: EVIDENCE_SEVERITY.CONTRADICTION,
      turn: c.turn,
      weight: c.kind === 'TESTIMONY' ? EVIDENCE_TESTIMONY_CONTRADICTION : EVIDENCE_SOLO_CONTRADICTION,
      text: `${c.kind}: ${c.message}`,
    });
  }
  for (const t of dossier.tells) {
    items.push({
      kind: 'TELL',
      severity: EVIDENCE_SEVERITY.TELL,
      turn: t.turn,
      weight: t.kind === 'BREATH_VAPOR' ? EVIDENCE_VAPOR_ANOMALY : EVIDENCE_SLIP,
      text: t.detail,
    });
  }
  if (dossier.bloodTest) {
    const thing = dossier.bloodTest.verdict === 'THING';
    items.push({
      kind: 'BLOOD_TEST_RESULT',
      severity: EVIDENCE_SEVERITY.BLOOD_TEST_RESULT,
      turn: dossier.bloodTest.turn,
      weight: thing ? 100 : -100,
      text: thing ? `Blood test POSITIVE (turn ${dossier.bloodTest.turn}).` : `Blood test negative (turn ${dossier.bloodTest.turn}).`,
    });
  }
  for (const turn of dossier.vaporClears) {
    items.push({
      kind: 'VAPOR_CLEAR',
      severity: EVIDENCE_SEVERITY.VAPOR_CLEAR,
      turn,
      weight: -EVIDENCE_VAPOR_CLEAR,
      text: `${dossier.name}'s breath fogged in the cold (turn ${turn}).`,
    });
  }
  for (const s of dossier.statements) {
    items.push({ kind: 'STATEMENT', severity: EVIDENCE_SEVERITY.STATEMENT, turn: s.turn, weight: 0, text: s.text });
  }
  return items.sort((a, b) => b.severity - a.severity || b.turn - a.turn);
}
