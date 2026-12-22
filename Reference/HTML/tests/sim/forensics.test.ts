import { describe, expect, it } from 'vitest';
import {
  applyObserveForensics,
  chooseBotAction,
  checkBreathVapor,
  createGame,
  CREW_IDS,
  detectContradictions,
  getRoomCenter,
  interrogate,
  recordWhereabouts,
  resolve2d6,
  SeededRng,
  SLIP_TELLS,
  step,
  WHEREABOUTS_WINDOW,
  type CrewId,
  type CrewStatement,
  type Roll2d6Result,
  type RollOutcome,
  type RoomId,
  type SimState,
} from '../../src/sim';

/** A game with MacReady and one target alone together in `room`, everyone else parked in Storage. */
function isolatedGame(target: CrewId, room: RoomId, infected: boolean, stationTemp = 8): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  state.stationTemp = stationTemp;
  const center = getRoomCenter(room);
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    if (id === 'macready') m.pos = { ...center };
    else if (id === target) m.pos = { x: center.x + 1, y: center.y };
    else m.pos = { x: 17, y: 2 };
    if (id !== 'macready') m.infected = false;
    m.suspicion = 0;
  }
  state.crew[target].infected = infected;
  state.forensics.whereabouts = [];
  return state;
}

/** Finds an RNG state whose next INTERROGATE roll (MacReady influence 3 → +1 vs 8) has the outcome. */
function rngFor(outcome: RollOutcome): SeededRng {
  for (let s = 1; s < 100_000; s++) {
    if (resolve2d6(new SeededRng(s), 1, 8).outcome === outcome) return new SeededRng(s);
  }
  throw new Error(`no seed for ${outcome}`);
}

const roll = (passed: boolean): Roll2d6Result => ({
  dice: passed ? [5, 5] : [1, 1],
  modifier: 1,
  total: passed ? 11 : 3,
  target: 8,
  passed,
  outcome: passed ? 'SUCCESS' : 'MISS',
});

const statement = (p: Partial<CrewStatement> & Pick<CrewStatement, 'speakerId'>): CrewStatement => ({
  turn: 5,
  aboutTurn: 2,
  claimedRoom: 'lab',
  claimedCompanions: [],
  text: '"…"',
  ...p,
});

describe('Whereabouts ledger', () => {
  it('records turn 0 on createGame and every turn after step', () => {
    const state = createGame(7, { maxTurns: 500 });
    expect(state.forensics.whereabouts).toHaveLength(1);
    expect(state.forensics.whereabouts[0]!.turn).toBe(0);
    expect(state.forensics.whereabouts[0]!.rooms.macready).toBe('rec_room');
    step(state, { type: 'WAIT' });
    expect(state.forensics.whereabouts.map((s) => s.turn)).toEqual([0, 1]);
  });

  it('keeps only the last WHEREABOUTS_WINDOW turns, overwrites same-turn snapshots, omits the dead', () => {
    const state = createGame(7);
    state.crew.norris.alive = false;
    for (let t = 1; t <= 20; t++) {
      state.turn = t;
      recordWhereabouts(state);
    }
    recordWhereabouts(state); // same turn again: overwrite, not append
    const turns = state.forensics.whereabouts.map((s) => s.turn);
    expect(turns).toHaveLength(WHEREABOUTS_WINDOW);
    expect(turns[0]).toBe(20 - WHEREABOUTS_WINDOW + 1);
    expect(turns[turns.length - 1]).toBe(20);
    expect(state.forensics.whereabouts.every((s) => !('norris' in s.rooms))).toBe(true);
  });
});

describe('Breath-vapor biological tell', () => {
  it('shows vapor for humans and none for Things in a cold room; is inapplicable when warm', () => {
    const coldHuman = isolatedGame('childs', 'kennel', false); // 8 - 10 = -2°C
    expect(checkBreathVapor(coldHuman, 'childs')).toEqual({
      targetId: 'childs',
      localTemp: -2,
      applicable: true,
      vaporVisible: true,
    });

    const coldThing = isolatedGame('childs', 'kennel', true);
    expect(checkBreathVapor(coldThing, 'childs')).toMatchObject({ applicable: true, vaporVisible: false });

    const warmThing = isolatedGame('childs', 'rec_room', true); // 8 + 3 = 11°C
    expect(checkBreathVapor(warmThing, 'childs')).toMatchObject({
      localTemp: 11,
      applicable: false,
      vaporVisible: false,
    });

    // Power failure makes even the warm rooms reveal breath.
    const frozenRec = isolatedGame('childs', 'rec_room', true, -5);
    expect(checkBreathVapor(frozenRec, 'childs').applicable).toBe(true);
  });

  it('OBSERVE raises suspicion and logs a tell for a vaporless Thing, lowers it for a human', () => {
    const thing = isolatedGame('childs', 'kennel', true);
    applyObserveForensics(thing, new SeededRng(1), thing.crew.childs, roll(false));
    expect(thing.crew.childs.suspicion).toBe(25);
    expect(thing.forensics.tells).toHaveLength(1);
    expect(thing.forensics.tells[0]!.kind).toBe('BREATH_VAPOR');

    const human = isolatedGame('childs', 'kennel', false);
    human.crew.childs.suspicion = 30;
    applyObserveForensics(human, new SeededRng(1), human.crew.childs, roll(false));
    expect(human.crew.childs.suspicion).toBe(20);
    expect(human.forensics.tells).toHaveLength(0);
    expect(human.events.at(-1)!.type).toBe('TELL');

    const warm = isolatedGame('childs', 'rec_room', true);
    applyObserveForensics(warm, new SeededRng(1), warm.crew.childs, roll(false));
    expect(warm.crew.childs.suspicion).toBe(0);
    expect(warm.events).toHaveLength(0);
  });
});

