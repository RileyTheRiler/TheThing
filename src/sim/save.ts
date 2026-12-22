import { CREW_IDS } from './crew';
import { DOOR_IDS, inBounds, ROOM_BY_ID } from './map';
import {
  createEnvironment,
  DIRECTIONS,
  DOOR_STATES,
  type DoorState,
  type EnvironmentEvent,
  type EnvironmentEventKind,
  type EnvironmentEvidence,
  type EnvironmentState,
  type EvidenceKind,
  type Footprint,
  type Tread,
} from './environment';
import {
  buildDeathReport,
  createEmptyPerception,
  createEmptyReadings,
  perceiveTurn,
  type BloodVerdict,
  type CrewSighting,
  type DeathReport,
  type DeathReportMethod,
  type PerceptionState,
  type PlayerLogEntry,
} from './perception';
import { checkInKey, createInitialSocial, type MutinyPhase, type SocialState } from './social';
import { createHiveMemory, MAX_ALIBI_DISCIPLINE, type AdversaryMode, type HiveMemory } from './adversary';
import { createStation, FUEL_TANK_MAX, type RadioStatus, type StationState } from './station';
import type { EndDetail } from './gameloop';
import type {
  BloodTestPhase,
  BloodTestState,
  Contradiction,
  ContradictionKind,
  CrewId,
  CrewMember,
  CrewStatement,
  EndReason,
  ForensicsState,
  ForensicTell,
  ForensicTellKind,
  PhysicalClue,
  PhysicalClueKind,
  RoomId,
  SimEvent,
  SimState,
  WhereaboutsSnapshot,
} from './types';

export const SAVE_SCHEMA_ID = 'the-sick-rose/sim-state';
/**
 * Save history:
 * - v1 (Milestone 2): forensics.
 * - v2 (Milestone 3): adds `perception`. v1 saves are migrated on load by replaying
 *   their event log "blind" (MacReady's own actions and public events only).
 * - v3 (Milestone 4): adds `social` (trust matrix, restraints, mutiny). Older saves
 *   start from the default station politics with nobody restrained.
 * - v4 (Milestone 5): adds `adversary` (hive memory + mode). Older saves load as
 *   classic Things with an empty memory.
 * - v5 (Milestone 6): adds `station` (fuel, drums, radio, storms) and
 *   `perception.readings`. Older saves get a fresh station for their seed and no readings.
 * - v6 (Milestone 7): adds `station.rescueEta` and `endDetail`. Older saves: no rescue
 *   called, no end detail.
 * - v7 (Milestone 10): adds `perception.deathReports`. Older saves rebuild them "blind"
 *   from their DEATH events: the body's location is kept, every other death is a
 *   roll-call discovery with no named witnesses or discoverer.
 * - v8 (Environmental Simulation): adds `environment` (door states, footprints,
 *   evidence, discoveries, environment log). Older saves start with every door
 *   closed and no prints or evidence; crew positions load unchanged (anyone
 *   standing on what is now furniture can still step off it).
 * - v9 (Environmental Forensics): adds `forensics.physical` (physical clues MacReady
 *   tied to crew) and the PHYSICAL contradiction kind. Older saves start with no clues.
 * - v10 (M12 check-ins): adds `social.checkIns` (turn each pair last talked). Older
 *   saves start with nobody having checked in, so every pair may talk right away.
 */
export const SAVE_SCHEMA_VERSION = 10;
export const OLDEST_SUPPORTED_SAVE_VERSION = 1;

export interface SaveEnvelope {
  schema: typeof SAVE_SCHEMA_ID;
  version: number;
  state: SimState;
}

export class SaveValidationError extends Error {
  readonly path: string;

  constructor(path: string, detail: string) {
    super(`Invalid save at ${path}: ${detail}`);
    this.name = 'SaveValidationError';
    this.path = path;
  }
}

/** Serializes a SimState into a versioned JSON envelope. */
export function serializeState(state: SimState): string {
  const envelope: SaveEnvelope = {
    schema: SAVE_SCHEMA_ID,
    version: SAVE_SCHEMA_VERSION,
    state,
  };
  return JSON.stringify(envelope);
}

/**
 * Parses and validates a save. Returns a freshly built SimState containing only
 * known fields; throws SaveValidationError (with a JSON path) on any schema violation.
 */
export function deserializeState(json: string): SimState {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch (err) {
    throw new SaveValidationError('$', `not valid JSON (${(err as Error).message})`);
  }
  const env = obj(raw, '$');
  if (env.schema !== SAVE_SCHEMA_ID) {
    throw new SaveValidationError('$.schema', `expected "${SAVE_SCHEMA_ID}"`);
  }
  const version = int(env.version, '$.version');
  if (version < OLDEST_SUPPORTED_SAVE_VERSION || version > SAVE_SCHEMA_VERSION) {
    throw new SaveValidationError(
      '$.version',
      `unsupported version ${version} (expected ${OLDEST_SUPPORTED_SAVE_VERSION}–${SAVE_SCHEMA_VERSION})`,
    );
  }
  return readState(env.state, '$.state', version);
}

