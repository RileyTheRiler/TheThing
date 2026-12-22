import { describe, expect, it } from 'vitest';
import {
  chooseBotAction,
  createGame,
  deserializeState,
  SAVE_SCHEMA_ID,
  SAVE_SCHEMA_VERSION,
  SaveValidationError,
  serializeState,
  step,
  type SimState,
} from '../../src/sim';

function midGame(seed: number, turns: number): SimState {
  const state = createGame(seed);
  for (let i = 0; i < turns && !state.ended; i++) {
    step(state, chooseBotAction(state, { forensics: true }));
  }
  return state;
}

function playOut(state: SimState): SimState {
  let guard = 0;
  while (!state.ended && guard++ < 500) {
    step(state, chooseBotAction(state, { forensics: true }));
  }
  return state;
}

describe('Save/load round trip', () => {
  it('writes a versioned envelope', () => {
    const env = JSON.parse(serializeState(createGame(1)));
    expect(env.schema).toBe(SAVE_SCHEMA_ID);
    expect(env.version).toBe(SAVE_SCHEMA_VERSION);
  });

  it('restores a mid-game state exactly and continues identically after reload', () => {
    for (const seed of [3, 31, 1982]) {
      const original = midGame(seed, 12);
      const json = serializeState(original);
      const restored = deserializeState(json);

      expect(restored).toEqual(original);
      expect(serializeState(restored)).toBe(json);

      playOut(original);
      playOut(restored);
      expect(restored.ended).toBe(true);
      expect(serializeState(restored)).toBe(serializeState(original));
    }
  });

  it('round-trips a finished game', () => {
    const done = playOut(createGame(77));
    expect(deserializeState(serializeState(done))).toEqual(done);
  });

  it('returns an independent copy that does not alias the source', () => {
    const original = midGame(5, 6);
    const restored = deserializeState(serializeState(original));
    restored.crew.macready.pos.x = 0;
    restored.forensics.whereabouts.length = 0;
    expect(original.forensics.whereabouts.length).toBeGreaterThan(0);
  });
});

describe('Save validation', () => {
  const base = (): Record<string, any> => JSON.parse(serializeState(midGame(11, 10)));

  function expectReject(mutate: (env: Record<string, any>) => void, pathPart: string): void {
    const env = base();
    mutate(env);
    let caught: unknown;
    try {
      deserializeState(JSON.stringify(env));
    } catch (err) {
      caught = err;
    }
    expect(caught).toBeInstanceOf(SaveValidationError);
    expect((caught as SaveValidationError).path).toContain(pathPart);
  }

  it('rejects bad JSON', () => {
    expect(() => deserializeState('{ not json')).toThrow(SaveValidationError);
    expect(() => deserializeState('null')).toThrow(SaveValidationError);
  });

  it('rejects a wrong schema id or version', () => {
    expectReject((e) => (e.schema = 'something-else'), '$.schema');
    expectReject((e) => (e.version = SAVE_SCHEMA_VERSION + 1), '$.version');
    expectReject((e) => (e.version = 0), '$.version');
    expectReject((e) => delete e.version, '$.version');
  });

  it('rejects missing or unknown crew', () => {
    expectReject((e) => delete e.state.crew.blair, '$.state.crew.blair');
    expectReject((e) => (e.state.crew.bennings = e.state.crew.blair), '$.state.crew.bennings');
    expectReject((e) => (e.state.crew.blair.id = 'fuchs'), '$.state.crew.blair.id');
    expectReject((e) => e.state.crewOrder.pop(), '$.state.crewOrder');
    expectReject((e) => (e.state.crewOrder[0] = e.state.crewOrder[1]), '$.state.crewOrder');
  });

  it('rejects out-of-bounds or non-integer coordinates', () => {
    expectReject((e) => (e.state.crew.childs.pos = { x: 20, y: 3 }), '$.state.crew.childs.pos');
    expectReject((e) => (e.state.crew.childs.pos = { x: -1, y: 3 }), '$.state.crew.childs.pos');
    expectReject((e) => (e.state.crew.childs.pos.y = 2.5), '$.state.crew.childs.pos.y');
  });

  it('rejects an inconsistent ended/endReason pair', () => {
    expectReject((e) => {
      e.state.ended = true;
      e.state.endReason = null;
    }, '$.state.endReason');
    expectReject((e) => {
      e.state.ended = false;
      e.state.endReason = 'HUMANS_WIN';
    }, '$.state.endReason');
    expectReject((e) => (e.state.endReason = 'ALIENS'), '$.state.endReason');
  });

  it('rejects out-of-range suspicion, paranoia and hp', () => {
    expectReject((e) => (e.state.crew.garry.suspicion = 101), '$.state.crew.garry.suspicion');
    expectReject((e) => (e.state.crew.garry.suspicion = -1), '$.state.crew.garry.suspicion');
    expectReject((e) => (e.state.paranoia = 250), '$.state.paranoia');
    expectReject((e) => (e.state.crew.garry.hp = 99), '$.state.crew.garry.hp');
  });

  it('rejects an active blood test with no target', () => {
    expectReject((e) => {
      e.state.bloodTest.phase = 'HEATING';
      e.state.bloodTest.targetId = null;
    }, '$.state.bloodTest.targetId');
  });

  it('rejects corrupted forensics fields', () => {
    expectReject((e) => delete e.state.forensics, '$.state.forensics');
    expectReject((e) => (e.state.forensics.whereabouts = {}), '$.state.forensics.whereabouts');
    expectReject(
      (e) => (e.state.forensics.whereabouts[0].rooms.macready = 'bathroom'),
      '$.state.forensics.whereabouts[0].rooms.macready',
    );
    expectReject((e) => {
      e.state.forensics.statements.push({
        turn: 1,
        speakerId: 'clark',
        aboutTurn: 0,
        claimedRoom: 'kennel',
        claimedCompanions: [],
        text: 'x',
      });
    }, 'speakerId');
    expectReject((e) => {
      e.state.forensics.contradictions.push({ turn: 1, kind: 'MAYBE', aboutTurn: 0, crewIds: [], message: '' });
    }, 'kind');
    expectReject((e) => {
      e.state.forensics.tells.push({ turn: 1, targetId: 'childs', kind: 'BREATH_VAPOR' });
    }, 'detail');
    expectReject((e) => (e.state.forensics.lastInterrogatedTurn.windows = 3), 'lastInterrogatedTurn.windows');
  });

  it('rejects corrupted perception fields (v2)', () => {
    expectReject((e) => delete e.state.perception, '$.state.perception');
    expectReject((e) => (e.state.perception.log = 'none'), '$.state.perception.log');
    expectReject((e) => (e.state.perception.lastSeen.blair = { turn: 1, room: null, pos: { x: 40, y: 0 } }), 'lastSeen.blair.pos');
    expectReject((e) => (e.state.perception.bloodResults.blair = { turn: 1, verdict: 'MAYBE' }), 'bloodResults.blair.verdict');
    expectReject((e) => (e.state.perception.knownDead.clark = 3), 'knownDead.clark');
    expectReject((e) => (e.state.perception.roomVisits.bathroom = 3), 'roomVisits.bathroom');
  });
  it('rejects corrupted social fields (v3)', () => {
    expectReject((e) => delete e.state.social, '$.state.social');
    expectReject((e) => (e.state.social.trust.blair.garry = 140), '$.state.social.trust.blair.garry');
    expectReject((e) => (e.state.social.trust.blair.blair = 50), '$.state.social.trust.blair.blair');
    expectReject((e) => delete e.state.social.trust.norris, '$.state.social.trust.norris');
    expectReject((e) => (e.state.social.trust.clark = {}), '$.state.social.trust.clark');
    expectReject((e) => (e.state.social.restrained.garry = -1), '$.state.social.restrained.garry');
    expectReject((e) => (e.state.social.mutiny = 'RIOT'), '$.state.social.mutiny');
    expectReject((e) => (e.state.social.mutiny = 'MUTINY'), '$.state.social.mutiny');
  });

  it('rejects non-finite or mistyped numbers', () => {
    expectReject((e) => (e.state.stationTemp = 'cold'), '$.state.stationTemp');
    expectReject((e) => (e.state.rngState = -5), '$.state.rngState');
    expectReject((e) => (e.state.events[0].type = 'EXPLODE'), '$.state.events[0].type');
  });
});

