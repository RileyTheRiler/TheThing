/**
 * Environmental Simulation: doors, collision, pathfinding, line of sight,
 * footprints and environmental evidence. Headless and RNG-free: nothing here
 * draws from the game's SeededRng, so the dice stream of a seed is untouched by
 * the environment itself (movement changes positions, and positions change
 * which rolls happen, but no roll is ever spent here).
 *
 * Privacy: footprints remember who made them (`makerId`) for future forensics,
 * but no public view (getEnvironmentView, PlayerView) ever includes it, and no
 * evidence records who caused it. Nothing here reads `infected`.
 */
import {
  DIR_DELTAS,
  DOOR_BY_ID,
  DOOR_IDS,
  DOORS,
  doorBetween,
  FURNITURE,
  getRoomIdAt,
  getRoomNameAt,
  inBounds,
  isWallBetween,
  isWalkable,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOM_BY_ID,
  ROOMS,
  tileAt,
  tileIndex,
  VENTS,
  WALLS,
  type DoorDef,
  type DoorOrientation,
  type FurnitureDef,
  type WallSegment,
} from './map';
import type { Action, Coord, CrewId, CrewMember, Direction, RoomDef, SimState, VentNode } from './types';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

/**
 * OPEN: walk through, see through. CLOSED: walk through (it swings shut behind
 * you), blocks sight. LOCKED: blocks walking and sight until unlocked.
 * BROKEN: smashed off its hinges by an exposed Thing; permanently open.
 */
export type DoorState = 'OPEN' | 'CLOSED' | 'LOCKED' | 'BROKEN';
export type DoorOp = 'OPEN' | 'CLOSE' | 'LOCK' | 'UNLOCK';

/** MacReady works a door he is standing beside (on either side of it). */
export interface DoorAction {
  type: 'DOOR';
  doorId: string;
  op: DoorOp;
}

/** Everything `step` accepts. `Action` is unchanged so existing UI records stay exhaustive. */
export type PlayerAction = Action | DoorAction;

export type Tread = 'BOOT' | 'SNOW' | 'BLOOD';

export interface Footprint {
  x: number;
  y: number;
  turn: number;
  /** Direction the walker was heading when they stepped onto this tile. */
  dir: Direction;
  tread: Tread;
  /** PRIVATE: who left it. Never exposed in a view. */
  makerId: CrewId;
}

export type EvidenceKind = 'BLOOD' | 'BODY' | 'VENT_DISTURBED' | 'TAMPERING' | 'BROKEN_DOOR';

export interface EnvironmentEvidence {
  id: number;
  kind: EvidenceKind;
  x: number;
  y: number;
  turn: number;
  /** Turn after which it is gone; null = permanent. */
  expiresTurn: number | null;
  detail: string;
}

export type EnvironmentEventKind =
  | 'DOOR_OPENED'
  | 'DOOR_CLOSED'
  | 'DOOR_LOCKED'
  | 'DOOR_UNLOCKED'
  | 'DOOR_BROKEN'
  | 'DOOR_BLOCKED'
  | 'EVIDENCE_FOUND';

/** Public by construction: `actorId` is only set when MacReady could see who did it. */
export interface EnvironmentEvent {
  turn: number;
  kind: EnvironmentEventKind;
  doorId?: string;
  evidenceId?: number;
  pos?: Coord;
  actorId?: CrewId;
  message: string;
}

export interface EnvironmentState {
  doors: Record<string, DoorState>;
  footprints: Footprint[];
  evidence: EnvironmentEvidence[];
  nextEvidenceId: number;
  /** Evidence ids MacReady has seen, in the order he found them. */
  discovered: number[];
  /** PRIVATE: steps of snowy tread left per crew member. */
  snowSteps: Partial<Record<CrewId, number>>;
  events: EnvironmentEvent[];
}

// ---------------------------------------------------------------------------
// Tuning
// ---------------------------------------------------------------------------