// ---------------------------------------------------------------------------
// Primitive validators
// ---------------------------------------------------------------------------

type Obj = Record<string, unknown>;

const ROOM_IDS = Object.keys(ROOM_BY_ID) as RoomId[];
const END_REASONS: readonly EndReason[] = [
  'HUMANS_WIN',
  'THINGS_WIN',
  'MACREADY_DEAD',
  'MACREADY_ASSIMILATED',
  'FROZEN_OUTPOST',
  'MACREADY_RESTRAINED',
  'TURN_LIMIT',
];
const BLOOD_PHASES: readonly BloodTestPhase[] = ['IDLE', 'HEATING', 'READY'];
const EVENT_TYPES: readonly SimEvent['type'][] = [
  'MOVE',
  'VENT',
  'OBSERVE',
  'BLOOD_TEST_START',
  'BLOOD_TEST_HEAT',
  'BLOOD_TEST_RESULT',
  'ATTACK',
  'ASSIMILATION',
  'SABOTAGE',
  'REPAIR',
  'THERMAL',
  'DEATH',
  'INTERROGATE',
  'CONTRADICTION',
  'TELL',
  'ACCUSE',
  'RESTRAIN',
  'MUTINY',
  'GAME_END',
];
const CONTRADICTION_KINDS: readonly ContradictionKind[] = ['SELF', 'WITNESS', 'TESTIMONY', 'PHYSICAL'];
const PHYSICAL_CLUE_KINDS: readonly PhysicalClueKind[] = ['SNOW_TRACKS', 'BLOOD_TRAIL', 'VENT_EXIT', 'TAMPERING_SCENE'];
const TELL_KINDS: readonly ForensicTellKind[] = ['BREATH_VAPOR', 'LINGUISTIC_SLIP'];

function obj(v: unknown, path: string): Obj {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new SaveValidationError(path, 'expected an object');
  }
  return v as Obj;
}

function arr(v: unknown, path: string): unknown[] {
  if (!Array.isArray(v)) throw new SaveValidationError(path, 'expected an array');
  return v;
}

function num(v: unknown, path: string): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) {
    throw new SaveValidationError(path, 'expected a finite number');
  }
  return v;
}

function int(v: unknown, path: string, min = -Infinity, max = Infinity): number {
  const n = num(v, path);
  // Past the safe range, adding 1 to a turn or id changes nothing and loops never end.
  if (!Number.isSafeInteger(n) || n < min || n > max) {
    throw new SaveValidationError(path, `expected an integer in [${min}, ${max}]`);
  }
  return n;
}

function pct(v: unknown, path: string): number {
  const n = num(v, path);
  if (n < 0 || n > 100) throw new SaveValidationError(path, 'expected a number in [0, 100]');
  return n;
}

function bool(v: unknown, path: string): boolean {
  if (typeof v !== 'boolean') throw new SaveValidationError(path, 'expected a boolean');
  return v;
}

function str(v: unknown, path: string): string {
  if (typeof v !== 'string') throw new SaveValidationError(path, 'expected a string');
  return v;
}

function oneOf<T extends string>(v: unknown, allowed: readonly T[], path: string): T {
  if (typeof v !== 'string' || !(allowed as readonly string[]).includes(v)) {
    throw new SaveValidationError(path, `expected one of ${allowed.join(', ')}`);
  }
  return v as T;
}

function nullable<T>(v: unknown, path: string, read: (v: unknown, path: string) => T): T | null {
  return v === null ? null : read(v, path);
}

/**
 * Longest game a save may hold. Migrating a pre-v5 save replays the storm schedule up
 * to its turn, so an unbounded turn would hang the load.
 */
export const MAX_SAVED_TURNS = 100_000;
const MAX_STAT = 10;
const MAX_CREW_HP = 100;

/** °C, wide enough for the wire and any configured climate. */
function temp(v: unknown, path: string): number {
  const n = num(v, path);
  if (n < -273 || n > 2000) throw new SaveValidationError(path, 'expected a temperature in [-273, 2000]');
  return n;
}

const crewId = (v: unknown, path: string): CrewId => oneOf(v, CREW_IDS, path);
const roomId = (v: unknown, path: string): RoomId => oneOf(v, ROOM_IDS, path);
const optional = <T>(o: Obj, key: string, path: string, read: (v: unknown, p: string) => T): T | undefined =>
  o[key] === undefined ? undefined : read(o[key], `${path}.${key}`);

// ---------------------------------------------------------------------------
// Structured readers
// ---------------------------------------------------------------------------

