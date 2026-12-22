import { describe, expect, it } from 'vitest';
import {
  CHECKIN_RAPPORT,
  CHECKIN_RAPPORT_CAP,
  CHECKIN_WINDOW,
  checkInKey,
  createGame,
  CREW_IDS,
  deserializeState,
  getPlayerView,
  getRoomCenter,
  getRoomIdAt,
  getTrust,
  isWalkable,
  perceiveTurn,
  RESTRAIN_TRUST,
  serializeState,
  TRUST_ACCUSE_SUCCESS,
  updateCheckIns,
  updateSocial,
  type Coord,
  type CrewId,
  type RoomId,
  type SimState,
} from '../../src/sim';

const SOLO_ROOMS: Record<CrewId, RoomId> = {
  macready: 'generator',
  childs: 'hangar',
  blair: 'lab',
  garry: 'radio_room',
  copper: 'infirmary',
  palmer: 'storage',
  norris: 'kennel',
  fuchs: 'sleeping_quarters',
};

/** Everyone alone in their own room, nobody infected, no check-ins yet. */
function apart(): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  state.turn = 20;
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = false;
    m.infectedOnTurn = null;
    m.pos = getRoomCenter(SOLO_ROOMS[id]);
  }
  return state;
}

/** Moves `ids` into `room`, side by side. */
function gather(state: SimState, room: RoomId, ids: CrewId[]): void {
  const c = getRoomCenter(room);
  ids.forEach((id, i) => (state.crew[id].pos = { x: c.x + i, y: c.y }));
}

const talks = (state: SimState) => state.events.filter((e) => e.type === 'OBSERVE' && e.actorId !== 'macready');

describe('M12 check-ins: who talks', () => {
  it('crew alone in separate rooms never check in', () => {
    const state = apart();
    updateSocial(state, state.events.length);
    expect(state.social.checkIns).toEqual({});
    expect(talks(state)).toEqual([]);
  });

  it('two crew sharing a room check in once, keyed in crew order', () => {
    const state = apart();
    gather(state, 'rec_room', ['fuchs', 'blair']);
    updateCheckIns(state);
    expect(state.social.checkIns).toEqual({ 'blair|fuchs': 20 });
    expect(checkInKey('fuchs', 'blair')).toBe('blair|fuchs');
    expect(talks(state)).toHaveLength(1);
    expect(talks(state)[0]!.message).toBe('Blair and Fuchs trade a few quiet words (Rec Room).');
  });

  it('a pair checks in at most once per window', () => {
    const state = apart();
    gather(state, 'rec_room', ['blair', 'fuchs']);
    updateCheckIns(state);
    for (let t = 21; t < 20 + CHECKIN_WINDOW; t++) {
      state.turn = t;
      updateCheckIns(state);
    }
    expect(talks(state)).toHaveLength(1);
    state.turn = 20 + CHECKIN_WINDOW;
    updateCheckIns(state);
    expect(talks(state)).toHaveLength(2);
    expect(state.social.checkIns['blair|fuchs']).toBe(20 + CHECKIN_WINDOW);
  });

  it('three in a room make three pairs', () => {
    const state = apart();
    gather(state, 'mess_hall', ['childs', 'garry', 'norris']);
    updateCheckIns(state);
    expect(Object.keys(state.social.checkIns).sort()).toEqual(['childs|garry', 'childs|norris', 'garry|norris']);
  });

  it('nobody talks from a corridor, a vent, ropes, or after being exposed', () => {
    for (const block of ['vent', 'restrained', 'exposed', 'dead'] as const) {
      const state = apart();
      gather(state, 'rec_room', ['blair', 'fuchs']);
      const f = state.crew.fuchs;
      if (block === 'vent') f.inVent = true;
      if (block === 'restrained') state.social.restrained.fuchs = 1;
      if (block === 'exposed') f.exposed = true;
      if (block === 'dead') f.alive = false;
      updateCheckIns(state);
      expect(state.social.checkIns, block).toEqual({});
    }
    // Corridor tiles have no room: two crew standing in one do not check in.
    const state = apart();
    const corridor = findCorridorPair();
    state.crew.blair.pos = corridor[0];
    state.crew.fuchs.pos = corridor[1];
    updateCheckIns(state);
    expect(state.social.checkIns).toEqual({});
  });
});

