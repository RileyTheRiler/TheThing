import { describe, expect, it } from 'vitest';
import {
  chooseBotAction,
  chooseFairBotStep,
  CONTRACT_EVENT_TYPES,
  createGame,
  deserializeState,
  DOOR_BY_ID,
  FOOTPRINT_TTL,
  forceLockedDoor,
  getActiveTriggers,
  getActorOrder,
  getContractEvents,
  getPlayerView,
  LOUDNESS,
  serializeState,
  SPACE_BY_ID,
  step,
  TRIGGER_LIFETIME,
  type ContractEvent,
  type SimEvent,
  type SimState,
} from '../../src/sim';

/** Plays seeded bot games, calling `visit` on the opening state and after every turn. */
function playGames(seeds: number, visit: (s: SimState) => void): void {
  for (let seed = 1; seed <= seeds; seed++) {
    const s = createGame(seed, seed % 2 ? {} : { adversary: 'adaptive' });
    visit(s);
    while (!s.ended) {
      step(s, seed % 3 ? chooseFairBotStep(getPlayerView(s), { social: true }) : chooseBotAction(s));
      visit(s);
    }
  }
}

/** A state holding just `events`, all on the current turn. */
function withEvents(...events: Omit<SimEvent, 'turn'>[]): SimState {
  const s = createGame(1);
  s.events = events.map((e) => ({ turn: s.turn, ...e }));
  return s;
}
const summary = (e: ContractEvent) => [e.type, e.cause, e.succeeded, e.loudness];

describe('Contract events', () => {
  it('are ordered by integer tick and gap-free seq, with unique ids and real spaces', () => {
    const types = new Set<string>();
    playGames(12, (s) => {
      const events = getContractEvents(s);
      const ids = new Set(events.map((e) => e.id));
      expect(ids.size).toBe(events.length);
      events.forEach((e, i) => {
        types.add(e.type);
        const prev = events[i - 1];
        expect(Number.isInteger(e.tick) && e.tick >= 0 && e.tick <= s.turn).toBe(true);
        expect(e.seq).toBe(prev && prev.tick === e.tick ? prev.seq + 1 : 0);
        if (prev) expect(e.tick).toBeGreaterThanOrEqual(prev.tick);
        if (e.spaceId !== null) expect(SPACE_BY_ID[e.spaceId]).toBeDefined();
        expect(e.loudness !== null).toBe(e.type === 'NOISE');
        expect(e.succeeded !== null).toBe(e.type === 'ASSIMILATE');
      });
    });
    expect([...types].sort()).toEqual([...CONTRACT_EVENT_TYPES].sort());
  });

  it('translate each kind of engine event', () => {
    const s = withEvents(
      { type: 'VENT', actorId: 'macready', message: 'MacReady crawls through vents to Lab.' },
      { type: 'VENT', actorId: 'macready', message: 'MacReady snags in the duct (roll 4) and stays put.' },
      { type: 'ASSIMILATION', actorId: 'palmer', targetId: 'fuchs', message: 'Fuchs was silently assimilated in Lab.' },
      { type: 'ASSIMILATION', actorId: 'palmer', targetId: 'fuchs', message: 'Fuchs fights off an ambush by Palmer (-1 HP).' },
      { type: 'BLOOD_TEST_RESULT', actorId: 'macready', targetId: 'fuchs', message: 'NEGATIVE.' },
      { type: 'OBSERVE', actorId: 'garry', targetId: 'fuchs', message: 'Garry and Fuchs trade a few quiet words.' },
      { type: 'ACCUSE', actorId: 'macready', targetId: 'fuchs', message: 'MacReady accuses Fuchs.' },
      { type: 'GAME_END', message: 'Over.' },
    );
    expect(getContractEvents(s).map(summary)).toEqual([
      ['MOVE', 'VENT', null, null],
      ['NOISE', 'VENT', null, LOUDNESS.DUCT_CRAWL],
      ['NOISE', 'VENT', null, LOUDNESS.DUCT_CRAWL],
      ['ASSIMILATE', 'ASSIMILATION', true, null],
      ['ASSIMILATE', 'ASSIMILATION', false, null],
      ['NOISE', 'ASSIMILATION', null, LOUDNESS.STRUGGLE],
      ['TEST', 'BLOOD_TEST_RESULT', null, null],
      ['ACCUSE', 'ACCUSE', null, null],
    ]);
  });

  it('agree with ground truth about who was assimilated and which sabotage raised an alarm', () => {
    let taken = 0;
    let alarms = 0;
    let quiet = 0;
    playGames(40, (s) => {
      if (!s.ended) return;
      const events = getContractEvents(s);
      const victims = events.filter((e) => e.type === 'ASSIMILATE' && e.succeeded).map((e) => e.targetId);
      const infectedLater = s.crewOrder.filter((id) => (s.crew[id].infectedOnTurn ?? 0) > 0);
      expect([...victims].sort()).toEqual([...infectedLater].sort());
      taken += victims.length;
      const sabotage = events.filter((e) => e.cause === 'SABOTAGE');
      const loud = sabotage.filter((e) => e.type === 'ALERT').length;
      alarms += loud;
      quiet += sabotage.filter((e) => e.type === 'NOISE').length - loud;
    });
    expect(taken).toBeGreaterThan(0);
    expect(alarms).toBeGreaterThan(0);
    expect(quiet).toBeGreaterThan(0);
  });

  it('report crew steps with the space they entered, for as long as prints last', () => {
    playGames(4, (s) => {
      const steps = getContractEvents(s).filter((e) => e.cause === 'STEP');
      for (const e of steps) {
        expect(e.actorId).not.toBe('macready');
        expect(e.spaceId).not.toBeNull();
        expect(e.tick).toBeGreaterThan(s.turn - FOOTPRINT_TTL);
      }
    });
  });

  it('report a smashed door as a loud noise at that door', () => {
    const s = createGame(1);
    const thing = s.crew.palmer;
    thing.exposed = true;
    forceLockedDoor(s, thing, DOOR_BY_ID['lab_w']!);
    const noise = getContractEvents(s).find((e) => e.doorId === 'lab_w')!;
    expect(summary(noise)).toEqual(['NOISE', 'DOOR_BROKEN', null, LOUDNESS.DOOR_SMASHED]);
    expect(noise.spaceId).toBe('lab');
  });

  it('keep an event unchanged on later ticks, apart from locations that age out', () => {
    for (let seed = 1; seed <= 6; seed++) {
      const s = createGame(seed);
      const first = new Map<string, ContractEvent>();
      while (!s.ended) {
        step(s, chooseBotAction(s));
        for (const e of getContractEvents(s)) {
          const before = first.get(e.id);
          if (!before) {
            expect(e.tick).toBe(s.turn);
            first.set(e.id, e);
          } else {
            const { seq: _a, spaceId: now, ...rest } = e;
            const { seq: _b, spaceId: then, ...original } = before;
            expect(rest).toEqual(original);
            if (now !== null) expect(now).toBe(then);
          }
        }
      }
    }
  });

  it('can start from a given tick', () => {
    const s = createGame(3);
    for (let i = 0; i < 12 && !s.ended; i++) step(s, chooseBotAction(s));
    const all = getContractEvents(s);
    expect(getContractEvents(s, { fromTick: 6 })).toEqual(all.filter((e) => e.tick >= 6));
  });
});

