import type { Coord, Direction, RoomDef, RoomId, VentNode } from './types';

export const MAP_WIDTH = 20;
export const MAP_HEIGHT = 20;

export const ROOMS: readonly RoomDef[] = [
  { id: 'infirmary', name: 'Infirmary', x1: 0, y1: 0, x2: 4, y2: 4, thermalOffset: 1 },
  { id: 'mess_hall', name: 'Mess Hall', x1: 5, y1: 0, x2: 9, y2: 4, thermalOffset: 2 },
  { id: 'radio_room', name: 'Radio Room', x1: 11, y1: 0, x2: 14, y2: 4, thermalOffset: 0 },
  { id: 'storage', name: 'Storage', x1: 15, y1: 0, x2: 19, y2: 4, thermalOffset: -3 },
  { id: 'sleeping_quarters', name: 'Sleeping Quarters', x1: 0, y1: 6, x2: 4, y2: 10, thermalOffset: 1 },
  { id: 'rec_room', name: 'Rec Room', x1: 5, y1: 5, x2: 10, y2: 10, thermalOffset: 3 },
  { id: 'lab', name: 'Lab', x1: 11, y1: 11, x2: 14, y2: 14, thermalOffset: 0 },
  { id: 'kennel', name: 'Kennel', x1: 0, y1: 15, x2: 4, y2: 19, thermalOffset: -10 },
  { id: 'hangar', name: 'Hangar', x1: 5, y1: 15, x2: 10, y2: 19, thermalOffset: -8 },
  { id: 'generator', name: 'Generator', x1: 15, y1: 15, x2: 19, y2: 19, thermalOffset: 6 },
] as const;

export const ROOM_BY_ID: Record<RoomId, RoomDef> = Object.fromEntries(
  ROOMS.map((r) => [r.id, r]),
) as Record<RoomId, RoomDef>;

const ROOM_GRID: (RoomId | null)[][] = Array.from({ length: MAP_HEIGHT }, (_, y) =>
  Array.from({ length: MAP_WIDTH }, (_, x) => {
    for (const room of ROOMS) {
      if (x >= room.x1 && x <= room.x2 && y >= room.y1 && y <= room.y2) {
        return room.id;
      }
    }
    return null;
  }),
);

export function inBounds(c: Coord): boolean {
  return c.x >= 0 && c.x < MAP_WIDTH && c.y >= 0 && c.y < MAP_HEIGHT;
}

export function getRoomIdAt(c: Coord): RoomId | null {
  if (!inBounds(c)) return null;
  return ROOM_GRID[c.y]![c.x] ?? null;
}

export function getRoomNameAt(c: Coord): string {
  const id = getRoomIdAt(c);
  if (id) return ROOM_BY_ID[id].name;
  return `Corridor (${c.x},${c.y})`;
}

export function getRoomCenter(roomId: RoomId): Coord {
  const r = ROOM_BY_ID[roomId];
  return {
    x: Math.floor((r.x1 + r.x2) / 2),
    y: Math.floor((r.y1 + r.y2) / 2),
  };
}

export function getLocalTemperature(stationTemp: number, pos: Coord): number {
  const id = getRoomIdAt(pos);
  const offset = id ? ROOM_BY_ID[id].thermalOffset : -4;
  return stationTemp + offset;
}

export function manhattan(a: Coord, b: Coord): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

/**
 * Same room, or the same/neighbouring tile with no wall between them (a doorway
 * frame counts as open here, whatever the door's state: this is the static
 * reach used by combat, observation and the blood test).
 */
export function inSameRoomOrAdjacent(a: Coord, b: Coord): boolean {
  const ra = getRoomIdAt(a);
  const rb = getRoomIdAt(b);
  if (ra !== null && ra === rb) return true;
  return openlyAdjacent(a, b);
}

/** Same tile, or 4-neighbours not separated by a wall (doorways count as open). */
export function openlyAdjacent(a: Coord, b: Coord): boolean {
  const d = manhattan(a, b);
  if (d === 0) return true;
  return d === 1 && !isWallBetween(a, b);
}

export const DIR_DELTAS: Record<Direction, Coord> = {
  N: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
  E: { x: 1, y: 0 },
  W: { x: -1, y: 0 },
};