export const FOOTPRINT_TTL = 8;
export const MAX_FOOTPRINTS = 240;
export const BLOOD_TTL = 40;
export const VENT_DISTURBED_TTL = 8;
export const SNOW_STEPS = 3;
/** Line of sight radius in tiles with the lights on, and by flashlight in a blackout. */
export const SIGHT_RADIUS_POWER = 7;
export const SIGHT_RADIUS_DARK = 3;
export const MAX_ENVIRONMENT_EVENTS = 200;
/** Planning cost of a locked door: a turn to unlock (or smash) plus the step. */
export const LOCKED_DOOR_COST = 4;
/** Rooms cold enough to leave snow on boots. */
const SNOWY_ROOMS = new Set(['kennel', 'hangar']);

/** Kennel and Hangar: walking out of them tracks snow for a few steps. */
export function isSnowyRoom(room: string | null): boolean {
  return room !== null && SNOWY_ROOMS.has(room);
}

export const DOOR_STATES: readonly DoorState[] = ['OPEN', 'CLOSED', 'LOCKED', 'BROKEN'];
export const DIRECTIONS: readonly Direction[] = ['N', 'E', 'S', 'W'];

export function createEnvironment(): EnvironmentState {
  const doors: Record<string, DoorState> = {};
  for (const id of DOOR_IDS) doors[id] = 'CLOSED';
  return { doors, footprints: [], evidence: [], nextEvidenceId: 1, discovered: [], snowSteps: {}, events: [] };
}

// ---------------------------------------------------------------------------
// Collision
// ---------------------------------------------------------------------------

export type StepBlocker = 'OUT_OF_BOUNDS' | 'WALL' | 'FURNITURE' | 'LOCKED';

type DoorStates = Readonly<Record<string, DoorState>>;

/** Why a single step from `from` toward `dir` is impossible, or null if it is allowed. */
export function stepBlocker(doors: DoorStates, from: Coord, dir: Direction): StepBlocker | null {
  const d = DIR_DELTAS[dir];
  const to = { x: from.x + d.x, y: from.y + d.y };
  if (!inBounds(to)) return 'OUT_OF_BOUNDS';
  if (isWallBetween(from, to)) return 'WALL';
  if (!isWalkable(to)) return 'FURNITURE';
  const door = doorBetween(from, to);
  if (door && doors[door.id] === 'LOCKED') return 'LOCKED';
  return null;
}

export function canStep(doors: DoorStates, from: Coord, dir: Direction): boolean {
  return stepBlocker(doors, from, dir) === null;
}

function blocksSight(doors: DoorStates, a: Coord, b: Coord): boolean {
  if (isWallBetween(a, b)) return true;
  const door = doorBetween(a, b);
  if (!door) return false;
  const s = doors[door.id];
  return s === 'CLOSED' || s === 'LOCKED';
}

// ---------------------------------------------------------------------------
// Pathfinding (distance fields, cached per target and locked-door set)
// ---------------------------------------------------------------------------

const TILE_COUNT = MAP_WIDTH * MAP_HEIGHT;
const UNREACHABLE = 0x7fff;
const fieldCache = new Map<string, Int16Array>();

function lockSignature(doors: DoorStates): string {
  let sig = '';
  for (const id of DOOR_IDS) if (doors[id] === 'LOCKED') sig += id + ',';
  return sig;
}

/** Cost of stepping from a to the adjacent b, or null if impossible (locked doors cost extra). */
function edgeCost(doors: DoorStates, a: Coord, b: Coord): number | null {
  if (!inBounds(b) || isWallBetween(a, b) || !isWalkable(b)) return null;
  const door = doorBetween(a, b);
  return door && doors[door.id] === 'LOCKED' ? LOCKED_DOOR_COST : 1;
}

/** Cost-to-target from every tile (UNREACHABLE where no path). Deterministic bucket Dijkstra. */
function distanceField(doors: DoorStates, target: Coord): Int16Array {
  const key = `${lockSignature(doors)}|${tileIndex(target)}`;
  const cached = fieldCache.get(key);
  if (cached) return cached;
  const dist = new Int16Array(TILE_COUNT).fill(UNREACHABLE);
  const buckets: number[][] = [[tileIndex(target)]];
  dist[tileIndex(target)] = 0;
  for (let cost = 0; cost < buckets.length; cost++) {
    const bucket = buckets[cost];
    if (!bucket) continue;
    for (let k = 0; k < bucket.length; k++) {
      const i = bucket[k]!;
      if (dist[i] !== cost) continue;
      const c = tileAt(i);
      for (const dir of DIRECTIONS) {
        const d = DIR_DELTAS[dir];
        const n = { x: c.x + d.x, y: c.y + d.y };
        // Walking n -> c (toward the target) costs what entering c from n costs.
        if (!inBounds(n) || !isWalkable(n)) continue;
        const w = edgeCost(doors, n, c);
        if (w === null) continue;
        const ni = tileIndex(n);
        const nd = cost + w;
        if (nd < dist[ni]!) {
          dist[ni] = nd;
          (buckets[nd] ??= []).push(ni);
        }
      }
    }
  }
  if (fieldCache.size > 4096) fieldCache.clear();
  fieldCache.set(key, dist);
  return dist;
}

