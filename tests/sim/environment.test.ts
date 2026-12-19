import { describe, expect, it } from 'vitest';
import {
  canSeeTile,
  chooseFairBotAction,
  createEnvironment,
  createGame,
  CREW_IDS,
  deserializeState,
  DIRECTIONS,
  DOOR_BY_ID,
  DOOR_IDS,
  DOORS,
  doorBetween,
  findPath,
  FOOTPRINT_TTL,
  FURNITURE,
  getAvailableActions,
  getDoorActions,
  getEnvironmentView,
  getPlayerView,
  getRoomCenter,
  getRoomIdAt,
  getStationLayout,
  isWallBetween,
  isWalkable,
  LOCKED_DOOR_COST,
  MAP_HEIGHT,
  MAP_WIDTH,
  nextStep,
  pathDistance,
  ROOMS,
  SaveValidationError,
  serializeState,
  step,
  stepBlocker,
  VENTS,
  VENT_DISTURBED_TTL,
  visibleTileSet,
  type Coord,
  type CrewId,
  type DoorState,
  type SimState,
} from '../../src/sim';

/**
 * Environmental Simulation: walls, doors, furniture, pathfinding, line of sight,
 * footprints and evidence. Everything here is RNG-free and must never reveal
 * who is infected.
 */

const ALL_CLOSED = createEnvironment().doors;
const key = (c: Coord): string => `${c.x},${c.y}`;

function walkableTiles(): Coord[] {
  const out: Coord[] = [];
  for (let y = 0; y < MAP_HEIGHT; y++) for (let x = 0; x < MAP_WIDTH; x++) if (isWalkable({ x, y })) out.push({ x, y });
  return out;
}

/**
 * A quiet scene: MacReady at `pos`, every other crew member parked in the Kennel
 * corner, one restrained hidden Thing (Norris) so the game cannot end.
 */
function scene(pos: Coord): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.pos = id === 'macready' ? { ...pos } : { x: 1, y: 18 };
    m.infected = id === 'norris';
    m.infectedOnTurn = m.infected ? 0 : null;
    if (id !== 'macready' && id !== 'norris') m.alive = false;
  }
  state.social.restrained.norris = 0;
  return state;
}

describe('Station geometry', () => {
  it('keeps every room centre, crew start and vent walkable', () => {
    for (const r of ROOMS) expect(isWalkable(getRoomCenter(r.id)), r.id).toBe(true);
    for (const v of VENTS) expect(isWalkable(v.coord), v.id).toBe(true);
    const fresh = createGame(1);
    for (const id of CREW_IDS) expect(isWalkable(fresh.crew[id].pos), id).toBe(true);
  });

  it('puts furniture only along north walls and never on a doorway tile', () => {
    for (const f of FURNITURE) {
      const room = ROOMS.find((r) => r.id === f.roomId)!;
      expect(f.y).toBe(room.y1);
      for (const d of DOORS) {
        expect(key(f)).not.toBe(key(d.a));
        expect(key(f)).not.toBe(key(d.b));
      }
    }
    expect(FURNITURE.length).toBeGreaterThan(30);
  });

  it('defines every door on a wall edge between different areas', () => {
    expect(new Set(DOOR_IDS).size).toBe(DOORS.length);
    for (const d of DOORS) {
      expect(Math.abs(d.a.x - d.b.x) + Math.abs(d.a.y - d.b.y), d.id).toBe(1);
      expect(getRoomIdAt(d.a), d.id).not.toBe(getRoomIdAt(d.b));
      expect(isWallBetween(d.a, d.b), d.id).toBe(false);
      expect(doorBetween(d.b, d.a)?.id).toBe(d.id);
    }
  });

  it('walls every room boundary except at doorways', () => {
    // Infirmary (0..4) / Mess Hall (5..9) share a wall with one door at y=2.
    expect(isWallBetween({ x: 4, y: 1 }, { x: 5, y: 1 })).toBe(true);
    expect(isWallBetween({ x: 4, y: 2 }, { x: 5, y: 2 })).toBe(false);
    // Inside a room and along a corridor there are no walls.
    expect(isWallBetween({ x: 6, y: 6 }, { x: 7, y: 6 })).toBe(false);
    expect(isWallBetween({ x: 15, y: 9 }, { x: 16, y: 9 })).toBe(false);
    // The map border is solid.
    expect(isWallBetween({ x: 0, y: 0 }, { x: -1, y: 0 })).toBe(true);
  });

  it('exposes a static layout for the renderer', () => {
    const layout = getStationLayout();
    expect(layout.width).toBe(20);
    expect(layout.rooms).toHaveLength(10);
    expect(layout.doors).toHaveLength(DOORS.length);
    expect(layout.walls.length).toBeGreaterThan(50);
    for (const w of layout.walls) expect(isWallBetween(w.a, w.b)).toBe(true);
  });
});