export function stepCoord(c: Coord, dir: Direction): Coord {
  const d = DIR_DELTAS[dir];
  return { x: c.x + d.x, y: c.y + d.y };
}

export function directionToward(from: Coord, to: Coord): Direction | null {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx === 0 && dy === 0) return null;
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx > 0 ? 'E' : 'W';
  }
  return dy > 0 ? 'S' : 'N';
}

interface RawVent {
  id: string;
  x: number;
  y: number;
  neighbors: string[];
}

const RAW_VENTS: readonly RawVent[] = [
  { id: 'v_nw', x: 2, y: 2, neighbors: ['v_nc', 'v_cw'] },
  { id: 'v_nc', x: 7, y: 2, neighbors: ['v_nw', 'v_ne_in', 'v_cc'] },
  { id: 'v_ne_in', x: 13, y: 2, neighbors: ['v_nc', 'v_ne', 'v_ce_in'] },
  { id: 'v_ne', x: 17, y: 2, neighbors: ['v_ne_in', 'v_ce'] },
  { id: 'v_cw', x: 2, y: 8, neighbors: ['v_nw', 'v_cc', 'v_sw'] },
  { id: 'v_cc', x: 7, y: 8, neighbors: ['v_cw', 'v_nc', 'v_ce_in'] },
  { id: 'v_ce_in', x: 13, y: 8, neighbors: ['v_cc', 'v_ne_in', 'v_ce', 'v_se_in'] },
  { id: 'v_ce', x: 17, y: 8, neighbors: ['v_ce_in', 'v_ne', 'v_se'] },
  { id: 'v_sw', x: 2, y: 17, neighbors: ['v_cw', 'v_sc'] },
  { id: 'v_sc', x: 7, y: 17, neighbors: ['v_sw', 'v_se_in'] },
  { id: 'v_se_in', x: 13, y: 17, neighbors: ['v_sc', 'v_se', 'v_ce_in'] },
  { id: 'v_se', x: 17, y: 17, neighbors: ['v_se_in', 'v_ce'] },
];

export const VENTS: readonly VentNode[] = RAW_VENTS.map((v) => ({
  id: v.id,
  coord: { x: v.x, y: v.y },
  roomId: getRoomIdAt({ x: v.x, y: v.y }),
  neighbors: [...v.neighbors],
}));

export const VENT_BY_ID: Record<string, VentNode> = Object.fromEntries(
  VENTS.map((v) => [v.id, v]),
);

const VENT_BY_COORD = new Map<string, VentNode>(
  VENTS.map((v) => [`${v.coord.x},${v.coord.y}`, v]),
);

export function getVentAt(c: Coord): VentNode | null {
  return VENT_BY_COORD.get(`${c.x},${c.y}`) ?? null;
}

export function getNearestVent(c: Coord): VentNode {
  let best = VENTS[0]!;
  let bestDist = manhattan(c, best.coord);
  for (let i = 1; i < VENTS.length; i++) {
    const v = VENTS[i]!;
    const d = manhattan(c, v.coord);
    if (d < bestDist) {
      best = v;
      bestDist = d;
    }
  }
  return best;
}

/**
 * Computes the next station interior temperature after one turn of thermal decay.
 * - With power ON: furnace stabilizes station toward +8°C (+2°C/turn warming, -0.5°C/turn cool-down above +8°C).
 * - With power OFF: Antarctic cold drains -2°C/turn (-3°C/turn if generator is damaged) down to exteriorTemp.
 */
export function computeThermalDecay(
  stationTemp: number,
  powerOn: boolean,
  generatorDamaged: boolean,
  exteriorTemp: number,
): number {
  if (powerOn) {
    if (stationTemp < 8) {
      return Math.min(8, stationTemp + 2);
    }
    if (stationTemp > 8) {
      return Math.max(8, stationTemp - 0.5);
    }
    return stationTemp;
  }
  const drop = generatorDamaged ? 3 : 2;
  return Math.max(exteriorTemp - 10, stationTemp - drop);
}

/** Station temperature (°C) at or below which unprotected humans suffer hypothermia. */
export const HYPOTHERMIA_TEMP = -30;
/** Hypothermia strikes on every turn divisible by this. */
export const HYPOTHERMIA_INTERVAL = 4;
/** HP lost per hypothermia strike. */
export const HYPOTHERMIA_DAMAGE = 1;

