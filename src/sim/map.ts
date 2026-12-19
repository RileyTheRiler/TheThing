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

export function inSameRoomOrAdjacent(a: Coord, b: Coord): boolean {
  const ra = getRoomIdAt(a);
  const rb = getRoomIdAt(b);
  if (ra !== null && ra === rb) return true;
  return manhattan(a, b) <= 1;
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
