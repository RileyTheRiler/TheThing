import type { PerceptionState } from './perception';
import type { SocialState } from './social';
import type { AdversaryMode, HiveMemory } from './adversary';
import type { StationState } from './station';
import type { EndDetail } from './gameloop';
import type { EnvironmentState } from './environment';

export type Direction = 'N' | 'S' | 'E' | 'W';

export interface Coord {
  x: number;
  y: number;
}

export type RoomId =
  | 'infirmary'
  | 'mess_hall'
  | 'radio_room'
  | 'storage'
  | 'sleeping_quarters'
  | 'rec_room'
  | 'lab'
  | 'kennel'
  | 'hangar'
  | 'generator';

export interface RoomDef {
  id: RoomId;
  name: string;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** Temperature offset relative to station baseline (°C). */
  thermalOffset: number;
}

export interface VentNode {
  id: string;
  coord: Coord;
  roomId: RoomId | null;
  neighbors: string[];
}

export type CrewId =
  | 'macready'
  | 'childs'
  | 'blair'
  | 'garry'
  | 'copper'
  | 'palmer'
  | 'norris'
  | 'fuchs';

export interface CrewStats {
  prowess: number;
  logic: number;
  influence: number;
}

export interface CrewMember {
  id: CrewId;
  name: string;
  role: string;
  isPlayer: boolean;
  stats: CrewStats;
  hp: number;
  maxHp: number;
  pos: Coord;
  alive: boolean;
  infected: boolean;
  exposed: boolean;
  testedHuman: boolean;
  testedTurn: number | null;
  infectedOnTurn: number | null;
  suspicion: number;
  inVent: boolean;
}

export type RollOutcome = 'MISS' | 'PARTIAL' | 'SUCCESS' | 'CRITICAL';

export interface Roll2d6Result {
  dice: [number, number];
  modifier: number;
  total: number;
  target: number;
  passed: boolean;
  outcome: RollOutcome;
}

export type BloodTestPhase = 'IDLE' | 'HEATING' | 'READY';

export interface BloodTestState {
  phase: BloodTestPhase;
  targetId: CrewId | null;
  wireTemp: number;
  startedTurn: number | null;
}

export type EndReason =
  | 'HUMANS_WIN'
  | 'THINGS_WIN'
  | 'MACREADY_DEAD'
  | 'MACREADY_ASSIMILATED'
  | 'FROZEN_OUTPOST'
  | 'MACREADY_RESTRAINED'
  | 'TURN_LIMIT';

export interface SimEvent {
  turn: number;
  type:
    | 'MOVE'
    | 'VENT'
    | 'OBSERVE'
    | 'BLOOD_TEST_START'
    | 'BLOOD_TEST_HEAT'
    | 'BLOOD_TEST_RESULT'
    | 'ATTACK'
    | 'ASSIMILATION'
    | 'SABOTAGE'
    | 'REPAIR'
    | 'THERMAL'
    | 'DEATH'
    | 'INTERROGATE'
    | 'CONTRADICTION'
    | 'TELL'
    | 'ACCUSE'
    | 'RESTRAIN'
    | 'MUTINY'
    | 'GAME_END';
  actorId?: CrewId;
  targetId?: CrewId;
  message: string;
}

export type Action =
  | { type: 'MOVE'; dir: Direction }
  | { type: 'VENT_MOVE'; destVentId: string }
  | { type: 'OBSERVE'; targetId: CrewId }
  | { type: 'INTERROGATE'; targetId: CrewId }
  | { type: 'ACCUSE'; targetId: CrewId }
  | { type: 'RELEASE'; targetId: CrewId }
  | { type: 'FETCH_FUEL' }
  | { type: 'REFUEL' }
  | { type: 'REPAIR_RADIO' }
  | { type: 'CALL_RESCUE' }
  | { type: 'BLOOD_TEST_START'; targetId: CrewId }
  | { type: 'BLOOD_TEST_HEAT' }
  | { type: 'BLOOD_TEST_APPLY' }
  | { type: 'ATTACK'; targetId: CrewId }
  | { type: 'REPAIR_GENERATOR' }
  | { type: 'WAIT' };