describe('Linguistic slip tells', () => {
  it('a passed OBSERVE on a Thing yields a deterministic slip from SLIP_TELLS', () => {
    const run = (): SimState => {
      const s = isolatedGame('blair', 'rec_room', true);
      applyObserveForensics(s, new SeededRng(99), s.crew.blair, roll(true));
      return s;
    };
    const a = run();
    const b = run();
    expect(a.forensics.tells).toHaveLength(1);
    const tell = a.forensics.tells[0]!;
    expect(tell.kind).toBe('LINGUISTIC_SLIP');
    expect(tell.detail).toContain('Blair');
    expect(SLIP_TELLS.map((t) => t.replace('{name}', 'Blair'))).toContain(tell.detail);
    expect(a.crew.blair.suspicion).toBe(15);
    expect(b.forensics.tells).toEqual(a.forensics.tells);
  });

  it('no slip on a failed roll or on a human', () => {
    const failed = isolatedGame('blair', 'rec_room', true);
    applyObserveForensics(failed, new SeededRng(99), failed.crew.blair, roll(false));
    expect(failed.forensics.tells).toHaveLength(0);

    const human = isolatedGame('blair', 'rec_room', false);
    applyObserveForensics(human, new SeededRng(99), human.crew.blair, roll(true));
    expect(human.forensics.tells).toHaveLength(0);
  });

  it('the OBSERVE action runs the forensic layer through step()', () => {
    const state = isolatedGame('childs', 'kennel', true);
    step(state, { type: 'OBSERVE', targetId: 'childs' });
    expect(state.forensics.tells.some((t) => t.kind === 'BREATH_VAPOR' && t.targetId === 'childs')).toBe(true);
  });
});

describe('INTERROGATE action', () => {
  it('MISS: the target stonewalls, paranoia rises, no statement', () => {
    const state = isolatedGame('garry', 'rec_room', false);
    state.turn = 3;
    recordWhereabouts(state);
    state.turn = 4;
    const paranoia = state.paranoia;
    expect(interrogate(state, rngFor('MISS'), 'garry')).toBe(true);
    expect(state.forensics.statements).toHaveLength(0);
    expect(state.paranoia).toBe(paranoia + 2);
    expect(state.forensics.lastInterrogatedTurn.garry).toBe(4);
    expect(state.events.at(-1)!.message).toContain("won't talk");
  });

  it('PARTIAL: a human gives a truthful account and suspicion eases', () => {
    const state = isolatedGame('garry', 'rec_room', false);
    state.turn = 3;
    recordWhereabouts(state);
    state.turn = 4;
    state.crew.garry.suspicion = 20;
    interrogate(state, rngFor('PARTIAL'), 'garry');
    expect(state.forensics.statements).toHaveLength(1);
    const st = state.forensics.statements[0]!;
    expect(st).toMatchObject({ speakerId: 'garry', aboutTurn: 3, claimedRoom: 'rec_room', claimedCompanions: ['macready'] });
    expect(st.text).toContain('Rec Room');
    expect(state.forensics.contradictions).toHaveLength(0);
    expect(state.crew.garry.suspicion).toBe(15);
  });

  it('a Thing lies about an incriminating turn, and MacReady catches it as a WITNESS contradiction', () => {
    const state = isolatedGame('garry', 'rec_room', true);
    // Turn 3: Garry alone in the Generator; MacReady in the Rec Room.
    state.forensics.whereabouts = [
      { turn: 3, rooms: { macready: 'rec_room', garry: 'generator', childs: 'storage' } },
    ];
    state.turn = 4;
    interrogate(state, rngFor('SUCCESS'), 'garry');
    const st = state.forensics.statements[0]!;
    expect(st.claimedRoom).not.toBe('generator');
    expect(st.claimedRoom).not.toBeNull();
    if (st.claimedRoom === 'rec_room') {
      expect(state.forensics.contradictions.map((c) => c.kind)).toContain('WITNESS');
      expect(state.crew.garry.suspicion).toBeGreaterThanOrEqual(25);
    }
  });

  it('CRITICAL on a Thing also lets a linguistic slip through', () => {
    const state = isolatedGame('garry', 'rec_room', true);
    state.turn = 3;
    recordWhereabouts(state);
    state.turn = 4;
    interrogate(state, rngFor('CRITICAL'), 'garry');
    expect(state.forensics.tells.some((t) => t.kind === 'LINGUISTIC_SLIP' && t.targetId === 'garry')).toBe(true);
  });

  it('refuses targets out of reach, dead, or MacReady himself', () => {
    const state = isolatedGame('garry', 'rec_room', false);
    expect(interrogate(state, new SeededRng(1), 'norris')).toBe(false); // parked in Storage
    expect(interrogate(state, new SeededRng(1), 'macready')).toBe(false);
    state.crew.garry.alive = false;
    expect(interrogate(state, new SeededRng(1), 'garry')).toBe(false);
  });

  it('is deterministic through step()', () => {
    const run = (): SimState => {
      const s = isolatedGame('garry', 'rec_room', true);
      recordWhereabouts(s);
      step(s, { type: 'INTERROGATE', targetId: 'garry' });
      step(s, { type: 'INTERROGATE', targetId: 'garry' });
      return s;
    };
    expect(run()).toEqual(run());
  });
});