/** Walking cost from `from` to `to` (locked doors cost LOCKED_DOOR_COST), Infinity if unreachable. */
export function pathDistance(doors: DoorStates, from: Coord, to: Coord): number {
  if (from.x === to.x && from.y === to.y) return 0;
  const field = distanceField(doors, to);
  if (isWalkable(from)) {
    const d = field[tileIndex(from)]!;
    return d === UNREACHABLE ? Infinity : d;
  }
  // Standing on furniture (old saves): the best neighbour plus the step off.
  const next = nextStep(doors, from, to);
  return next ? next.cost : Infinity;
}

export interface NextStep {
  dir: Direction;
  to: Coord;
  /** The door this step passes through, if any. */
  door: DoorDef | null;
  /** That door is locked: the walker must unlock (or smash) it first. */
  locked: boolean;
  /** Total remaining cost via this step. */
  cost: number;
}

/**
 * The first step of a shortest walk from `from` to `to`, or null when already
 * there or no walk exists. Ties break N, E, S, W, so it is deterministic and,
 * because every step strictly lowers the remaining cost, it never oscillates.
 */
export function nextStep(doors: DoorStates, from: Coord, to: Coord): NextStep | null {
  if (from.x === to.x && from.y === to.y) return null;
  if (!isWalkable(to)) return null;
  const field = distanceField(doors, to);
  let best: NextStep | null = null;
  for (const dir of DIRECTIONS) {
    const d = DIR_DELTAS[dir];
    const n = { x: from.x + d.x, y: from.y + d.y };
    const w = edgeCost(doors, from, n);
    if (w === null) continue;
    const rest = field[tileIndex(n)]!;
    if (rest === UNREACHABLE) continue;
    const cost = w + rest;
    if (!best || cost < best.cost) {
      const door = doorBetween(from, n);
      best = { dir, to: n, door, locked: w === LOCKED_DOOR_COST && door !== null, cost };
    }
  }
  return best;
}

