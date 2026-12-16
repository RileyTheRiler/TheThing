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
    | 'GAME_END';
  actorId?: CrewId;
  targetId?: CrewId;
  message: string;
}

export type Action =
  | { type: 'MOVE'; dir: Direction }
  | { type: 'VENT_MOVE'; destVentId: string }
  | { type: 'OBSERVE'; targetId: CrewId }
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
  ended: boolean;
  endReason: EndReason | null;
  events: SimEvent[];
}