function readCrewMember(v: unknown, path: string, expectedId: CrewId): CrewMember {
  const o = obj(v, path);
  const id = crewId(o.id, `${path}.id`);
  if (id !== expectedId) throw new SaveValidationError(`${path}.id`, `expected "${expectedId}"`);
  const stats = obj(o.stats, `${path}.stats`);
  const pos = obj(o.pos, `${path}.pos`);
  const coord = { x: int(pos.x, `${path}.pos.x`), y: int(pos.y, `${path}.pos.y`) };
  if (!inBounds(coord)) throw new SaveValidationError(`${path}.pos`, 'outside the 20x20 grid');
  const maxHp = int(o.maxHp, `${path}.maxHp`, 1, MAX_CREW_HP);
  return {
    id,
    name: str(o.name, `${path}.name`),
    role: str(o.role, `${path}.role`),
    isPlayer: bool(o.isPlayer, `${path}.isPlayer`),
    stats: {
      prowess: int(stats.prowess, `${path}.stats.prowess`, 0, MAX_STAT),
      logic: int(stats.logic, `${path}.stats.logic`, 0, MAX_STAT),
      influence: int(stats.influence, `${path}.stats.influence`, 0, MAX_STAT),
    },
    hp: int(o.hp, `${path}.hp`, 0, maxHp),
    maxHp,
    pos: coord,
    alive: bool(o.alive, `${path}.alive`),
    infected: bool(o.infected, `${path}.infected`),
    exposed: bool(o.exposed, `${path}.exposed`),
    testedHuman: bool(o.testedHuman, `${path}.testedHuman`),
    testedTurn: nullable(o.testedTurn, `${path}.testedTurn`, (x, p) => int(x, p, 0)),
    infectedOnTurn: nullable(o.infectedOnTurn, `${path}.infectedOnTurn`, (x, p) => int(x, p, 0)),
    suspicion: pct(o.suspicion, `${path}.suspicion`),
    inVent: bool(o.inVent, `${path}.inVent`),
  };
}

function readBloodTest(v: unknown, path: string): BloodTestState {
  const o = obj(v, path);
  const phase = oneOf(o.phase, BLOOD_PHASES, `${path}.phase`);
  const targetId = nullable(o.targetId, `${path}.targetId`, crewId);
  if (phase !== 'IDLE' && targetId === null) {
    throw new SaveValidationError(`${path}.targetId`, `required while phase is ${phase}`);
  }
  return {
    phase,
    targetId,
    wireTemp: temp(o.wireTemp, `${path}.wireTemp`),
    startedTurn: nullable(o.startedTurn, `${path}.startedTurn`, (x, p) => int(x, p, 0)),
  };
}

function readEvent(v: unknown, path: string): SimEvent {
  const o = obj(v, path);
  const turn = int(o.turn, `${path}.turn`, 0);
  const type = oneOf(o.type, EVENT_TYPES, `${path}.type`);
  const actorId = optional(o, 'actorId', path, crewId);
  const targetId = optional(o, 'targetId', path, crewId);
  const message = str(o.message, `${path}.message`);
  // Keep the engine's key order so re-serialization is byte-identical.
  return {
    turn,
    type,
    ...(actorId !== undefined ? { actorId } : {}),
    ...(targetId !== undefined ? { targetId } : {}),
    message,
  };
}

function readCrewIdList(v: unknown, path: string): CrewId[] {
  return arr(v, path).map((x, i) => crewId(x, `${path}[${i}]`));
}

function readSnapshot(v: unknown, path: string): WhereaboutsSnapshot {
  const o = obj(v, path);
  const roomsRaw = obj(o.rooms, `${path}.rooms`);
  const rooms: Partial<Record<CrewId, RoomId | null>> = {};
  for (const key of Object.keys(roomsRaw)) {
    const id = crewId(key, `${path}.rooms.${key}`);
    rooms[id] = nullable(roomsRaw[key], `${path}.rooms.${key}`, roomId);
  }
  return { turn: int(o.turn, `${path}.turn`, 0), rooms };
}

function readStatement(v: unknown, path: string): CrewStatement {
  const o = obj(v, path);
  return {
    turn: int(o.turn, `${path}.turn`, 0),
    speakerId: crewId(o.speakerId, `${path}.speakerId`),
    aboutTurn: int(o.aboutTurn, `${path}.aboutTurn`, 0),
    claimedRoom: nullable(o.claimedRoom, `${path}.claimedRoom`, roomId),
    claimedCompanions: readCrewIdList(o.claimedCompanions, `${path}.claimedCompanions`),
    text: str(o.text, `${path}.text`),
  };
}

function readContradiction(v: unknown, path: string): Contradiction {
  const o = obj(v, path);
  return {
    turn: int(o.turn, `${path}.turn`, 0),
    kind: oneOf(o.kind, CONTRADICTION_KINDS, `${path}.kind`),
    aboutTurn: int(o.aboutTurn, `${path}.aboutTurn`, 0),
    crewIds: readCrewIdList(o.crewIds, `${path}.crewIds`),
    message: str(o.message, `${path}.message`),
  };
}

function readTell(v: unknown, path: string): ForensicTell {
  const o = obj(v, path);
  return {
    turn: int(o.turn, `${path}.turn`, 0),
    targetId: crewId(o.targetId, `${path}.targetId`),
    kind: oneOf(o.kind, TELL_KINDS, `${path}.kind`),
    detail: str(o.detail, `${path}.detail`),
  };
}