export interface SimConfig {
  initialInfectedCount?: number;
  maxTurns?: number;
  startingTemp?: number;
  freezeTemp?: number;
  /** Milestone 5: 'adaptive' Things learn from MacReady. Default 'classic'. */
  adversary?: AdversaryMode;
}

export interface SimState {
  seed: number;
  rngState: number;
  turn: number;
  maxTurns: number;
  powerOn: boolean;
  generatorDamaged: boolean;
  stationTemp: number;
  exteriorTemp: number;
  freezeTemp: number;
  paranoia: number;
  crew: Record<CrewId, CrewMember>;
  crewOrder: CrewId[];
  bloodTest: BloodTestState;
  forensics: ForensicsState;
  perception: PerceptionState;
  social: SocialState;
  adversary: HiveMemory;
  station: StationState;
  /** Environmental Simulation: doors, footprints, evidence (save v8). */
  environment: EnvironmentState;
  ended: boolean;
  endReason: EndReason | null;
  /** Milestone 7: which variant of endReason happened (rescue endings), else null. */
  endDetail: EndDetail | null;
  events: SimEvent[];
}

/** Where every living crew member stood at the end of a turn (null = corridor). */
export interface WhereaboutsSnapshot {
  turn: number;
  rooms: Partial<Record<CrewId, RoomId | null>>;
}

/** A crew member's account of where they were on an earlier turn. */
export interface CrewStatement {
  /** Turn the statement was given. */
  turn: number;
  speakerId: CrewId;
  /** Turn the statement is about. */
  aboutTurn: number;
  claimedRoom: RoomId | null;
  claimedCompanions: CrewId[];
  text: string;
}

/**
 * SELF: a crew member changed their story. WITNESS: MacReady's own eyes say otherwise.
 * TESTIMONY: two accounts cannot both be true. PHYSICAL (save v9): a physical trace
 * MacReady watched them leave (tracks, a vent grate, tool marks) places them elsewhere.
 */
export type ContradictionKind = 'SELF' | 'WITNESS' | 'TESTIMONY' | 'PHYSICAL';

export interface Contradiction {
  turn: number;
  kind: ContradictionKind;
  aboutTurn: number;
  /** Crew whose accounts cannot both be true (1 for SELF/WITNESS, 2 for TESTIMONY). */
  crewIds: CrewId[];
  message: string;
}

export type ForensicTellKind = 'BREATH_VAPOR' | 'LINGUISTIC_SLIP';

export interface ForensicTell {
  turn: number;
  targetId: CrewId;
  kind: ForensicTellKind;
  detail: string;
}

/**
 * Environmental Forensics (save v9): a physical trace MacReady saw a crew member
 * leave, read only from what was in his sight (who stood where, the prints under
 * their boots, a fresh vent grate or fresh tool marks on their tile).
 * - SNOW_TRACKS: they walked into a new area tracking Kennel/Hangar snow.
 * - BLOOD_TRAIL: they walked into a new area bleeding.
 * - VENT_EXIT: they climbed out of a vent grate (crew never use the vents).
 * - TAMPERING_SCENE: they stood alone over fresh sabotage.
 */
export type PhysicalClueKind = 'SNOW_TRACKS' | 'BLOOD_TRAIL' | 'VENT_EXIT' | 'TAMPERING_SCENE';

export interface PhysicalClue {
  /** Turn MacReady saw it. */
  turn: number;
  crewId: CrewId;
  kind: PhysicalClueKind;
  /** Where MacReady saw them (null = corridor). */
  room: RoomId | null;
  /** The trace places them in `placedRoom` at the end of `placedTurn`. */
  placedTurn: number;
  placedRoom: RoomId | null;
  /** The environment evidence it ties to (vent grate, tool marks), else null. */
  evidenceId: number | null;
  detail: string;
}

export interface ForensicsState {
  whereabouts: WhereaboutsSnapshot[];
  statements: CrewStatement[];
  contradictions: Contradiction[];
  tells: ForensicTell[];
  lastInterrogatedTurn: Partial<Record<CrewId, number>>;
  /** Environmental Forensics (save v9): physical traces MacReady tied to someone. */
  physical: PhysicalClue[];
}
