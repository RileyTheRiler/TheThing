import { LOCKED_DOOR_COST, type DoorState } from './environment';
import {
  DOORS,
  getRoomIdAt,
  inBounds,
  isWalkable,
  isWallBetween,
  doorBetween,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  stepCoord,
  tileAt,
  tileIndex,
  VENT_BY_ID,
  VENTS,
} from './map';
import type { Coord, Direction, RoomId } from './types';

/**
 * Station topology: the 20×20 map as a graph of spaces joined by connectors.
 *
 * Everything here is computed from ROOMS, DOORS, VENTS and the wall rule in map.ts;
 * there is no second map to maintain. It is public, static, JSON-safe data that a
 * tile view, a cutaway view or a port can read. The rules do not read it.
 *
 * IDs: rooms, doors and vents keep their map.ts ids. A passage (tiles outside every
 * room) is `passage_<x>_<y>` after its first tile in reading order, and a duct is
 * `duct:<vent>~<vent>` with the vents in alphabetical order.
 */

/** ALCOVE: an enclosed passage one tile wide. CORRIDOR: any other passage. */
export type SpaceKind = 'ROOM' | 'CORRIDOR' | 'ALCOVE';

export interface StationSpace {
  id: string;
  kind: SpaceKind;
  name: string;
  /** null for passages. */
  roomId: RoomId | null;
  /** Inclusive bounding box. Passages need not fill theirs; use `tiles`. */
  bounds: { x1: number; y1: number; x2: number; y2: number };
  /** Every tile as a tileIndex, ascending, furniture included. */
  tiles: readonly number[];
  walkableTiles: number;
  ventIds: readonly string[];
  /** Doors and ducts with an end in this space. */
  connectorIds: readonly string[];
}

export type ConnectorKind = 'DOOR' | 'DUCT';

export interface StationConnector {
  id: string;
  kind: ConnectorKind;
  name: string;
  /** Space at each end, matching `ends`. A duct can join two vents in one space. */
  spaces: readonly [string, string];
  ends: readonly [Coord, Coord];
  /** Doors are walked through by anyone; ducts need a crawl from a vent tile. */
  traversal: 'WALK' | 'CRAWL';
}

export interface StationTopology {
  spaces: readonly StationSpace[];
  connectors: readonly StationConnector[];
}

const STEPS: readonly Direction[] = ['N', 'E', 'S', 'W'];

/** Tiles reachable from `start` without crossing a wall or a doorway. */
function floodSpace(start: number, claimed: Set<number>): number[] {
  const tiles = [start];
  claimed.add(start);
  for (let i = 0; i < tiles.length; i++) {
    const from = tileAt(tiles[i]!);
    for (const dir of STEPS) {
      const to = stepCoord(from, dir);
      if (!inBounds(to) || isWallBetween(from, to) || doorBetween(from, to)) continue;
      const index = tileIndex(to);
      if (claimed.has(index)) continue;
      claimed.add(index);
      tiles.push(index);
    }
  }
  return tiles.sort((a, b) => a - b);
}