function readPhysicalClue(v: unknown, path: string): PhysicalClue {
  const o = obj(v, path);
  // Key order matches recordPhysicalClues so a save round-trips byte for byte.
  return {
    turn: int(o.turn, `${path}.turn`, 0),
    crewId: crewId(o.crewId, `${path}.crewId`),
    room: nullable(o.room, `${path}.room`, roomId),
    kind: oneOf(o.kind, PHYSICAL_CLUE_KINDS, `${path}.kind`),
    placedTurn: int(o.placedTurn, `${path}.placedTurn`, 0),
    placedRoom: nullable(o.placedRoom, `${path}.placedRoom`, roomId),
    evidenceId: nullable(o.evidenceId, `${path}.evidenceId`, (x, p) => int(x, p, 1)),
    detail: str(o.detail, `${path}.detail`),
  };
}

function readForensics(v: unknown, path: string, version: number): ForensicsState {
  const o = obj(v, path);
  const lastRaw = obj(o.lastInterrogatedTurn, `${path}.lastInterrogatedTurn`);
  const lastInterrogatedTurn: Partial<Record<CrewId, number>> = {};
  for (const key of Object.keys(lastRaw)) {
    const id = crewId(key, `${path}.lastInterrogatedTurn.${key}`);
    lastInterrogatedTurn[id] = int(lastRaw[key], `${path}.lastInterrogatedTurn.${key}`, 0);
  }
  return {
    whereabouts: arr(o.whereabouts, `${path}.whereabouts`).map((x, i) =>
      readSnapshot(x, `${path}.whereabouts[${i}]`),
    ),
    statements: arr(o.statements, `${path}.statements`).map((x, i) =>
      readStatement(x, `${path}.statements[${i}]`),
    ),
    contradictions: arr(o.contradictions, `${path}.contradictions`).map((x, i) =>
      readContradiction(x, `${path}.contradictions[${i}]`),
    ),
    tells: arr(o.tells, `${path}.tells`).map((x, i) => readTell(x, `${path}.tells[${i}]`)),
    lastInterrogatedTurn,
    physical:
      version >= 9
        ? arr(o.physical, `${path}.physical`).map((x, i) => readPhysicalClue(x, `${path}.physical[${i}]`))
        : [],
  };
}

function readState(v: unknown, path: string, version: number): SimState {
  const o = obj(v, path);

  const crewRaw = obj(o.crew, `${path}.crew`);
  const crew = {} as Record<CrewId, CrewMember>;
  for (const id of CREW_IDS) {
    if (crewRaw[id] === undefined) throw new SaveValidationError(`${path}.crew.${id}`, 'missing crew member');
    crew[id] = readCrewMember(crewRaw[id], `${path}.crew.${id}`, id);
  }
  for (const key of Object.keys(crewRaw)) {
    crewId(key, `${path}.crew.${key}`);
  }
  for (const id of CREW_IDS) {
    if (crew[id].isPlayer !== (id === 'macready')) {
      throw new SaveValidationError(`${path}.crew.${id}.isPlayer`, 'MacReady must be the only player');
    }
  }

  const crewOrder = readCrewIdList(o.crewOrder, `${path}.crewOrder`);
  if (crewOrder.length !== CREW_IDS.length || new Set(crewOrder).size !== CREW_IDS.length) {
    throw new SaveValidationError(`${path}.crewOrder`, 'must list every crew member exactly once');
  }

  const maxTurns = int(o.maxTurns, `${path}.maxTurns`, 1, MAX_SAVED_TURNS);
  const turn = int(o.turn, `${path}.turn`, 0, maxTurns);
  const ended = bool(o.ended, `${path}.ended`);
  const endReason = nullable(o.endReason, `${path}.endReason`, (x, p) => oneOf(x, END_REASONS, p));
  if (ended !== (endReason !== null)) {
    throw new SaveValidationError(`${path}.endReason`, 'must be set if and only if ended is true');
  }

  const state: SimState = {
    seed: int(o.seed, `${path}.seed`),
    rngState: int(o.rngState, `${path}.rngState`, 0, 0xffffffff),
    turn,
    maxTurns,
    powerOn: bool(o.powerOn, `${path}.powerOn`),
    generatorDamaged: bool(o.generatorDamaged, `${path}.generatorDamaged`),
    stationTemp: temp(o.stationTemp, `${path}.stationTemp`),
    exteriorTemp: temp(o.exteriorTemp, `${path}.exteriorTemp`),
    freezeTemp: temp(o.freezeTemp, `${path}.freezeTemp`),
    paranoia: pct(o.paranoia, `${path}.paranoia`),
    crew,
    crewOrder,
    bloodTest: readBloodTest(o.bloodTest, `${path}.bloodTest`),
    forensics: readForensics(o.forensics, `${path}.forensics`, version),
    perception: createEmptyPerception(),
    social: createInitialSocial(CREW_IDS),
    adversary: createHiveMemory('classic'),
    station: createStation(0),
    environment: createEnvironment(),
    ended,
    endReason,
    endDetail: null,
    events: arr(o.events, `${path}.events`).map((x, i) => readEvent(x, `${path}.events[${i}]`)),
  };

  if (version >= 2) {
    state.perception = readPerception(o.perception, `${path}.perception`, version);
    if (version < 7) state.perception.deathReports = rebuildDeathReports(state);
  } else {
    perceiveTurn(state, 0, true);
  }
  if (version >= 3) {
    state.social = readSocial(o.social, `${path}.social`, version);
    if ((state.social.mutiny === 'MUTINY') !== (state.endReason === 'MACREADY_RESTRAINED')) {
      throw new SaveValidationError(`${path}.social.mutiny`, 'MUTINY must match endReason MACREADY_RESTRAINED');
    }
  }
  if (version >= 4) {
    state.adversary = readHive(o.adversary, `${path}.adversary`);
  }
  // Pre-v5 saves had no station: build one for the seed with storms caught up to the saved turn.
  state.station =
    version >= 5 ? readStation(o.station, `${path}.station`, version) : createStation(state.seed, state.turn);
  if (version >= 8) {
    state.environment = readEnvironment(o.environment, `${path}.environment`);
  }
  if (version >= 6) {
    state.endDetail = nullable(o.endDetail, `${path}.endDetail`, (x, p) => oneOf(x, END_DETAILS, p));
    const expected = state.endDetail === 'RESCUED' ? 'HUMANS_WIN' : state.endDetail === 'RESCUE_CONTAMINATED' ? 'THINGS_WIN' : null;
    if (expected !== null && state.endReason !== expected) {
      throw new SaveValidationError(`${path}.endDetail`, `${state.endDetail} requires endReason ${expected}`);
    }
  }
  checkConsistency(state, path);
  return state;
}