/** First turn after `turn` on which hypothermia strikes. */
export function nextHypothermiaTurn(turn: number): number {
  return (Math.floor(turn / HYPOTHERMIA_INTERVAL) + 1) * HYPOTHERMIA_INTERVAL;
}


// ---------------------------------------------------------------------------
// Station geometry (Environmental Simulation)
//
// Walls are thin: they sit on the EDGE between two 4-adjacent tiles, so every
// tile keeps its room and the renderer's room rectangles stay exact. There is a
// wall between two tiles exactly when they belong to different rooms (a corridor
// tile has room null) and no door is defined on that edge. The map border is
// solid. See docs/environment-sim.md for the drawn layout.
// ---------------------------------------------------------------------------

/** 'NS': you walk north/south through it (it sits in an east-west wall). */
export type DoorOrientation = 'NS' | 'EW';

export interface DoorDef {
  id: string;
  name: string;
  /** The two tiles the doorway joins (a is north of b, or west of b). */
  a: Coord;
  b: Coord;
  orientation: DoorOrientation;
  /** Rooms on each side (null = corridor), matching a and b. */
  rooms: [RoomId | null, RoomId | null];
}

interface RawDoor {
  id: string;
  name: string;
  a: [number, number];
  b: [number, number];
}

/**
 * Doorways. Rooms in the top two rows open on their SOUTH edge where the overhead
 * renderer already paints a threshold; side doors join the rest so that every
 * room's north wall (where the room art puts its furniture) stays solid except
 * for Sleeping Quarters (north) and Generator (north-east corner).
 */
const RAW_DOORS: readonly RawDoor[] = [
  { id: 'infirmary_s', name: 'Infirmary south door', a: [2, 4], b: [2, 5] },
  { id: 'infirmary_mess', name: 'Infirmary / Mess Hall door', a: [4, 2], b: [5, 2] },
  { id: 'mess_s', name: 'Mess Hall / Rec Room door', a: [7, 4], b: [7, 5] },
  { id: 'mess_e', name: 'Mess Hall east door', a: [9, 2], b: [10, 2] },
  { id: 'radio_w', name: 'Radio Room west door', a: [10, 2], b: [11, 2] },
  { id: 'radio_s', name: 'Radio Room south door', a: [12, 4], b: [12, 5] },
  { id: 'radio_storage', name: 'Radio Room / Storage door', a: [14, 2], b: [15, 2] },
  { id: 'storage_s', name: 'Storage south door', a: [17, 4], b: [17, 5] },
  { id: 'quarters_n', name: 'Sleeping Quarters north door', a: [2, 5], b: [2, 6] },
  { id: 'quarters_rec', name: 'Sleeping Quarters / Rec Room door', a: [4, 8], b: [5, 8] },
  { id: 'quarters_s', name: 'Sleeping Quarters south door', a: [2, 10], b: [2, 11] },
  { id: 'rec_s', name: 'Rec Room south door', a: [7, 10], b: [7, 11] },
  { id: 'rec_e', name: 'Rec Room east door', a: [10, 7], b: [11, 7] },
  { id: 'lab_w', name: 'Lab west door', a: [10, 12], b: [11, 12] },
  { id: 'lab_e', name: 'Lab east door', a: [14, 12], b: [15, 12] },
  { id: 'lab_s', name: 'Lab south door', a: [12, 14], b: [12, 15] },
  { id: 'kennel_hangar', name: 'Kennel / Hangar door', a: [4, 17], b: [5, 17] },
  { id: 'hangar_e', name: 'Hangar east door', a: [10, 17], b: [11, 17] },
  { id: 'generator_w', name: 'Generator west door', a: [14, 17], b: [15, 17] },
  { id: 'generator_n', name: 'Generator north door', a: [19, 14], b: [19, 15] },
];

export function tileIndex(c: Coord): number {
  return c.y * MAP_WIDTH + c.x;
}

export function tileAt(index: number): Coord {
  return { x: index % MAP_WIDTH, y: Math.floor(index / MAP_WIDTH) };
}

function edgeKey(a: Coord, b: Coord): number {
  const i = tileIndex(a);
  const j = tileIndex(b);
  return i < j ? i * 1024 + j : j * 1024 + i;
}