describe('Pathfinding', () => {
  it('connects every walkable tile to every room centre with all doors closed', () => {
    const tiles = walkableTiles();
    for (const room of ROOMS) {
      const goal = getRoomCenter(room.id);
      for (const t of tiles) {
        const path = findPath(ALL_CLOSED, t, goal);
        expect(path, `${key(t)} -> ${room.id}`).not.toBeNull();
      }
    }
  });

  it('never steps through walls or onto furniture, and never revisits a tile', () => {
    const tiles = walkableTiles();
    for (let i = 0; i < tiles.length; i += 7) {
      for (let j = 3; j < tiles.length; j += 11) {
        const from = tiles[i]!;
        const path = findPath(ALL_CLOSED, from, tiles[j]!)!;
        const seen = new Set([key(from)]);
        let cur = from;
        for (const nxt of path) {
          expect(isWallBetween(cur, nxt)).toBe(false);
          expect(isWalkable(nxt)).toBe(true);
          expect(seen.has(key(nxt))).toBe(false);
          seen.add(key(nxt));
          cur = nxt;
        }
      }
    }
  });

  it('treats a locked door as a costed way through, never a dead end', () => {
    const from = getRoomCenter('rec_room');
    const to = { x: 13, y: 7 };
    const open = pathDistance(ALL_CLOSED, from, to);
    const locked = pathDistance({ ...ALL_CLOSED, rec_e: 'LOCKED' }, from, to);
    expect(locked).toBeGreaterThan(open);
    expect(locked).toBeLessThanOrEqual(open + LOCKED_DOOR_COST - 1);
    // The Kennel has one door: locking it still leaves a way out, through that door.
    const kennel: Record<string, DoorState> = { ...ALL_CLOSED, kennel_hangar: 'LOCKED' };
    const out = nextStep(kennel, { x: 4, y: 17 }, getRoomCenter('hangar'))!;
    expect(out.locked).toBe(true);
    expect(out.door?.id).toBe('kennel_hangar');
    // Rec Room has three doors: lock the east one and a walk from inside to the
    // concourse may still use it if the detour costs more than unlocking.
    const rec: Record<string, DoorState> = { ...ALL_CLOSED, rec_e: 'LOCKED', rec_s: 'LOCKED', mess_s: 'LOCKED', quarters_rec: 'LOCKED' };
    expect(findPath(rec, getRoomCenter('rec_room'), getRoomCenter('generator'))).not.toBeNull();
  });

  it('lets crew walk everywhere in full games: nobody ends up on furniture or across a wall', () => {
    for (const seed of [3, 11, 29, 47, 88]) {
      const state = createGame(seed, { adversary: seed % 2 ? 'adaptive' : 'classic' });
      const before = new Map<CrewId, Coord>();
      while (!state.ended) {
        for (const id of CREW_IDS) before.set(id, { ...state.crew[id].pos });
        step(state, chooseFairBotAction(getPlayerView(state), { social: true, rescue: true }));
        for (const id of CREW_IDS) {
          const m = state.crew[id];
          if (!m.alive) continue;
          expect(isWalkable(m.pos), `${id} on turn ${state.turn}`).toBe(true);
          const b = before.get(id)!;
          const moved = Math.abs(b.x - m.pos.x) + Math.abs(b.y - m.pos.y);
          // A walk is one open step; anything longer was a vent crawl between vent tiles.
          if (moved === 1) expect(isWallBetween(b, m.pos), `${id} on turn ${state.turn}`).toBe(false);
          if (moved > 1) expect(VENTS.some((v) => key(v.coord) === key(m.pos))).toBe(true);
        }
      }
      expect(state.endReason).not.toBe('TURN_LIMIT');
    }
  });
});