/**
 * Facts that no single field shows: nothing on record is from the future, and
 * records about the same person or evidence agree. `social.restrained` is left out:
 * only its keys matter, and staged saves put later turns in it.
 */
function checkConsistency(state: SimState, path: string): void {
  const past = (turn: number | null | undefined, at: string): void => {
    if (turn !== null && turn !== undefined && turn > state.turn) {
      throw new SaveValidationError(`${path}.${at}`, `turn ${turn} is after the saved turn ${state.turn}`);
    }
  };
  const pastList = (list: readonly { turn: number }[], at: string): void =>
    list.forEach((x, i) => past(x.turn, `${at}[${i}].turn`));
  const pastMap = (map: Readonly<Record<string, number>>, at: string): void => {
    for (const [key, turn] of Object.entries(map)) past(turn, `${at}.${key}`);
  };

  const { forensics, perception, social, environment, bloodTest } = state;
  pastList(state.events, 'events');
  pastList(forensics.whereabouts, 'forensics.whereabouts');
  pastList(forensics.statements, 'forensics.statements');
  pastList(forensics.contradictions, 'forensics.contradictions');
  pastList(forensics.tells, 'forensics.tells');
  pastList(forensics.physical, 'forensics.physical');
  forensics.statements.forEach((s, i) => past(s.aboutTurn, `forensics.statements[${i}].aboutTurn`));
  forensics.contradictions.forEach((c, i) => {
    past(c.aboutTurn, `forensics.contradictions[${i}].aboutTurn`);
    if (c.crewIds.length === 0) {
      throw new SaveValidationError(`${path}.forensics.contradictions[${i}].crewIds`, 'must name someone');
    }
  });
  forensics.physical.forEach((c, i) => past(c.placedTurn, `forensics.physical[${i}].placedTurn`));
  pastMap(forensics.lastInterrogatedTurn, 'forensics.lastInterrogatedTurn');
  pastList(perception.log, 'perception.log');
  pastList(perception.deathReports, 'perception.deathReports');
  pastMap(perception.knownDead, 'perception.knownDead');
  pastMap(perception.roomVisits, 'perception.roomVisits');
  for (const [key, r] of Object.entries(perception.readings)) past(r?.turn, `perception.readings.${key}.turn`);
  pastMap(social.checkIns, 'social.checkIns');
  pastList(environment.footprints, 'environment.footprints');
  pastList(environment.evidence, 'environment.evidence');
  pastList(environment.events, 'environment.events');
  past(bloodTest.startedTurn, 'bloodTest.startedTurn');

  for (const id of CREW_IDS) {
    const m = state.crew[id];
    past(m.testedTurn, `crew.${id}.testedTurn`);
    past(m.infectedOnTurn, `crew.${id}.infectedOnTurn`);
    past(perception.lastSeen[id]?.turn, `perception.lastSeen.${id}.turn`);
    past(perception.bloodResults[id]?.turn, `perception.bloodResults.${id}.turn`);
    perception.vaporClears[id]?.forEach((turn, i) => past(turn, `perception.vaporClears.${id}[${i}]`));
    if (m.alive && m.hp === 0) {
      throw new SaveValidationError(`${path}.crew.${id}.alive`, 'must be false once hp is 0');
    }
    if (m.alive && perception.knownDead[id] !== undefined) {
      throw new SaveValidationError(`${path}.perception.knownDead.${id}`, 'names someone who is alive');
    }
  }
  if (bloodTest.targetId === 'macready') {
    throw new SaveValidationError(`${path}.bloodTest.targetId`, 'MacReady cannot test himself');
  }

  const ids = environment.evidence.map((e) => e.id);
  if (new Set(ids).size !== ids.length) {
    throw new SaveValidationError(`${path}.environment.evidence`, 'evidence ids must be unique');
  }
  const { discovered } = environment;
  if (new Set(discovered).size !== discovered.length || discovered.some((id) => id >= environment.nextEvidenceId)) {
    throw new SaveValidationError(`${path}.environment.discovered`, 'must list issued evidence ids once each');
  }
}

