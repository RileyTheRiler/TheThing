import {
  getLocalTemperature,
  getRoomIdAt,
  HYPOTHERMIA_DAMAGE,
  HYPOTHERMIA_TEMP,
  inSameRoomOrAdjacent,
  manhattan,
  nextHypothermiaTurn,
  ROOM_BY_ID,
  tileIndex,
} from './map';
import {
  FOOTPRINT_TTL,
  playerVisibleTiles,
  publicEvidenceId,
  type DoorState,
  type EvidenceView,
  type Tread,
} from './environment';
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
  Direction,
  EndReason,
  ForensicTell,
  PhysicalClue,
  PhysicalClueKind,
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
  /**
   * MacReady has since had that spot in sight without them in it: the trail is
   * cold. (Saves before v8 load this as false.)
   */
  searched: boolean;
}

export interface PlayerLogEntry {
  turn: number;
  type: SimEvent['type'];
  message: string;
  /** Crew member the entry is about, only when MacReady knows who it was. */
  subjectId?: CrewId;
}

/**
 * How word of a death reached MacReady.
 * - WITNESSED: he saw it happen (or it was his own death).
 * - INTERCOM: a crew member at the scene called it in over the station intercom (power on).
 * - RUNNER: power is out, so the crew member at the scene ran to tell him.
 * - ROLL_CALL: nobody was near; the victim missed the head count and was found where they fell.
 */
export type DeathReportMethod = 'WITNESSED' | 'INTERCOM' | 'RUNNER' | 'ROLL_CALL';

/**
 * Public account of one death. Only facts MacReady could know: the killer and the
 * cause are named only when he witnessed it, and an unwitnessed death never says
 * who (or what) did it, or whether the victim was human.
 */
export interface DeathReport {
  victimId: CrewId;
  /** Turn the death became known (deaths are found the turn they happen). */
  turn: number;
  witnessed: boolean;
  /** Crew MacReady saw at the scene (himself included); empty when unwitnessed. */
  witnesses: CrewId[];
  /** Where the body lies. room null = corridor. */
  location: { room: RoomId | null; roomName: string; pos: Coord };
  /** Who found the body and raised the alarm; null for a roll-call discovery. */
  discovererId: CrewId | null;
  method: DeathReportMethod;
  /** How they died, only when witnessed (else null: undetermined). */
  cause: string | null;
  message: string;
}

