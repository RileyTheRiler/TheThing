import type { CrewId, CrewMember, RoomId } from './types';
import { getRoomCenter } from './map';
import type { SeededRng } from './rng';

interface CrewBlueprint {
  id: CrewId;
  name: string;
  role: string;
  isPlayer: boolean;
  prowess: number;
  logic: number;
  influence: number;
  maxHp: number;
  startRoom: RoomId;
}

export const CREW_BLUEPRINTS: readonly CrewBlueprint[] = [
  {
    id: 'macready',
    name: 'MacReady',
    role: 'Pilot',
    isPlayer: true,
    prowess: 3,
    logic: 3,
    influence: 3,
    maxHp: 6,
    startRoom: 'rec_room',
  },
  {
    id: 'childs',
    name: 'Childs',
    role: 'Mechanic',
    isPlayer: false,
    prowess: 5,
    logic: 2,
    influence: 2,
    maxHp: 5,
    startRoom: 'generator',
  },
  {
    id: 'blair',
    name: 'Blair',
    role: 'Biologist',
    isPlayer: false,
    prowess: 2,
    logic: 5,
    influence: 2,
    maxHp: 4,
    startRoom: 'lab',
  },
  {
    id: 'garry',
    name: 'Garry',
    role: 'Commander',
    isPlayer: false,
    prowess: 3,
    logic: 3,
    influence: 2,
    maxHp: 4,
    startRoom: 'rec_room',
  },
  {
    id: 'copper',
    name: 'Copper',
    role: 'Doctor',
    isPlayer: false,
    prowess: 2,
    logic: 4,
    influence: 3,
    maxHp: 4,
    startRoom: 'infirmary',
  },
  {
    id: 'palmer',
    name: 'Palmer',
    role: 'Assistant Mechanic',
    isPlayer: false,
    prowess: 3,
    logic: 2,
    influence: 3,
    maxHp: 4,
    startRoom: 'hangar',
  },
  {
    id: 'norris',
    name: 'Norris',
    role: 'Geologist',
    isPlayer: false,
    prowess: 1,
    logic: 4,
    influence: 3,
    maxHp: 3,
    startRoom: 'storage',
  },
  {
    id: 'fuchs',
    name: 'Fuchs',
    role: 'Biologist',
    isPlayer: false,
    prowess: 2,
    logic: 5,
    influence: 1,
    maxHp: 4,
    startRoom: 'radio_room',
  },
] as const;

export const CREW_IDS: readonly CrewId[] = CREW_BLUEPRINTS.map((c) => c.id);

export function createInitialCrew(
  rng: SeededRng,
  initialInfectedCount = 2,
): Record<CrewId, CrewMember> {
  const candidates = CREW_BLUEPRINTS.filter((c) => !c.isPlayer).map((c) => c.id);
  const clampedCount = Math.max(1, Math.min(candidates.length, initialInfectedCount));
  const infectedSet = new Set(rng.shuffle(candidates).slice(0, clampedCount));

  const crew = {} as Record<CrewId, CrewMember>;
  for (const bp of CREW_BLUEPRINTS) {
    const start = getRoomCenter(bp.startRoom);
    // Offset Garry by 1 tile so MacReady and Garry don't overlap on the exact same tile.
    const pos =
      bp.id === 'garry' ? { x: start.x + 1, y: start.y } : { x: start.x, y: start.y };
    const infected = infectedSet.has(bp.id);

    crew[bp.id] = {
      id: bp.id,
      name: bp.name,
      role: bp.role,
      isPlayer: bp.isPlayer,
      stats: {
        prowess: bp.prowess,
        logic: bp.logic,
        influence: bp.influence,
      },
      hp: bp.maxHp,
      maxHp: bp.maxHp,
      pos,
      alive: true,
      infected,
      exposed: false,
      testedHuman: bp.isPlayer,
      testedTurn: bp.isPlayer ? 0 : null,
      infectedOnTurn: infected ? 0 : null,
      suspicion: 0,
      inVent: false,
    };
  }

  return crew;
}