/** Pre-v7 saves: one blind report per first DEATH event of each known-dead crew member. */
function rebuildDeathReports(state: SimState): DeathReport[] {
  const out: DeathReport[] = [];
  const done = new Set<CrewId>();
  for (const e of state.events) {
    if (e.type !== 'DEATH' || !e.targetId || done.has(e.targetId)) continue;
    if (state.perception.knownDead[e.targetId] === undefined) continue;
    done.add(e.targetId);
    out.push(buildDeathReport(state, e, true));
  }
  return out;
}

const DEATH_METHODS: readonly DeathReportMethod[] = ['WITNESSED', 'INTERCOM', 'RUNNER', 'ROLL_CALL'];

function readDeathReport(v: unknown, path: string): DeathReport {
  const o = obj(v, path);
  const loc = obj(o.location, `${path}.location`);
  const pos = obj(loc.pos, `${path}.location.pos`);
  const coord = { x: int(pos.x, `${path}.location.pos.x`), y: int(pos.y, `${path}.location.pos.y`) };
  if (!inBounds(coord)) throw new SaveValidationError(`${path}.location.pos`, 'outside the 20x20 grid');
  const witnessed = bool(o.witnessed, `${path}.witnessed`);
  const method = oneOf(o.method, DEATH_METHODS, `${path}.method`);
  if (witnessed !== (method === 'WITNESSED')) {
    throw new SaveValidationError(`${path}.method`, 'WITNESSED method must match witnessed');
  }
  return {
    victimId: crewId(o.victimId, `${path}.victimId`),
    turn: int(o.turn, `${path}.turn`, 0),
    witnessed,
    witnesses: arr(o.witnesses, `${path}.witnesses`).map((x, i) => crewId(x, `${path}.witnesses[${i}]`)),
    location: {
      room: nullable(loc.room, `${path}.location.room`, roomId),
      roomName: str(loc.roomName, `${path}.location.roomName`),
      pos: coord,
    },
    discovererId: nullable(o.discovererId, `${path}.discovererId`, crewId),
    method,
    cause: nullable(o.cause, `${path}.cause`, str),
    message: str(o.message, `${path}.message`),
  };
}

const END_DETAILS: readonly EndDetail[] = ['RESCUED', 'RESCUE_CONTAMINATED'];

const RADIO_STATUSES: readonly RadioStatus[] = ['ONLINE', 'SABOTAGED'];

function readStation(v: unknown, path: string, version: number): StationState {
  const o = obj(v, path);
  return {
    fuel: int(o.fuel, `${path}.fuel`, 0, FUEL_TANK_MAX),
    fuelDrums: int(o.fuelDrums, `${path}.fuelDrums`, 0),
    carryingFuel: bool(o.carryingFuel, `${path}.carryingFuel`),
    radio: oneOf(o.radio, RADIO_STATUSES, `${path}.radio`),
    stormActive: bool(o.stormActive, `${path}.stormActive`),
    stormChangeTurn: int(o.stormChangeTurn, `${path}.stormChangeTurn`, 0),
    weatherRngState: int(o.weatherRngState, `${path}.weatherRngState`, 0, 0xffffffff),
    // v5 had no rescue: absent means not called. From v6 the field is required.
    rescueEta:
      version < 6 && o.rescueEta === undefined
        ? null
        : nullable(o.rescueEta, `${path}.rescueEta`, (x, p) => int(x, p, 0)),
  };
}

function readReading<T>(v: unknown, path: string, read: (x: unknown, p: string) => T): { value: T; turn: number } | null {
  if (v === null || v === undefined) return null;
  const o = obj(v, path);
  return { value: read(o.value, `${path}.value`), turn: int(o.turn, `${path}.turn`, 0) };
}

const ADVERSARY_MODES: readonly AdversaryMode[] = ['classic', 'adaptive'];

function readHive(v: unknown, path: string): HiveMemory {
  const o = obj(v, path);
  return {
    mode: oneOf(o.mode, ADVERSARY_MODES, `${path}.mode`),
    testsSeen: int(o.testsSeen, `${path}.testsSeen`, 0),
    vaporLearned: bool(o.vaporLearned, `${path}.vaporLearned`),
    alibiDiscipline: int(o.alibiDiscipline, `${path}.alibiDiscipline`, 0, MAX_ALIBI_DISCIPLINE),
  };
}

const MUTINY_PHASES: readonly MutinyPhase[] = ['NONE', 'WARNING', 'MUTINY'];