function buildTopology(): StationTopology {
  const claimed = new Set<number>();
  const spaceOfTile = new Map<number, string>();
  const drafts: Omit<StationSpace, 'connectorIds'>[] = [];

  for (let start = 0; start < MAP_WIDTH * MAP_HEIGHT; start++) {
    if (claimed.has(start)) continue;
    const tiles = floodSpace(start, claimed);
    const coords = tiles.map(tileAt);
    const xs = coords.map((c) => c.x);
    const ys = coords.map((c) => c.y);
    const bounds = { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
    const first = coords[0]!;
    const roomId = getRoomIdAt(first);
    const narrow = bounds.x1 === bounds.x2 || bounds.y1 === bounds.y2;
    const kind: SpaceKind = roomId ? 'ROOM' : narrow ? 'ALCOVE' : 'CORRIDOR';
    const id = roomId ?? `passage_${first.x}_${first.y}`;
    for (const t of tiles) spaceOfTile.set(t, id);
    drafts.push({
      id,
      kind,
      name: roomId ? ROOM_BY_ID[roomId].name : `${kind === 'ALCOVE' ? 'Alcove' : 'Corridor'} (${first.x},${first.y})`,
      roomId,
      bounds,
      tiles,
      walkableTiles: coords.filter(isWalkable).length,
      ventIds: VENTS.filter((v) => spaceOfTile.get(tileIndex(v.coord)) === id).map((v) => v.id),
    });
  }

  const spaceAt = (c: Coord): string => spaceOfTile.get(tileIndex(c))!;
  const connectors: StationConnector[] = DOORS.map((d) => ({
    id: d.id,
    kind: 'DOOR',
    name: d.name,
    spaces: [spaceAt(d.a), spaceAt(d.b)],
    ends: [{ ...d.a }, { ...d.b }],
    traversal: 'WALK',
  }));
  for (const vent of VENTS) {
    for (const otherId of vent.neighbors) {
      // Each duct is listed from both vents; keep it once.
      if (vent.id > otherId) continue;
      const other = VENT_BY_ID[otherId]!;
      connectors.push({
        id: `duct:${vent.id}~${otherId}`,
        kind: 'DUCT',
        name: `Duct ${vent.id} to ${otherId}`,
        spaces: [spaceAt(vent.coord), spaceAt(other.coord)],
        ends: [{ ...vent.coord }, { ...other.coord }],
        traversal: 'CRAWL',
      });
    }
  }

  return {
    spaces: drafts.map((s) => ({
      ...s,
      connectorIds: connectors.filter((c) => c.spaces.includes(s.id)).map((c) => c.id),
    })),
    connectors,
  };
}

export const STATION_TOPOLOGY: StationTopology = buildTopology();

export const SPACE_BY_ID: Readonly<Record<string, StationSpace>> = Object.fromEntries(
  STATION_TOPOLOGY.spaces.map((s) => [s.id, s]),
);

export const CONNECTOR_BY_ID: Readonly<Record<string, StationConnector>> = Object.fromEntries(
  STATION_TOPOLOGY.connectors.map((c) => [c.id, c]),
);

const SPACE_BY_TILE: ReadonlyMap<number, StationSpace> = new Map(
  STATION_TOPOLOGY.spaces.flatMap((s) => s.tiles.map((t) => [t, s] as const)),
);

export function getSpaceAt(c: Coord): StationSpace | null {
  return inBounds(c) ? SPACE_BY_TILE.get(tileIndex(c)) ?? null : null;
}

/** Sound lost crossing each kind of connector, in whole loudness points. */
export const SOUND_LOSS = { OPEN_DOOR: 1, SHUT_DOOR: 3, DUCT: 2 } as const;

export interface ConnectorCondition {
  /** Can be crossed this turn without unlocking or breaking anything. */
  passable: boolean;
  /** Planning cost in turns, as the pathfinder counts it. */
  cost: number;
  seeThrough: boolean;
  soundLoss: number;
}

type DoorStates = Readonly<Record<string, DoorState>>;

/** What a connector allows right now, given the public door states. */
export function getConnectorCondition(connector: StationConnector, doors: DoorStates): ConnectorCondition {
  if (connector.kind === 'DUCT') {
    return { passable: true, cost: 1, seeThrough: false, soundLoss: SOUND_LOSS.DUCT };
  }
  const door = doors[connector.id];
  if (!door) throw new RangeError(`No state for door "${connector.id}"`);
  const open = door === 'OPEN' || door === 'BROKEN';
  const locked = door === 'LOCKED';
  return {
    passable: !locked,
    cost: locked ? LOCKED_DOOR_COST : 1,
    seeThrough: open,
    soundLoss: open ? SOUND_LOSS.OPEN_DOOR : SOUND_LOSS.SHUT_DOOR,
  };
}

/**
 * Spaces a sound of `loudness` reaches, with the loudness left in each (always
 * above 0). Descriptive only: nobody in the simulation reacts to it yet.
 */
export function getSoundReach(spaceId: string, loudness: number, doors: DoorStates): Record<string, number> {
  if (!SPACE_BY_ID[spaceId]) throw new RangeError(`Unknown space "${spaceId}"`);
  const reach: Record<string, number> = {};
  if (loudness <= 0) return reach;
  reach[spaceId] = loudness;
  const queue = [spaceId];
  for (let i = 0; i < queue.length; i++) {
    const from = queue[i]!;
    for (const id of SPACE_BY_ID[from]!.connectorIds) {
      const connector = CONNECTOR_BY_ID[id]!;
      const to = connector.spaces[0] === from ? connector.spaces[1] : connector.spaces[0];
      const left = reach[from]! - getConnectorCondition(connector, doors).soundLoss;
      if (left > (reach[to] ?? 0)) {
        reach[to] = left;
        queue.push(to);
      }
    }
  }
  return reach;
}