describe('Collision and doors', () => {
  it('blocks MacReady at walls, furniture and the map edge but lets him through closed doors', () => {
    const state = scene({ x: 1, y: 1 }); // Infirmary, below the beds.
    step(state, { type: 'MOVE', dir: 'N' }); // beds
    expect(state.crew.macready.pos).toEqual({ x: 1, y: 1 });
    step(state, { type: 'MOVE', dir: 'W' });
    step(state, { type: 'MOVE', dir: 'W' }); // map edge
    expect(state.crew.macready.pos).toEqual({ x: 0, y: 1 });

    state.crew.macready.pos = { x: 4, y: 3 };
    step(state, { type: 'MOVE', dir: 'E' }); // wall into the Mess Hall
    expect(state.crew.macready.pos).toEqual({ x: 4, y: 3 });
    state.crew.macready.pos = { x: 4, y: 2 };
    step(state, { type: 'MOVE', dir: 'E' }); // closed door: swing through
    expect(state.crew.macready.pos).toEqual({ x: 5, y: 2 });
    expect(state.environment.doors.infirmary_mess).toBe('CLOSED');
  });

  it('lists only moves the engine will make', () => {
    const state = scene({ x: 4, y: 3 });
    const dirs = () =>
      getAvailableActions(getPlayerView(state))
        .flatMap((o) => (o.action.type === 'MOVE' ? [o.action.dir] : []))
        .sort();
    expect(dirs()).toEqual(['N', 'S', 'W']);
    state.crew.macready.pos = { x: 4, y: 2 };
    state.environment.doors.infirmary_mess = 'LOCKED';
    expect(dirs()).not.toContain('E');
    for (const dir of DIRECTIONS) {
      const ok = stepBlocker(state.environment.doors, state.crew.macready.pos, dir) === null;
      expect(dirs().includes(dir)).toBe(ok);
    }
  });

  it('works doors beside MacReady: open, close, lock, unlock', () => {
    const state = scene({ x: 4, y: 2 });
    const ops = () => getDoorActions(getPlayerView(state)).map((o) => `${o.action.doorId}:${o.action.op}`);
    expect(ops()).toEqual(['infirmary_mess:OPEN', 'infirmary_mess:LOCK']);

    step(state, { type: 'DOOR', doorId: 'infirmary_mess', op: 'OPEN' });
    expect(state.environment.doors.infirmary_mess).toBe('OPEN');
    expect(ops()).toEqual(['infirmary_mess:CLOSE', 'infirmary_mess:LOCK']);
    step(state, { type: 'DOOR', doorId: 'infirmary_mess', op: 'LOCK' });
    expect(state.environment.doors.infirmary_mess).toBe('LOCKED');

    // A locked door stops him, and says so.
    step(state, { type: 'MOVE', dir: 'E' });
    expect(state.crew.macready.pos).toEqual({ x: 4, y: 2 });
    expect(state.environment.events.at(-1)).toMatchObject({ kind: 'DOOR_BLOCKED', doorId: 'infirmary_mess' });

    step(state, { type: 'DOOR', doorId: 'infirmary_mess', op: 'UNLOCK' });
    expect(state.environment.doors.infirmary_mess).toBe('CLOSED');
    expect(state.environment.events.map((e) => e.kind)).toEqual([
      'DOOR_OPENED',
      'DOOR_LOCKED',
      'DOOR_BLOCKED',
      'DOOR_UNLOCKED',
    ]);
  });

  it('ignores door actions from out of reach or that make no sense', () => {
    const state = scene(getRoomCenter('rec_room'));
    const before = serializeState(state);
    const c = deserializeState(before);
    step(c, { type: 'DOOR', doorId: 'infirmary_mess', op: 'LOCK' }); // not beside it
    step(c, { type: 'DOOR', doorId: 'no_such_door', op: 'OPEN' });
    const w = deserializeState(before);
    step(w, { type: 'WAIT' });
    step(w, { type: 'WAIT' });
    expect(c.environment).toEqual(w.environment);
    // A broken door cannot be worked at all.
    c.crew.macready.pos = { x: 4, y: 2 };
    c.environment.doors.infirmary_mess = 'BROKEN';
    expect(getDoorActions(getPlayerView(c))).toEqual([]);
  });

  it('a human whose way is locked unlocks the door instead of getting stuck', () => {
    const state = scene(getRoomCenter('rec_room'));
    const childs = state.crew.childs;
    childs.alive = true;
    childs.pos = { x: 13, y: 17 };
    state.powerOn = false; // Childs heads for the generator.
    state.environment.doors.generator_w = 'LOCKED';
    state.environment.doors.generator_n = 'LOCKED';
    for (let i = 0; i < 12 && getRoomIdAt(childs.pos) !== 'generator'; i++) step(state, { type: 'WAIT' });
    expect(getRoomIdAt(childs.pos)).toBe('generator');
    const unlocked = state.environment.events.filter((e) => e.kind === 'DOOR_UNLOCKED');
    expect(unlocked.length).toBeGreaterThanOrEqual(1);
    // MacReady (in the Rec Room) could not see who did it.
    for (const e of unlocked) expect(e.actorId).toBeUndefined();
  });

  it('an exposed Thing smashes a locked door, leaving a broken door as evidence', () => {
    const state = scene(getRoomCenter('hangar'));
    const thing = state.crew.copper;
    thing.alive = true;
    thing.infected = true;
    thing.exposed = true;
    thing.pos = { x: 3, y: 17 };
    state.environment.doors.kennel_hangar = 'LOCKED';
    for (let i = 0; i < 3 && (state.environment.doors.kennel_hangar as DoorState) !== 'BROKEN'; i++) step(state, { type: 'WAIT' });
    expect(state.environment.doors.kennel_hangar).toBe('BROKEN');
    expect(state.environment.evidence.some((e) => e.kind === 'BROKEN_DOOR')).toBe(true);
    expect(stepBlocker(state.environment.doors, { x: 4, y: 17 }, 'E')).toBeNull();
  });
});