describe('Contradiction detection', () => {
  function ledgerState(): SimState {
    const state = createGame(1982);
    state.turn = 5;
    state.forensics.whereabouts = [
      { turn: 2, rooms: { macready: 'rec_room', childs: 'rec_room', norris: 'storage', palmer: 'generator' } },
    ];
    return state;
  }

  it('SELF: a speaker changes their story about the same turn', () => {
    const state = ledgerState();
    state.forensics.statements.push(statement({ speakerId: 'norris', claimedRoom: 'storage' }));
    const found = detectContradictions(state, statement({ speakerId: 'norris', claimedRoom: 'kennel' }));
    expect(found.map((c) => c.kind)).toEqual(['SELF']);
    expect(found[0]!.crewIds).toEqual(['norris']);
  });

  it('WITNESS: denies being where MacReady saw them', () => {
    const found = detectContradictions(ledgerState(), statement({ speakerId: 'childs', claimedRoom: 'lab' }));
    expect(found.map((c) => c.kind)).toEqual(['WITNESS']);
  });

  it('WITNESS: claims MacReady\'s room when MacReady was there and they were not', () => {
    const found = detectContradictions(ledgerState(), statement({ speakerId: 'palmer', claimedRoom: 'rec_room' }));
    expect(found.map((c) => c.kind)).toEqual(['WITNESS']);
  });

  it('WITNESS: names MacReady as a companion somewhere he was not', () => {
    const found = detectContradictions(
      ledgerState(),
      statement({ speakerId: 'palmer', claimedRoom: 'hangar', claimedCompanions: ['macready'] }),
    );
    expect(found.map((c) => c.kind)).toEqual(['WITNESS']);
  });

  it('TESTIMONY: two accounts of being together that name different rooms', () => {
    const state = ledgerState();
    state.forensics.statements.push(
      statement({ speakerId: 'norris', claimedRoom: 'storage', claimedCompanions: ['palmer'] }),
    );
    const found = detectContradictions(state, statement({ speakerId: 'palmer', claimedRoom: 'hangar' }));
    expect(found.map((c) => c.kind)).toEqual(['TESTIMONY']);
    expect(found[0]!.crewIds).toEqual(['palmer', 'norris']);
  });

  it('truthful, consistent accounts produce nothing', () => {
    const state = ledgerState();
    state.forensics.statements.push(statement({ speakerId: 'norris', claimedRoom: 'storage' }));
    const found = detectContradictions(
      state,
      statement({ speakerId: 'childs', claimedRoom: 'rec_room', claimedCompanions: ['macready'] }),
    );
    expect(found).toEqual([]);
  });

  it('across 60 forensic-bot games, every contradiction implicates at least one Thing', () => {
    let total = 0;
    for (let seed = 1; seed <= 60; seed++) {
      const state = createGame(seed);
      while (!state.ended) step(state, chooseBotAction(state, { forensics: true }));
      for (const c of state.forensics.contradictions) {
        total += 1;
        expect(c.crewIds.some((id) => state.crew[id].infected)).toBe(true);
      }
    }
    expect(total).toBeGreaterThan(0);
  });
});