describe('Expiring triggers', () => {
  it('stay live for exactly their lifetime', () => {
    const s = withEvents({ type: 'ATTACK', actorId: 'macready', targetId: 'palmer', message: 'A fight.' });
    const born = s.turn;
    for (let age = 0; age < 4; age++) {
      s.turn = born + age;
      const live = getActiveTriggers(s);
      expect(live.length).toBe(age < TRIGGER_LIFETIME.NOISE! ? 1 : 0);
      if (live[0]) expect(live[0]).toMatchObject({ id: 'sim:0:noise', startTick: born, expiresTick: born + 2 });
    }
  });

  it('are the same after a save and reload', () => {
    let seen = 0;
    playGames(6, (s) => {
      const triggers = getActiveTriggers(s);
      seen += triggers.length;
      const loaded = deserializeState(serializeState(s));
      expect(getActiveTriggers(loaded)).toEqual(triggers);
      expect(getContractEvents(loaded)).toEqual(getContractEvents(s));
    });
    expect(seen).toBeGreaterThan(0);
  });
});

describe('Actor order', () => {
  it('is MacReady, then the living crew in crewOrder', () => {
    const s = createGame(1);
    expect(getActorOrder(s)).toEqual(['macready', ...s.crewOrder.filter((id) => id !== 'macready')]);
    s.crew.blair.alive = false;
    expect(getActorOrder(s)).not.toContain('blair');
  });

  it('skips the tied up unless they are an exposed Thing, and is empty once the game ends', () => {
    const s = createGame(1);
    s.social.restrained.palmer = 0;
    expect(getActorOrder(s)).not.toContain('palmer');
    s.crew.palmer.exposed = true;
    expect(getActorOrder(s)).toContain('palmer');
    s.ended = true;
    expect(getActorOrder(s)).toEqual([]);
  });

  it('matches the order in which the engine logs each actor', () => {
    let checked = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const s = createGame(seed);
      while (!s.ended) {
        const order = getActorOrder(s);
        const from = s.events.length;
        step(s, chooseBotAction(s));
        // These three are logged during the actor's own turn, except the reflex lunge of a
        // Thing exposed by the wire, which lands on MacReady's.
        const acted = s.events
          .slice(from)
          .filter((_, i, turn) => turn[i - 1]?.type !== 'BLOOD_TEST_RESULT')
          .filter((e) => e.type === 'ATTACK' || e.type === 'ASSIMILATION' || e.type === 'SABOTAGE')
          .map((e) => order.indexOf(e.actorId!));
        expect(acted).not.toContain(-1);
        expect(acted).toEqual([...acted].sort((a, b) => a - b));
        if (acted.length > 1) checked += 1;
      }
    }
    expect(checked).toBeGreaterThan(0);
  });
});
