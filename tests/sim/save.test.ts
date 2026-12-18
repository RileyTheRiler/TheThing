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
    expectReject((e) => (e.version = 2), '$.version');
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

  it('rejects non-finite or mistyped numbers', () => {
    expectReject((e) => (e.state.stationTemp = 'cold'), '$.state.stationTemp');
    expectReject((e) => (e.state.rngState = -5), '$.state.rngState');
    expectReject((e) => (e.state.events[0].type = 'EXPLODE'), '$.state.events[0].type');
  });
});