/** The whole walk from `from` to `to` (excluding `from`), or null if unreachable. */
export function findPath(doors: DoorStates, from: Coord, to: Coord): Coord[] | null {
  const out: Coord[] = [];
  let cur = from;
  for (let guard = 0; guard < TILE_COUNT; guard++) {
    if (cur.x === to.x && cur.y === to.y) return out;
    const s = nextStep(doors, cur, to);
    if (!s) return null;
    out.push(s.to);
    cur = s.to;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Line of sight
// ---------------------------------------------------------------------------

const sightCache = new Map<string, ReadonlySet<number>>();

function sightSignature(doors: DoorStates): string {
  let sig = '';
  for (const id of DOOR_IDS) {
    const s = doors[id];
    sig += s === 'CLOSED' || s === 'LOCKED' ? '1' : '0';
  }
  return sig;
}

/**
 * Grid ray from tile centre to tile centre. Crossing an edge that blocks sight
 * stops it; a ray through an exact corner passes if either way round is clear.
 */
export function hasLineOfSight(doors: DoorStates, from: Coord, to: Coord): boolean {
  let x = from.x;
  let y = from.y;
  const dx = Math.abs(to.x - x);
  const dy = Math.abs(to.y - y);
  const sx = to.x > x ? 1 : -1;
  const sy = to.y > y ? 1 : -1;
  let err = dx - dy;
  let steps = dx + dy;
  while (steps > 0) {
    const e2 = 2 * err;
    const cur = { x, y };
    if (e2 > -dy && e2 < dx) {
      // Exact corner: diagonal move.
      const viaX = { x: x + sx, y };
      const viaY = { x, y: y + sy };
      const dest = { x: x + sx, y: y + sy };
      const clearX = !blocksSight(doors, cur, viaX) && !blocksSight(doors, viaX, dest);
      const clearY = !blocksSight(doors, cur, viaY) && !blocksSight(doors, viaY, dest);
      if (!clearX && !clearY) return false;
      err += -dy + dx;
      x += sx;
      y += sy;
      steps -= 2;
    } else if (e2 > -dy) {
      const next = { x: x + sx, y };
      if (blocksSight(doors, cur, next)) return false;
      err -= dy;
      x += sx;
      steps -= 1;
    } else {
      const next = { x, y: y + sy };
      if (blocksSight(doors, cur, next)) return false;
      err += dx;
      y += sy;
      steps -= 1;
    }
  }
  return true;
}

export function sightRadius(powerOn: boolean): number {
  return powerOn ? SIGHT_RADIUS_POWER : SIGHT_RADIUS_DARK;
}

/**
 * Tiles visible from `from`: every tile of the room you stand in (as before this
 * milestone), plus every tile within the sight radius that a ray reaches without
 * crossing a wall or a closed/locked door. Returned as tile indices.
 */
export function visibleTileSet(doors: DoorStates, from: Coord, powerOn: boolean): ReadonlySet<number> {
  const key = `${tileIndex(from)}|${powerOn ? 1 : 0}|${sightSignature(doors)}`;
  const cached = sightCache.get(key);
  if (cached) return cached;
  const out = new Set<number>();
  const room = getRoomIdAt(from);
  if (room !== null) {
    const r = ROOM_BY_ID[room];
    for (let y = r.y1; y <= r.y2; y++) for (let x = r.x1; x <= r.x2; x++) out.add(tileIndex({ x, y }));
  }
  const radius = sightRadius(powerOn);
  const r2 = (radius + 0.5) * (radius + 0.5);
  for (let y = from.y - radius; y <= from.y + radius; y++) {
    for (let x = from.x - radius; x <= from.x + radius; x++) {
      const t = { x, y };
      if (!inBounds(t)) continue;
      const ddx = x - from.x;
      const ddy = y - from.y;
      if (ddx * ddx + ddy * ddy > r2) continue;
      if (hasLineOfSight(doors, from, t)) out.add(tileIndex(t));
    }
  }
  if (sightCache.size > 4096) sightCache.clear();
  sightCache.set(key, out);
  return out;
}

/** Can MacReady (or anyone) standing at `from` see tile `to` right now? */
export function canSeeTile(doors: DoorStates, from: Coord, to: Coord, powerOn: boolean): boolean {
  return visibleTileSet(doors, from, powerOn).has(tileIndex(to));
}

/** MacReady's current visible tiles (empty if he is dead). */
export function playerVisibleTiles(state: SimState): ReadonlySet<number> {
  const p = state.crew.macready;
  if (!p.alive) return new Set();
  return visibleTileSet(state.environment.doors, p.pos, state.powerOn);
}

// ---------------------------------------------------------------------------
// Door operations
// ---------------------------------------------------------------------------

function pushEnvEvent(state: SimState, e: Omit<EnvironmentEvent, 'turn'>): void {
  const events = state.environment.events;
  // Fixed key order so a save round-trips byte for byte.
  const out: EnvironmentEvent = { turn: state.turn, kind: e.kind, message: e.message };
  if (e.doorId !== undefined) out.doorId = e.doorId;
  if (e.evidenceId !== undefined) out.evidenceId = e.evidenceId;
  if (e.pos !== undefined) out.pos = { x: e.pos.x, y: e.pos.y };
  if (e.actorId !== undefined) out.actorId = e.actorId;
  events.push(out);
  if (events.length > MAX_ENVIRONMENT_EVENTS) events.splice(0, events.length - MAX_ENVIRONMENT_EVENTS);
}

/** MacReady is on one of the door's two tiles. */
export function isBesideDoor(pos: Coord, door: DoorDef): boolean {
  return (pos.x === door.a.x && pos.y === door.a.y) || (pos.x === door.b.x && pos.y === door.b.y);
}

/** The state a door op would produce, or null if the op makes no sense from `current`. */
export function doorOpResult(current: DoorState, op: DoorOp): DoorState | null {
  if (current === 'BROKEN') return null;
  switch (op) {
    case 'OPEN':
      return current === 'CLOSED' ? 'OPEN' : null;
    case 'CLOSE':
      return current === 'OPEN' ? 'CLOSED' : null;
    case 'LOCK':
      return current === 'OPEN' || current === 'CLOSED' ? 'LOCKED' : null;
    case 'UNLOCK':
      return current === 'LOCKED' ? 'CLOSED' : null;
  }
}

const OP_EVENT: Record<DoorOp, EnvironmentEventKind> = {
  OPEN: 'DOOR_OPENED',
  CLOSE: 'DOOR_CLOSED',
  LOCK: 'DOOR_LOCKED',
  UNLOCK: 'DOOR_UNLOCKED',
};
const OP_VERB: Record<DoorOp, string> = { OPEN: 'opens', CLOSE: 'shuts', LOCK: 'locks', UNLOCK: 'unlocks' };

/** Applies MacReady's door action. Returns false (and changes nothing) if it is not possible. */
export function applyDoorAction(state: SimState, action: DoorAction): boolean {
  const door = DOOR_BY_ID[action.doorId];
  const player = state.crew.macready;
  if (!door || !player.alive || !isBesideDoor(player.pos, door)) return false;
  const next = doorOpResult(state.environment.doors[door.id]!, action.op);
  if (!next) return false;
  state.environment.doors[door.id] = next;
  pushEnvEvent(state, {
    kind: OP_EVENT[action.op],
    doorId: door.id,
    actorId: 'macready',
    message: `MacReady ${OP_VERB[action.op]} the ${door.name}.`,
  });
  return true;
}

/**
 * An NPC whose path runs through a locked door spends its move on it: exposed
 * Things smash it off its hinges, everyone else unlocks it. Who did it is only
 * public if MacReady can see them.
 */
export function forceLockedDoor(state: SimState, member: CrewMember, door: DoorDef): void {
  const visible = playerVisibleTiles(state).has(tileIndex(member.pos));
  const who = visible ? member.name : 'Someone';
  if (member.exposed) {
    state.environment.doors[door.id] = 'BROKEN';
    pushEnvEvent(state, {
      kind: 'DOOR_BROKEN',
      doorId: door.id,
      ...(visible ? { actorId: member.id } : {}),
      message: `${visible ? member.name : 'Something'} smashes the ${door.name} off its hinges.`,
    });
    const at = door.b;
    addEvidence(state, 'BROKEN_DOOR', at, null, `The ${door.name} hangs off its hinges, the frame splintered.`);
  } else {
    state.environment.doors[door.id] = 'CLOSED';
    pushEnvEvent(state, {
      kind: 'DOOR_UNLOCKED',
      doorId: door.id,
      ...(visible ? { actorId: member.id } : {}),
      message: `${who} unlocks the ${door.name}.`,
    });
  }
}

/** MacReady walked into a locked door. Public (it is his own bump). */
export function noteBlockedByLock(state: SimState, door: DoorDef): void {
  pushEnvEvent(state, {
    kind: 'DOOR_BLOCKED',
    doorId: door.id,
    actorId: 'macready',
    message: `The ${door.name} is locked.`,
  });
}

// ---------------------------------------------------------------------------
// Footprints & evidence
// ---------------------------------------------------------------------------

/** Leaves a print on the tile `member` just stepped onto. RNG-free. */
export function recordFootstep(state: SimState, member: CrewMember, dir: Direction): void {
  const env = state.environment;
  const room = getRoomIdAt(member.pos);
  const inSnow = room !== null && SNOWY_ROOMS.has(room);
  const snow = env.snowSteps[member.id] ?? 0;
  const tread: Tread = member.hp < member.maxHp ? 'BLOOD' : inSnow || snow > 0 ? 'SNOW' : 'BOOT';
  env.footprints.push({ x: member.pos.x, y: member.pos.y, turn: state.turn, dir, tread, makerId: member.id });
  if (env.footprints.length > MAX_FOOTPRINTS) env.footprints.splice(0, env.footprints.length - MAX_FOOTPRINTS);
  if (inSnow) env.snowSteps[member.id] = SNOW_STEPS;
  else if (snow > 1) env.snowSteps[member.id] = snow - 1;
  else delete env.snowSteps[member.id];
}

/**
 * Adds an evidence item. A VENT_DISTURBED at a tile that already has one just
 * refreshes it. `ttl` null = permanent.
 */
export function addEvidence(
  state: SimState,
  kind: EvidenceKind,
  at: Coord,
  ttl: number | null,
  detail: string,
): EnvironmentEvidence {
  const env = state.environment;
  if (kind === 'VENT_DISTURBED' || kind === 'BLOOD') {
    const existing = env.evidence.find((e) => e.kind === kind && e.x === at.x && e.y === at.y);
    if (existing) {
      existing.turn = state.turn;
      existing.expiresTurn = ttl === null ? null : state.turn + ttl;
      existing.detail = detail;
      return existing;
    }
  }
  const item: EnvironmentEvidence = {
    id: env.nextEvidenceId++,
    kind,
    x: at.x,
    y: at.y,
    turn: state.turn,
    expiresTurn: ttl === null ? null : state.turn + ttl,
    detail,
  };
  env.evidence.push(item);
  return item;
}

/** Someone came out of a vent here. */
export function markVentDisturbed(state: SimState, vent: Coord): void {
  addEvidence(state, 'VENT_DISTURBED', vent, VENT_DISTURBED_TTL, `The vent grate in ${getRoomNameAt(vent)} has been pushed ajar.`);
}

/** Someone was hurt here (not by the cold). */
export function markBlood(state: SimState, at: Coord): void {
  addEvidence(state, 'BLOOD', at, BLOOD_TTL, `Fresh blood spattered across the floor in ${getRoomNameAt(at)}.`);
}

/** Someone died here. */
export function markBody(state: SimState, member: CrewMember): void {
  addEvidence(state, 'BODY', member.pos, null, `${member.name}'s body lies in ${getRoomNameAt(member.pos)}.`);
}

/**
 * End-of-turn environment pass (RNG-free): SABOTAGE events leave tampering
 * marks where the saboteur stood, stale prints and evidence expire, and MacReady
 * discovers any evidence now in his sight.
 */
export function updateEnvironment(state: SimState, firstNewEvent: number): void {
  const env = state.environment;
  for (let i = firstNewEvent; i < state.events.length; i++) {
    const e = state.events[i]!;
    if (e.type === 'SABOTAGE' && e.actorId) {
      const at = state.crew[e.actorId].pos;
      addEvidence(state, 'TAMPERING', at, null, `Fresh tool marks and torn wiring in ${getRoomNameAt(at)}.`);
    }
  }
  env.footprints = env.footprints.filter((f) => state.turn - f.turn < FOOTPRINT_TTL);
  env.evidence = env.evidence.filter((e) => e.expiresTurn === null || state.turn <= e.expiresTurn);

  const seen = playerVisibleTiles(state);
  const known = new Set(env.discovered);
  for (const item of env.evidence) {
    if (known.has(item.id) || !seen.has(tileIndex(item))) continue;
    env.discovered.push(item.id);
    pushEnvEvent(state, { kind: 'EVIDENCE_FOUND', evidenceId: item.id, pos: { x: item.x, y: item.y }, message: item.detail });
  }
}

// ---------------------------------------------------------------------------
// Public rendering interface
// ---------------------------------------------------------------------------

/** Static station geometry: never changes during a game. */
export interface StationLayout {
  width: number;
  height: number;
  rooms: readonly RoomDef[];
  doors: readonly DoorDef[];
  walls: readonly WallSegment[];
  furniture: readonly FurnitureDef[];
  vents: readonly VentNode[];
}

export function getStationLayout(): StationLayout {
  return { width: MAP_WIDTH, height: MAP_HEIGHT, rooms: ROOMS, doors: DOORS, walls: WALLS, furniture: FURNITURE, vents: VENTS };
}

export interface DoorView {
  id: string;
  name: string;
  a: Coord;
  b: Coord;
  orientation: DoorOrientation;
  state: DoorState;
}

export interface FootprintView {
  x: number;
  y: number;
  dir: Direction;
  tread: Tread;
  /** Turns since it was left (0 = this turn). */
  age: number;
  /** 1 = fresh, falling to near 0 just before it fades. Drive opacity with it. */
  freshness: number;
}

export interface EvidenceView {
  /** Order of discovery, from 1 (see publicEvidenceId). Not the engine's evidence id. */
  id: number;
  kind: EvidenceKind;
  x: number;
  y: number;
  /** Turn it was left (or last refreshed). */
  turn: number;
  detail: string;
  /** In MacReady's sight right now. */
  visibleNow: boolean;
}

export interface EnvironmentView {
  turn: number;
  powerOn: boolean;
  /** Line-of-sight radius in tiles this turn (flashlight in a blackout). */
  sightRadius: number;
  doors: DoorView[];
  /** Tiles MacReady can see right now. Draw everything else as fog/remembered. */
  visibleTiles: Coord[];
  /** Footprints on visible tiles only, oldest first. */
  footprints: FootprintView[];
  /** Evidence MacReady has found and that still exists (remembered when out of sight). */
  evidence: EvidenceView[];
  /** Public environment log (door changes, evidence found), oldest first. */
  events: EnvironmentEvent[];
}

/**
 * The number MacReady knows a piece of evidence by: 1 for the first he found, and so
 * on. Engine ids count everything ever left behind, so gaps between them would reveal
 * how much happened out of his sight. null if he has not found it.
 */
export function publicEvidenceId(env: EnvironmentState, id: number): number | null {
  const index = env.discovered.indexOf(id);
  return index < 0 ? null : index + 1;
}

/** An environment event as MacReady reads it. */
function viewEvent(env: EnvironmentState, e: EnvironmentEvent): EnvironmentEvent {
  const { evidenceId, ...rest } = e;
  const known = evidenceId === undefined ? null : publicEvidenceId(env, evidenceId);
  return { ...rest, ...(known === null ? {} : { evidenceId: known }), ...(e.pos ? { pos: { ...e.pos } } : {}) };
}

/**
 * Everything the graphical renderer needs about the environment this turn,
 * from MacReady's point of view. Never contains who made a footprint, who
 * caused a piece of evidence, or anything about infection.
 */
export function getEnvironmentView(state: SimState): EnvironmentView {
  const env = state.environment;
  const seen = playerVisibleTiles(state);
  const known = new Set(env.discovered);
  return {
    turn: state.turn,
    powerOn: state.powerOn,
    sightRadius: sightRadius(state.powerOn),
    doors: DOORS.map((d) => ({
      id: d.id,
      name: d.name,
      a: { ...d.a },
      b: { ...d.b },
      orientation: d.orientation,
      state: env.doors[d.id]!,
    })),
    visibleTiles: [...seen].sort((a, b) => a - b).map(tileAt),
    footprints: env.footprints
      .filter((f) => seen.has(tileIndex(f)))
      .map((f) => {
        const age = state.turn - f.turn;
        return { x: f.x, y: f.y, dir: f.dir, tread: f.tread, age, freshness: (FOOTPRINT_TTL - age) / FOOTPRINT_TTL };
      }),
    evidence: env.evidence
      .filter((e) => known.has(e.id))
      .map((e) => ({
        id: publicEvidenceId(env, e.id)!,
        kind: e.kind,
        x: e.x,
        y: e.y,
        turn: e.turn,
        detail: e.detail,
        visibleNow: seen.has(tileIndex(e)),
      })),
    events: env.events.map((e) => viewEvent(env, e)),
  };
}

/** A door MacReady can work from where he stands. */
export interface DoorActionOption {
  action: DoorAction;
  label: string;
}

/** Door actions MacReady can take right now (built from public door states only). */
export function getDoorActions(view: { player: { pos: Coord }; doors: DoorStates; ended: boolean }): DoorActionOption[] {
  if (view.ended) return [];
  const out: DoorActionOption[] = [];
  for (const door of DOORS) {
    if (!isBesideDoor(view.player.pos, door)) continue;
    const current = view.doors[door.id];
    if (!current) continue;
    for (const op of ['OPEN', 'CLOSE', 'LOCK', 'UNLOCK'] as const) {
      if (doorOpResult(current, op)) {
        const verb = op[0] + op.slice(1).toLowerCase();
        out.push({ action: { type: 'DOOR', doorId: door.id, op }, label: `${verb} ${door.name}` });
      }
    }
  }
  return out;
}