describe('Save migration', () => {
  it('loads a v1 save by rebuilding perception from MacReady-visible history', () => {
    const original = midGame(31, 15);
    const env = JSON.parse(serializeState(original));
    env.version = 1;
    // Everything added after v1 is rebuilt or defaulted on load.
    const POST_V1 = ['perception', 'social', 'adversary', 'station', 'environment'] as const;
    for (const k of POST_V1) delete env.state[k];
    const migrated = deserializeState(JSON.stringify(env));

    const core = (st: typeof original) => {
      const copy: Record<string, unknown> = { ...st };
      for (const k of POST_V1) copy[k] = null;
      return copy;
    };
    expect(core(migrated)).toEqual(core(original));
    expect(migrated.social).toEqual(createGame(31).social);
    // Facts that come straight from the event log are rebuilt exactly.
    expect(migrated.perception.bloodResults).toEqual(original.perception.bloodResults);
    expect(migrated.perception.knownDead).toEqual(original.perception.knownDead);
    // The rebuilt log is a subset of what was actually perceived (blind to other crew).
    const seen = new Set(original.perception.log.map((l) => JSON.stringify(l)));
    for (const entry of migrated.perception.log) {
      if (entry.type === 'SABOTAGE' || entry.type === 'REPAIR' || entry.type === 'DEATH') continue;
      expect(seen.has(JSON.stringify(entry))).toBe(true);
    }
    // A migrated game re-saves as current version and keeps playing.
    expect(JSON.parse(serializeState(migrated)).version).toBe(SAVE_SCHEMA_VERSION);
    playOut(migrated);
    expect(migrated.ended).toBe(true);
  });

  it('loads a v2 save with default station politics', () => {
    const original = midGame(9, 10);
    const env = JSON.parse(serializeState(original));
    env.version = 2;
    delete env.state.social;
    delete env.state.perception.deathReports;
    const migrated = deserializeState(JSON.stringify(env));
    expect({ ...migrated.perception, deathReports: [] }).toEqual({ ...original.perception, deathReports: [] });
    expect(migrated.perception.deathReports.map((r) => r.victimId)).toEqual(original.perception.deathReports.map((r) => r.victimId));
    expect(migrated.social).toEqual(createGame(9).social);
  });
});