function readCheckIns(v: unknown, path: string): Record<string, number> {
  const o = obj(v, path);
  const out: Record<string, number> = {};
  for (const key of Object.keys(o)) {
    const parts = key.split('|');
    if (parts.length !== 2) throw new SaveValidationError(`${path}.${key}`, 'check-in key must be "a|b"');
    const a = crewId(parts[0], `${path}.${key}`);
    const b = crewId(parts[1], `${path}.${key}`);
    if (a === b || checkInKey(a, b) !== key) {
      throw new SaveValidationError(`${path}.${key}`, 'check-in key must name two crew in crew order');
    }
    out[key] = int(o[key], `${path}.${key}`, 0);
  }
  return out;
}

function readSocial(v: unknown, path: string, version: number): SocialState {
  const o = obj(v, path);
  const trustRaw = obj(o.trust, `${path}.trust`);
  const trust = {} as SocialState['trust'];
  for (const observer of CREW_IDS) {
    if (trustRaw[observer] === undefined) {
      throw new SaveValidationError(`${path}.trust.${observer}`, 'missing trust row');
    }
    trust[observer] = readCrewKeyed(trustRaw[observer], `${path}.trust.${observer}`, pct);
    if (trust[observer]![observer] !== undefined) {
      throw new SaveValidationError(`${path}.trust.${observer}.${observer}`, 'self-trust is not tracked');
    }
  }
  for (const key of Object.keys(trustRaw)) crewId(key, `${path}.trust.${key}`);
  return {
    trust,
    restrained: readCrewKeyed(o.restrained, `${path}.restrained`, (x, p) => int(x, p, 0)),
    mutiny: oneOf(o.mutiny, MUTINY_PHASES, `${path}.mutiny`),
    checkIns: version >= 10 ? readCheckIns(o.checkIns, `${path}.checkIns`) : {},
  };
}

const BLOOD_VERDICTS: readonly BloodVerdict[] = ['HUMAN', 'THING'];

function readCrewKeyed<T>(v: unknown, path: string, read: (x: unknown, p: string) => T): Partial<Record<CrewId, T>> {
  const o = obj(v, path);
  const out: Partial<Record<CrewId, T>> = {};
  for (const key of Object.keys(o)) {
    const id = crewId(key, `${path}.${key}`);
    out[id] = read(o[key], `${path}.${key}`);
  }
  return out;
}

function readSighting(v: unknown, path: string): CrewSighting {
  const o = obj(v, path);
  const pos = obj(o.pos, `${path}.pos`);
  const coord = { x: int(pos.x, `${path}.pos.x`), y: int(pos.y, `${path}.pos.y`) };
  if (!inBounds(coord)) throw new SaveValidationError(`${path}.pos`, 'outside the 20x20 grid');
  return {
    turn: int(o.turn, `${path}.turn`, 0),
    room: nullable(o.room, `${path}.room`, roomId),
    pos: coord,
    searched: o.searched === undefined ? false : bool(o.searched, `${path}.searched`),
  };
}

function readLogEntry(v: unknown, path: string): PlayerLogEntry {
  const o = obj(v, path);
  const turn = int(o.turn, `${path}.turn`, 0);
  const type = oneOf(o.type, EVENT_TYPES, `${path}.type`);
  const message = str(o.message, `${path}.message`);
  const subjectId = optional(o, 'subjectId', path, crewId);
  return subjectId === undefined ? { turn, type, message } : { turn, type, message, subjectId };
}

function readPerception(v: unknown, path: string, version: number): PerceptionState {
  const o = obj(v, path);
  return {
    log: arr(o.log, `${path}.log`).map((x, i) => readLogEntry(x, `${path}.log[${i}]`)),
    // Death reports arrived in v7; older saves rebuild them in readState once crew are known.
    deathReports:
      version < 7
        ? []
        : arr(o.deathReports, `${path}.deathReports`).map((x, i) => readDeathReport(x, `${path}.deathReports[${i}]`)),
    lastSeen: readCrewKeyed(o.lastSeen, `${path}.lastSeen`, readSighting),
    bloodResults: readCrewKeyed(o.bloodResults, `${path}.bloodResults`, (x, p) => {
      const r = obj(x, p);
      return { turn: int(r.turn, `${p}.turn`, 0), verdict: oneOf(r.verdict, BLOOD_VERDICTS, `${p}.verdict`) };
    }),
    vaporClears: readCrewKeyed(o.vaporClears, `${path}.vaporClears`, (x, p) =>
      arr(x, p).map((t, i) => int(t, `${p}[${i}]`, 0)),
    ),
    knownDead: readCrewKeyed(o.knownDead, `${path}.knownDead`, (x, p) => int(x, p, 0)),
    roomVisits: readRoomVisits(o.roomVisits, `${path}.roomVisits`),
    // Readings arrived in v5; older saves have none, and from v5 on they are required.
    readings:
      version < 5
        ? createEmptyReadings()
        : (() => {
            const r = obj(o.readings, `${path}.readings`);
            return {
              fuel: readReading(r.fuel, `${path}.readings.fuel`, (x, p) => int(x, p, 0, FUEL_TANK_MAX)),
              fuelDrums: readReading(r.fuelDrums, `${path}.readings.fuelDrums`, (x, p) => int(x, p, 0)),
              radio: readReading(r.radio, `${path}.readings.radio`, (x, p) => oneOf(x, RADIO_STATUSES, p)),
            };
          })(),
  };
}