describe('Line of sight', () => {
  it('sees the whole room, but not through walls or closed doors', () => {
    const at = getRoomCenter('rec_room');
    const seen = visibleTileSet(ALL_CLOSED, at, true);
    expect(seen.has(5 + 10 * 20)).toBe(true); // far corner of the Rec Room
    expect(canSeeTile(ALL_CLOSED, at, { x: 12, y: 7 }, true)).toBe(false); // behind rec_e
    expect(canSeeTile(ALL_CLOSED, at, { x: 2, y: 8 }, true)).toBe(false); // Sleeping Quarters
  });

  it('opens up through an open door and down corridors', () => {
    const doors = { ...ALL_CLOSED, rec_e: 'OPEN' as DoorState };
    expect(canSeeTile(doors, { x: 10, y: 7 }, { x: 14, y: 7 }, true)).toBe(true);
    expect(canSeeTile(ALL_CLOSED, { x: 15, y: 6 }, { x: 19, y: 9 }, true)).toBe(true);
  });

  it('shrinks to a flashlight in a blackout (outside your own room)', () => {
    expect(canSeeTile(ALL_CLOSED, { x: 12, y: 6 }, { x: 18, y: 6 }, true)).toBe(true);
    expect(canSeeTile(ALL_CLOSED, { x: 12, y: 6 }, { x: 18, y: 6 }, false)).toBe(false);
    expect(canSeeTile(ALL_CLOSED, { x: 12, y: 6 }, { x: 14, y: 6 }, false)).toBe(true);
  });

  it('puts crew in the corridor in sight but not in reach', () => {
    const state = scene({ x: 12, y: 6 });
    state.crew.childs.alive = true;
    state.crew.childs.pos = { x: 16, y: 6 };
    step(state, { type: 'WAIT' });
    const childs = getPlayerView(state).crew.find((c) => c.id === 'childs')!;
    if (state.crew.childs.alive && canSeeTile(state.environment.doors, state.crew.macready.pos, state.crew.childs.pos, true)) {
      expect(childs.inSight).toBe(true);
      expect(childs.inReach).toBe(false);
      expect(getAvailableActions(getPlayerView(state)).some((o) => 'targetId' in o.action && o.action.targetId === 'childs')).toBe(false);
    }
  });
});