describe('M12 check-ins: what they share', () => {
  it('each side gives up a quarter of their disagreement about third parties; the total never moves', () => {
    const state = apart();
    state.social.trust.blair.macready = 20;
    state.social.trust.fuchs.macready = 60;
    state.social.trust.blair.garry = 50;
    state.social.trust.fuchs.garry = 51; // a 1-point gap rounds to no change
    gather(state, 'rec_room', ['blair', 'fuchs']);
    updateCheckIns(state);
    expect(getTrust(state, 'blair', 'macready')).toBe(30);
    expect(getTrust(state, 'fuchs', 'macready')).toBe(50);
    expect(getTrust(state, 'blair', 'garry')).toBe(50);
    expect(getTrust(state, 'fuchs', 'garry')).toBe(51);
  });

  it('they warm to each other, up to a cap, unless one already distrusts the other', () => {
    const state = apart();
    state.social.trust.blair.fuchs = 69;
    state.social.trust.fuchs.blair = RESTRAIN_TRUST - 1;
    gather(state, 'rec_room', ['blair', 'fuchs']);
    updateCheckIns(state);
    expect(getTrust(state, 'blair', 'fuchs')).toBe(CHECKIN_RAPPORT_CAP);
    expect(getTrust(state, 'fuchs', 'blair')).toBe(RESTRAIN_TRUST - 1);

    const fresh = apart();
    gather(fresh, 'rec_room', ['garry', 'norris']);
    updateCheckIns(fresh);
    expect(getTrust(fresh, 'garry', 'norris')).toBe(50 + CHECKIN_RAPPORT);
    expect(getTrust(fresh, 'norris', 'garry')).toBe(50 + CHECKIN_RAPPORT);
  });

  it('suspicion Copper picked up reaches Palmer at their next check-in', () => {
    const state = apart();
    // Copper watched a convincing accusation against Garry; Palmer was elsewhere.
    state.social.trust.copper.garry = 50 - TRUST_ACCUSE_SUCCESS;
    gather(state, 'storage', ['copper', 'palmer']);
    updateCheckIns(state);
    expect(getTrust(state, 'palmer', 'garry')).toBe(44);
    expect(getTrust(state, 'copper', 'garry')).toBe(31);
    // Palmer carries it on to Norris a window later; Copper is gone by then.
    state.turn += CHECKIN_WINDOW;
    state.crew.copper.pos = getRoomCenter('infirmary');
    gather(state, 'kennel', ['palmer', 'norris']);
    updateCheckIns(state);
    expect(getTrust(state, 'norris', 'garry')).toBe(49);
    expect(getTrust(state, 'palmer', 'garry')).toBe(45);
  });
});

describe('M12 check-ins: fair play', () => {
  it('a hidden Thing checks in exactly like a human (nothing reads infected)', () => {
    const human = apart();
    const thing = apart();
    thing.crew.fuchs.infected = true;
    thing.crew.fuchs.infectedOnTurn = 5;
    for (const s of [human, thing]) {
      s.social.trust.blair.macready = 25;
      gather(s, 'rec_room', ['blair', 'fuchs']);
      updateCheckIns(s);
    }
    expect(thing.social).toEqual(human.social);
    expect(thing.events).toEqual(human.events);
  });

  it('MacReady only hears about a check-in he can see', () => {
    const watched = apart();
    gather(watched, 'rec_room', ['macready', 'blair', 'fuchs']);
    const from = watched.events.length;
    updateCheckIns(watched);
    perceiveTurn(watched, from);
    expect(getPlayerView(watched).log.some((l) => l.message.includes('quiet words'))).toBe(true);

    const unseen = apart();
    gather(unseen, 'rec_room', ['blair', 'fuchs']);
    const fromUnseen = unseen.events.length;
    updateCheckIns(unseen);
    perceiveTurn(unseen, fromUnseen);
    expect(talks(unseen)).toHaveLength(1);
    expect(getPlayerView(unseen).log.some((l) => l.message.includes('quiet words'))).toBe(false);
  });

  it('MacReady himself never checks in (his trust row is driven by his actions only)', () => {
    const state = apart();
    gather(state, 'rec_room', ['macready', 'blair']);
    updateCheckIns(state);
    expect(state.social.checkIns).toEqual({});
  });

  it('check-ins survive a save round trip and keep the window', () => {
    const state = apart();
    gather(state, 'rec_room', ['blair', 'fuchs']);
    updateCheckIns(state);
    const copy = deserializeState(serializeState(state));
    expect(copy.social.checkIns).toEqual({ 'blair|fuchs': 20 });
    copy.turn += 1;
    updateCheckIns(copy);
    expect(talks(copy)).toHaveLength(1);
  });
});

/** Two side-by-side walkable corridor tiles (no room). */
function findCorridorPair(): [Coord, Coord] {
  for (let y = 0; y < 20; y++) {
    for (let x = 0; x < 19; x++) {
      const a = { x, y };
      const b = { x: x + 1, y };
      if (isWalkable(a) && isWalkable(b) && getRoomIdAt(a) === null && getRoomIdAt(b) === null) return [a, b];
    }
  }
  throw new Error('no corridor');
}