export interface PerceptionState {
  log: PlayerLogEntry[];
  /** Milestone 10: one public report per known death, in discovery order. */
  deathReports: DeathReport[];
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
    deathReports: [],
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
  if (!player.alive || !member.alive) return false;
  // Same room or within reach as before, plus anything in line of sight
  // (through open doors and down corridors; closed doors and walls block it).
  return inSameRoomOrAdjacent(player.pos, member.pos) || playerVisibleTiles(state).has(tileIndex(member.pos));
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
      // Personal hypothermia warnings: MacReady feels his own; others only if he can see them.
      if (e.targetId && e.targetId !== 'macready' && !seen_(e.targetId)) return null;
      return entry(e.message, e.targetId);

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
      return entry(buildDeathReport(state, e, blind).message, e.targetId);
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

// ---------------------------------------------------------------------------
// Death reports
// ---------------------------------------------------------------------------

function crewNear(state: SimState, pos: Coord, exclude: CrewId): CrewMember[] {
  return state.crewOrder
    .map((id) => state.crew[id])
    .filter((m) => m.id !== exclude && m.alive && inSameRoomOrAdjacent(m.pos, pos));
}

/**
 * Builds the public report for one DEATH event, from end-of-turn positions (the
 * body does not move). RNG-free and never reads `infected`, so the choice of
 * discoverer cannot hint at who is a Thing. `blind` (old-save rebuild) assumes
 * nobody's position but the body's is known.
 */
export function buildDeathReport(state: SimState, e: SimEvent, blind = false): DeathReport {
  const victimId = e.targetId!;
  const victim = state.crew[victimId];
  const player = state.crew.macready;
  const body = { ...victim.pos };
  const room = getRoomIdAt(body);
  const roomName = room ? ROOM_BY_ID[room].name : 'a corridor';
  const location = { room, roomName, pos: body };

  const witnessed =
    victimId === 'macready' || (!blind && player.alive && inSameRoomOrAdjacent(player.pos, body));
  if (witnessed) {
    // MacReady first, then everyone he could see standing at the scene.
    const others = blind
      ? []
      : crewNear(state, body, victimId).filter((m) => !m.isPlayer && inSameRoomOrAdjacent(player.pos, m.pos));
    const witnesses: CrewId[] = ['macready', ...others.map((m) => m.id)];
    return {
      victimId,
      turn: e.turn,
      witnessed: true,
      witnesses,
      location,
      discovererId: 'macready',
      method: 'WITNESSED',
      cause: e.message,
      message: e.message,
    };
  }

  // Someone at the scene finds the body: nearest first, ties in crew order.
  const finders = blind
    ? []
    : crewNear(state, body, victimId)
        .filter((m) => !m.isPlayer && !isRestrained(state, m.id))
        .sort((a, b) => manhattan(a.pos, body) - manhattan(b.pos, body));
  const finder = finders[0];
  const where = room ? `in the ${roomName}` : 'in a corridor';
  if (finder) {
    const method: DeathReportMethod = state.powerOn ? 'INTERCOM' : 'RUNNER';
    const how = method === 'INTERCOM' ? 'over the intercom' : 'out of breath, having run through the dark';
    return {
      victimId,
      turn: e.turn,
      witnessed: false,
      witnesses: [],
      location,
      discovererId: finder.id,
      method,
      cause: null,
      message: `${finder.name} reports ${how}: ${victim.name} is found dead ${where}.`,
    };
  }
  return {
    victimId,
    turn: e.turn,
    witnessed: false,
    witnesses: [],
    location,
    discovererId: null,
    method: 'ROLL_CALL',
    cause: null,
    message: `${victim.name} misses the head count and is found dead ${where}.`,
  };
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
      p.deathReports.push(buildDeathReport(state, e, blind));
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
      p.lastSeen[id] = { turn: state.turn, room: getRoomIdAt(m.pos), pos: { ...m.pos }, searched: false };
    }
  }
  // Last-known spots MacReady can see now, with nobody there, are searched.
  if (!blind && state.crew.macready.alive) {
    const visible = playerVisibleTiles(state);
    for (const id of state.crewOrder) {
      const s = p.lastSeen[id];
      if (s && s.turn < state.turn && !s.searched && visible.has(tileIndex(s.pos))) s.searched = true;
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
/** Environmental Forensics: seen climbing out of a vent, or alone over fresh sabotage. */
export const EVIDENCE_VENT_EXIT = 25;
export const EVIDENCE_TAMPERING_SCENE = 25;

/**
 * Evidence points for one physical clue. Snow and blood tracks are neutral on their
 * own (people go to the Kennel, people get hurt): they only count once a statement
 * contradicts them, which scores as a PHYSICAL contradiction.
 */
export const PHYSICAL_CLUE_WEIGHT: Record<PhysicalClueKind, number> = {
  SNOW_TRACKS: 0,
  BLOOD_TRAIL: 0,
  VENT_EXIT: EVIDENCE_VENT_EXIT,
  TAMPERING_SCENE: EVIDENCE_TAMPERING_SCENE,
};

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
  for (const clue of state.forensics.physical) {
    if (clue.crewId !== id || clue.turn <= since) continue;
    score += PHYSICAL_CLUE_WEIGHT[clue.kind];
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
  /**
   * Within reach: same room, or the next tile with no wall between. Observe,
   * question, test, accuse and attack need reach; sight alone (down a corridor,
   * through an open door) only shows where someone is.
   */
  inReach: boolean;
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
  /**
   * Environmental Forensics: physical traces MacReady watched this crew member leave
   * (snowy or bloody tracks into a new area, climbing out of a vent, standing over
   * fresh sabotage), oldest first. Public: built only from what was in his sight.
   */
  physicalClues: PhysicalClue[];
  lastInterrogatedTurn: number | null;
  /** Tied up after a successful accusation (public). */
  restrained: boolean;
  evidenceScore: number;
}

export interface HypothermiaOutlook {
  /** Station temperature is at or below HYPOTHERMIA_TEMP. */
  active: boolean;
  /** Turn of the next exposure strike while active, else null. */
  nextStrikeTurn: number | null;
  /** The next strike would kill MacReady (he has been, or is being, warned). */
  lethalForPlayer: boolean;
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
  /** Milestone 10: public death reports (witnesses, body location, discoverer, method). */
  deathReports: DeathReport[];
  /** Milestone 10: public cold-exposure outlook, read off the station thermometer. */
  hypothermia: HypothermiaOutlook;
  /** Environmental Simulation: every door's state (public: the station door board). */
  doors: Record<string, DoorState>;
  /**
   * Environmental Forensics: evidence MacReady has found and that still exists (same
   * items as getEnvironmentView().evidence; never says who caused it).
   */
  evidence: EvidenceView[];
  /** Environmental Forensics: footprints on tiles MacReady can see now, oldest first. */
  tracks: TrackView[];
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
      inReach: !m.isPlayer && visible && inSameRoomOrAdjacent(player.pos, m.pos),
      pos: visible ? { ...m.pos } : null,
      hp: visible ? m.hp : null,
      maxHp: m.maxHp,
      lastSeen: known ? { turn: known.turn, room: known.room, pos: { ...known.pos }, searched: known.searched } : null,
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
      physicalClues: state.forensics.physical
        .filter((c) => c.crewId === id)
        .map((c) => ({
          ...c,
          evidenceId: c.evidenceId === null ? null : publicEvidenceId(state.environment, c.evidenceId),
        })),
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
    deathReports: p.deathReports.map(copyDeathReport),
    hypothermia: {
      active: state.stationTemp <= HYPOTHERMIA_TEMP,
      nextStrikeTurn: state.stationTemp <= HYPOTHERMIA_TEMP ? nextHypothermiaTurn(state.turn) : null,
      lethalForPlayer: state.stationTemp <= HYPOTHERMIA_TEMP && player.alive && player.hp <= HYPOTHERMIA_DAMAGE,
    },
    doors: { ...state.environment.doors },
    evidence: visibleEvidence(state),
    tracks: visibleTracks(state),
    ended: state.ended,
    endReason: state.endReason,
    endDetail: state.ended ? state.endDetail : null,
  };
}

/**
 * A footprint as MacReady reads it. `mine` marks his own boot prints (he knows
 * where he walked); nobody else's maker is ever given.
 */
export interface TrackView {
  x: number;
  y: number;
  dir: Direction;
  tread: Tread;
  /** Turns since it was left (0 = this turn). */
  age: number;
  mine: boolean;
}

function visibleTracks(state: SimState): TrackView[] {
  if (!state.crew.macready.alive) return [];
  const seen = playerVisibleTiles(state);
  return state.environment.footprints
    .filter((f) => seen.has(tileIndex(f)) && state.turn - f.turn < FOOTPRINT_TTL)
    .map((f) => ({ x: f.x, y: f.y, dir: f.dir, tread: f.tread, age: state.turn - f.turn, mine: f.makerId === 'macready' }));
}

function visibleEvidence(state: SimState): EvidenceView[] {
  const env = state.environment;
  const seen = state.crew.macready.alive ? playerVisibleTiles(state) : new Set<number>();
  const known = new Set(env.discovered);
  return env.evidence
    .filter((e) => known.has(e.id))
    .map((e) => ({
      id: publicEvidenceId(env, e.id)!,
      kind: e.kind,
      x: e.x,
      y: e.y,
      turn: e.turn,
      detail: e.detail,
      visibleNow: seen.has(tileIndex(e)),
    }));
}

export function copyDeathReport(r: DeathReport): DeathReport {
  return { ...r, witnesses: [...r.witnesses], location: { ...r.location, pos: { ...r.location.pos } } };
}

// ---------------------------------------------------------------------------
// Evidence receipt (UI helper)
// ---------------------------------------------------------------------------

/**
 * PHYSICAL: a damning physical clue (vent exit, alone over fresh sabotage).
 * TRACKS: a neutral one (snowy or bloody tracks), kept for the record.
 */
export type EvidenceReceiptKind =
  | 'CONTRADICTION'
  | 'TELL'
  | 'PHYSICAL'
  | 'BLOOD_TEST_RESULT'
  | 'VAPOR_CLEAR'
  | 'TRACKS'
  | 'STATEMENT';

/** Higher is more damning. Ranking order: CONTRADICTION, TELL, BLOOD_TEST_RESULT, then the rest. */
export const EVIDENCE_SEVERITY: Record<EvidenceReceiptKind, number> = {
  CONTRADICTION: 3,
  TELL: 2,
  PHYSICAL: 2,
  BLOOD_TEST_RESULT: 1,
  VAPOR_CLEAR: 0,
  TRACKS: 0,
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
  for (const c of dossier.physicalClues ?? []) {
    const weight = PHYSICAL_CLUE_WEIGHT[c.kind];
    const kind: EvidenceReceiptKind = weight > 0 ? 'PHYSICAL' : 'TRACKS';
    items.push({ kind, severity: EVIDENCE_SEVERITY[kind], turn: c.turn, weight, text: c.detail });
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