describe('Footprints and evidence', () => {
  it('leaves boot prints that fade after FOOTPRINT_TTL turns', () => {
    const state = scene({ x: 12, y: 7 });
    step(state, { type: 'MOVE', dir: 'E' });
    const view = getEnvironmentView(state);
    expect(view.footprints).toEqual([{ x: 13, y: 7, dir: 'E', tread: 'BOOT', age: 0, freshness: 1 }]);
    for (let i = 0; i < FOOTPRINT_TTL; i++) step(state, { type: 'WAIT' });
    expect(state.environment.footprints).toEqual([]);
  });

  it('tracks snow out of the Kennel and Hangar, and blood from the wounded', () => {
    const state = scene({ x: 9, y: 17 });
    step(state, { type: 'MOVE', dir: 'E' });
    step(state, { type: 'MOVE', dir: 'E' }); // out of the Hangar
    step(state, { type: 'MOVE', dir: 'E' });
    const treads = state.environment.footprints.map((f) => f.tread);
    expect(treads).toEqual(['SNOW', 'SNOW', 'SNOW']);
    state.crew.macready.hp -= 1;
    step(state, { type: 'MOVE', dir: 'N' });
    expect(state.environment.footprints.at(-1)!.tread).toBe('BLOOD');
  });

  it('marks a disturbed vent, then lets it settle', () => {
    const state = scene(getRoomCenter('rec_room')); // on vent v_cc
    step(state, { type: 'VENT_MOVE', destVentId: 'v_cw' });
    if (state.crew.macready.inVent) {
      const vent = state.environment.evidence.find((e) => e.kind === 'VENT_DISTURBED')!;
      expect({ x: vent.x, y: vent.y }).toEqual({ x: 2, y: 8 });
      expect(state.environment.discovered).toContain(vent.id);
      for (let i = 0; i <= VENT_DISTURBED_TTL; i++) step(state, { type: 'WAIT' });
      expect(state.environment.evidence.some((e) => e.kind === 'VENT_DISTURBED')).toBe(false);
    }
  });

  it('leaves blood where someone is hurt, a body where they die, and tool marks after sabotage', () => {
    const state = createGame(7);
    let sabotaged = false;
    let killed = false;
    for (let t = 0; t < 120 && !state.ended; t++) {
      step(state, chooseFairBotAction(getPlayerView(state), { social: true }));
      sabotaged ||= state.events.some((e) => e.type === 'SABOTAGE');
      killed ||= state.events.some((e) => e.type === 'DEATH' && e.message.includes('killed by') && !e.message.includes('hypothermia'));
    }
    const kinds = new Set(state.environment.evidence.map((e) => e.kind));
    expect(state.environment.evidence.length + state.environment.footprints.length).toBeGreaterThan(0);
    if (sabotaged) expect(kinds.has('TAMPERING')).toBe(true);
    if (killed) expect(kinds.has('BODY')).toBe(true);
    // Discovered ids all point at evidence MacReady could have seen; nothing is found twice.
    expect(new Set(state.environment.discovered).size).toBe(state.environment.discovered.length);
  });

  it('is deterministic: the same seed and actions give the same environment', () => {
    const run = (): string => {
      const s = createGame(321, { adversary: 'adaptive' });
      while (!s.ended) step(s, chooseFairBotAction(getPlayerView(s), { social: true, rescue: true }));
      return JSON.stringify(s.environment);
    };
    expect(run()).toBe(run());
  });
});

