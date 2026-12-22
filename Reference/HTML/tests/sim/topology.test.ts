import { describe, expect, it } from 'vitest';
import {
  CONNECTOR_BY_ID,
  createGame,
  DOORS,
  getConnectorCondition,
  getRoomIdAt,
  getSoundReach,
  getSpaceAt,
  isWallBetween,
  LOCKED_DOOR_COST,
  MAP_HEIGHT,
  MAP_WIDTH,
  ROOMS,
  STATION_TOPOLOGY,
  stepCoord,
  tileAt,
  tileIndex,
  VENTS,
  type DoorState,
} from '../../src/sim';

const { spaces, connectors } = STATION_TOPOLOGY;
const TILES = MAP_WIDTH * MAP_HEIGHT;
const closed = createGame(1).environment.doors;
const withDoor = (id: string, state: DoorState) => ({ ...closed, [id]: state });

describe('Station topology is the 20×20 map', () => {
  it('assigns every tile to exactly one space, matching its room', () => {
    const all = spaces.flatMap((s) => s.tiles);
    expect(all.length).toBe(TILES);
    expect(new Set(all).size).toBe(TILES);
    for (let i = 0; i < TILES; i++) expect(getSpaceAt(tileAt(i))!.roomId).toBe(getRoomIdAt(tileAt(i)));
    expect(getSpaceAt({ x: -1, y: 0 })).toBeNull();
  });

  it('has a space per room plus the five passages, with stable ids', () => {
    const ids = (kind: string) => spaces.filter((s) => s.kind === kind).map((s) => s.id);
    expect(ids('ROOM').sort()).toEqual(ROOMS.map((r) => r.id).sort());
    expect(ids('ALCOVE')).toEqual(['passage_10_0', 'passage_0_5']);
    expect(ids('CORRIDOR')).toEqual(['passage_11_5', 'passage_0_11', 'passage_11_15']);
  });

  it('splits neighbouring tiles into two spaces exactly where a wall or door stands', () => {
    const doorEdges = new Set(DOORS.map((d) => `${tileIndex(d.a)}|${tileIndex(d.b)}`));
    for (let i = 0; i < TILES; i++) {
      const a = tileAt(i);
      for (const dir of ['E', 'S'] as const) {
        const b = stepCoord(a, dir);
        const other = getSpaceAt(b);
        if (!other) continue;
        const divided = isWallBetween(a, b) || doorEdges.has(`${tileIndex(a)}|${tileIndex(b)}`);
        expect(getSpaceAt(a)!.id !== other.id, `${i} ${dir}`).toBe(divided);
      }
    }
  });

  it('has one connector per door and one per duct, each listed by both its spaces', () => {
    const doors = connectors.filter((c) => c.kind === 'DOOR');
    const ducts = connectors.filter((c) => c.kind === 'DUCT');
    expect(doors.map((c) => c.id)).toEqual(DOORS.map((d) => d.id));

    const links = new Set(VENTS.flatMap((v) => v.neighbors.map((n) => [v.id, n].sort().join('~'))));
    expect(ducts.map((c) => c.id).sort()).toEqual([...links].map((l) => `duct:${l}`).sort());
    // A duct is stored once, so every link must run both ways.
    for (const v of VENTS) {
      for (const n of v.neighbors) expect(VENTS.find((o) => o.id === n)!.neighbors).toContain(v.id);
    }
    expect(new Set(connectors.map((c) => c.id)).size).toBe(connectors.length);
    for (const c of connectors) {
      c.ends.forEach((end, i) => expect(getSpaceAt(end)!.id).toBe(c.spaces[i]));
      for (const s of spaces) expect(s.connectorIds.includes(c.id)).toBe(c.spaces.includes(s.id));
    }
    expect(spaces.flatMap((s) => s.ventIds).sort()).toEqual(VENTS.map((v) => v.id).sort());
  });

  it('connects the whole station on foot and survives JSON', () => {
    const reached = new Set(['rec_room']);
    for (const id of reached) {
      for (const c of connectors) if (c.kind === 'DOOR' && c.spaces.includes(id)) c.spaces.forEach((s) => reached.add(s));
    }
    expect(reached.size).toBe(spaces.length);
    expect(JSON.parse(JSON.stringify(STATION_TOPOLOGY))).toEqual(STATION_TOPOLOGY);
  });
});

describe('Connector conditions', () => {
  it('follow the door state', () => {
    const at = (s: DoorState) => getConnectorCondition(CONNECTOR_BY_ID['rec_e']!, withDoor('rec_e', s));
    expect(at('OPEN')).toEqual({ passable: true, cost: 1, seeThrough: true, soundLoss: 1 });
    expect(at('BROKEN')).toEqual(at('OPEN'));
    expect(at('CLOSED')).toEqual({ passable: true, cost: 1, seeThrough: false, soundLoss: 3 });
    expect(at('LOCKED')).toEqual({ passable: false, cost: LOCKED_DOOR_COST, seeThrough: false, soundLoss: 3 });
  });

  it('carry sound further through an open door than a shut one', () => {
    const shut = getSoundReach('rec_room', 6, closed);
    const open = getSoundReach('rec_room', 6, withDoor('quarters_rec', 'OPEN'));
    expect(shut['rec_room']).toBe(6);
    // Behind the shut door, the duct from v_cc to v_cw is the louder way in.
    expect(shut['sleeping_quarters']).toBe(4);
    expect(open['sleeping_quarters']).toBe(5);
    expect(Object.values(shut).every((left) => left > 0)).toBe(true);
    expect(getSoundReach('rec_room', 0, closed)).toEqual({});
    expect(() => getSoundReach('attic', 3, closed)).toThrow(RangeError);
  });
});