export const DOORS: readonly DoorDef[] = RAW_DOORS.map((d) => {
  const a = { x: d.a[0], y: d.a[1] };
  const b = { x: d.b[0], y: d.b[1] };
  return {
    id: d.id,
    name: d.name,
    a,
    b,
    orientation: a.x === b.x ? 'NS' : 'EW',
    rooms: [getRoomIdAt(a), getRoomIdAt(b)],
  };
});

export const DOOR_BY_ID: Record<string, DoorDef> = Object.fromEntries(DOORS.map((d) => [d.id, d]));
export const DOOR_IDS: readonly string[] = DOORS.map((d) => d.id);

const DOOR_BY_EDGE = new Map<number, DoorDef>(DOORS.map((d) => [edgeKey(d.a, d.b), d]));

/** The door on the edge between two 4-adjacent tiles, if any. */
export function doorBetween(a: Coord, b: Coord): DoorDef | null {
  if (manhattan(a, b) !== 1) return null;
  return DOOR_BY_EDGE.get(edgeKey(a, b)) ?? null;
}

/** True when a solid wall (not a doorway) separates two 4-adjacent in-bounds tiles. */
export function isWallBetween(a: Coord, b: Coord): boolean {
  if (manhattan(a, b) !== 1 || !inBounds(a) || !inBounds(b)) return true;
  if (getRoomIdAt(a) === getRoomIdAt(b)) return false;
  return !DOOR_BY_EDGE.has(edgeKey(a, b));
}

/** A wall segment on the edge between two tiles, for the renderer. */
export interface WallSegment {
  a: Coord;
  b: Coord;
  orientation: DoorOrientation;
}

/** Every interior wall segment (the map border is also solid but not listed). */
export const WALLS: readonly WallSegment[] = (() => {
  const out: WallSegment[] = [];
  for (let y = 0; y < MAP_HEIGHT; y++) {
    for (let x = 0; x < MAP_WIDTH; x++) {
      const a = { x, y };
      const east = { x: x + 1, y };
      const south = { x, y: y + 1 };
      if (inBounds(east) && isWallBetween(a, east)) out.push({ a, b: east, orientation: 'EW' });
      if (inBounds(south) && isWallBetween(a, south)) out.push({ a, b: south, orientation: 'NS' });
    }
  }
  return out;
})();

export interface FurnitureDef {
  x: number;
  y: number;
  roomId: RoomId;
  label: string;
}

/** What the room art shows along each north wall. */
const FURNITURE_LABELS: Record<RoomId, string> = {
  infirmary: 'Medical beds and cabinets',
  mess_hall: 'Galley counters',
  radio_room: 'Radio consoles',
  storage: 'Supply crates',
  sleeping_quarters: 'Bunks and lockers',
  rec_room: 'Couch, TV and stove',
  lab: 'Lab benches',
  kennel: 'Dog kennels',
  hangar: 'Workbench and helicopter',
  generator: 'Generator block',
};

/**
 * Furniture fills each room's north row (y1), as in the room art, leaving gaps
 * for doorways and floor vents. Furniture tiles cannot be walked on; they do not
 * block sight (it is all low against the wall).
 */
export const FURNITURE: readonly FurnitureDef[] = (() => {
  const keep = new Set<number>();
  for (const d of DOORS) {
    keep.add(tileIndex(d.a));
    keep.add(tileIndex(d.b));
  }
  for (const v of RAW_VENTS) keep.add(tileIndex(v));
  const out: FurnitureDef[] = [];
  for (const room of ROOMS) {
    for (let x = room.x1; x <= room.x2; x++) {
      const c = { x, y: room.y1 };
      if (!keep.has(tileIndex(c))) out.push({ x, y: room.y1, roomId: room.id, label: FURNITURE_LABELS[room.id] });
    }
  }
  return out;
})();

const FURNITURE_TILES = new Set<number>(FURNITURE.map((f) => tileIndex(f)));

export function isFurniture(c: Coord): boolean {
  return FURNITURE_TILES.has(tileIndex(c));
}

/** In bounds and not furniture. */
export function isWalkable(c: Coord): boolean {
  return inBounds(c) && !FURNITURE_TILES.has(tileIndex(c));
}