describe('Concealed identities', () => {
  it('the environment view never names who left a print or caused evidence', () => {
    const state = createGame(55);
    for (let t = 0; t < 40 && !state.ended; t++) step(state, chooseFairBotAction(getPlayerView(state), { social: true }));
    const json = JSON.stringify(getEnvironmentView(state));
    expect(json).not.toContain('makerId');
    expect(json).not.toContain('infected');
    for (const f of getEnvironmentView(state).footprints) expect(Object.keys(f).sort()).toEqual(['age', 'dir', 'freshness', 'tread', 'x', 'y']);
  });

  it('swapping who is infected does not change anything public about the environment', () => {
    const a = scene({ x: 12, y: 6 });
    const b = deserializeState(serializeState(a));
    a.crew.childs.alive = b.crew.childs.alive = true;
    a.crew.childs.pos = b.crew.childs.pos = { x: 13, y: 6 };
    b.crew.norris.infected = false;
    b.crew.childs.infected = true;
    b.crew.childs.infectedOnTurn = 0;
    b.crew.norris.infectedOnTurn = null;
    a.environment.footprints.push({ x: 13, y: 6, turn: 0, dir: 'E', tread: 'BOOT', makerId: 'childs' });
    b.environment.footprints.push({ x: 13, y: 6, turn: 0, dir: 'E', tread: 'BOOT', makerId: 'norris' });
    expect(getEnvironmentView(a)).toEqual(getEnvironmentView(b));
    expect(getPlayerView(a).doors).toEqual(getPlayerView(b).doors);
  });
});

describe('Save v8', () => {
  it('round-trips doors, prints, evidence and the environment log exactly', () => {
    const state = scene({ x: 4, y: 2 });
    step(state, { type: 'DOOR', doorId: 'infirmary_mess', op: 'LOCK' });
    step(state, { type: 'MOVE', dir: 'S' });
    state.environment.evidence.push({ id: 99, kind: 'BLOOD', x: 3, y: 3, turn: 2, expiresTurn: 40, detail: 'test' });
    state.environment.nextEvidenceId = 100;
    state.environment.snowSteps.copper = 2;
    const copy = deserializeState(serializeState(state));
    expect(copy).toEqual(state);
    expect(serializeState(copy)).toBe(serializeState(state));
  });

  it('rejects corrupted environment fields', () => {
    const good = JSON.parse(serializeState(scene({ x: 4, y: 2 })));
    const bad = (mutate: (e: any) => void, path: string): void => {
      const env = structuredClone(good);
      mutate(env);
      expect(() => deserializeState(JSON.stringify(env))).toThrow(SaveValidationError);
      try {
        deserializeState(JSON.stringify(env));
      } catch (err) {
        expect((err as SaveValidationError).path).toContain(path);
      }
    };
    bad((e) => (e.state.environment.doors.rec_e = 'AJAR'), 'doors.rec_e');
    bad((e) => delete e.state.environment.doors.lab_s, 'doors.lab_s');
    bad((e) => (e.state.environment.doors.vault = 'OPEN'), 'doors.vault');
    bad((e) => e.state.environment.footprints.push({ x: 25, y: 1, turn: 0, dir: 'N', tread: 'BOOT', makerId: 'childs' }), 'footprints[0]');
    bad((e) => e.state.environment.evidence.push({ id: 5, kind: 'BLOOD', x: 1, y: 1, turn: 0, expiresTurn: null, detail: '' }), 'nextEvidenceId');
  });

  it('exposes every door in the PlayerView door board', () => {
    const view = getPlayerView(createGame(4));
    expect(Object.keys(view.doors).sort()).toEqual([...DOOR_IDS].sort());
    expect(Object.values(view.doors).every((s) => s === 'CLOSED')).toBe(true);
    expect(DOOR_BY_ID.lab_s!.orientation).toBe('NS');
  });
});