function readRoomVisits(v: unknown, path: string): Partial<Record<RoomId, number>> {
  const o = obj(v, path);
  const out: Partial<Record<RoomId, number>> = {};
  for (const key of Object.keys(o)) {
    out[roomId(key, `${path}.${key}`)] = int(o[key], `${path}.${key}`, 0);
  }
  return out;
}

// ---------------------------------------------------------------------------
// v8: environment
// ---------------------------------------------------------------------------

const TREADS: readonly Tread[] = ['BOOT', 'SNOW', 'BLOOD'];
const EVIDENCE_KINDS: readonly EvidenceKind[] = ['BLOOD', 'BODY', 'VENT_DISTURBED', 'TAMPERING', 'BROKEN_DOOR'];
const ENV_EVENT_KINDS: readonly EnvironmentEventKind[] = [
  'DOOR_OPENED',
  'DOOR_CLOSED',
  'DOOR_LOCKED',
  'DOOR_UNLOCKED',
  'DOOR_BROKEN',
  'DOOR_BLOCKED',
  'EVIDENCE_FOUND',
];

function tile(o: Obj, path: string): { x: number; y: number } {
  const c = { x: int(o.x, `${path}.x`), y: int(o.y, `${path}.y`) };
  if (!inBounds(c)) throw new SaveValidationError(path, 'tile out of bounds');
  return c;
}

function readFootprint(v: unknown, path: string): Footprint {
  const o = obj(v, path);
  return {
    ...tile(o, path),
    turn: int(o.turn, `${path}.turn`, 0),
    dir: oneOf(o.dir, DIRECTIONS, `${path}.dir`),
    tread: oneOf(o.tread, TREADS, `${path}.tread`),
    makerId: crewId(o.makerId, `${path}.makerId`),
  };
}

function readEvidence(v: unknown, path: string): EnvironmentEvidence {
  const o = obj(v, path);
  return {
    id: int(o.id, `${path}.id`, 1),
    kind: oneOf(o.kind, EVIDENCE_KINDS, `${path}.kind`),
    ...tile(o, path),
    turn: int(o.turn, `${path}.turn`, 0),
    expiresTurn: nullable(o.expiresTurn, `${path}.expiresTurn`, (x, p) => int(x, p, 0)),
    detail: str(o.detail, `${path}.detail`),
  };
}

function readEnvEvent(v: unknown, path: string): EnvironmentEvent {
  const o = obj(v, path);
  const e: EnvironmentEvent = {
    turn: int(o.turn, `${path}.turn`, 0),
    kind: oneOf(o.kind, ENV_EVENT_KINDS, `${path}.kind`),
    message: str(o.message, `${path}.message`),
  };
  const doorId = optional(o, 'doorId', path, (x, p) => oneOf(x, DOOR_IDS, p));
  if (doorId !== undefined) e.doorId = doorId;
  const evidenceId = optional(o, 'evidenceId', path, (x, p) => int(x, p, 1));
  if (evidenceId !== undefined) e.evidenceId = evidenceId;
  const pos = optional(o, 'pos', path, (x, p) => tile(obj(x, p), p));
  if (pos !== undefined) e.pos = pos;
  const actorId = optional(o, 'actorId', path, crewId);
  if (actorId !== undefined) e.actorId = actorId;
  return e;
}

function readEnvironment(v: unknown, path: string): EnvironmentState {
  const o = obj(v, path);
  const doorsRaw = obj(o.doors, `${path}.doors`);
  const doors: Record<string, DoorState> = {};
  for (const id of DOOR_IDS) doors[id] = oneOf(doorsRaw[id], DOOR_STATES, `${path}.doors.${id}`);
  for (const key of Object.keys(doorsRaw)) oneOf(key, DOOR_IDS, `${path}.doors.${key}`);
  const evidence = arr(o.evidence, `${path}.evidence`).map((x, i) => readEvidence(x, `${path}.evidence[${i}]`));
  const nextEvidenceId = int(o.nextEvidenceId, `${path}.nextEvidenceId`, 1);
  if (evidence.some((e) => e.id >= nextEvidenceId)) {
    throw new SaveValidationError(`${path}.nextEvidenceId`, 'must exceed every evidence id');
  }
  return {
    doors,
    footprints: arr(o.footprints, `${path}.footprints`).map((x, i) => readFootprint(x, `${path}.footprints[${i}]`)),
    evidence,
    nextEvidenceId,
    discovered: arr(o.discovered, `${path}.discovered`).map((x, i) => int(x, `${path}.discovered[${i}]`, 1)),
    snowSteps: readCrewKeyed(o.snowSteps, `${path}.snowSteps`, (x, p) => int(x, p, 0)),
    events: arr(o.events, `${path}.events`).map((x, i) => readEnvEvent(x, `${path}.events[${i}]`)),
  };
}
