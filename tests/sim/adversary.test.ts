import { describe, expect, it } from 'vitest';
import {
  chooseAdaptiveIntent,
  createGame,
  CREW_IDS,
  deserializeState,
  disciplinedLie,
  getPlayerView,
  getRoomCenter,
  interrogate,
  MAX_ALIBI_DISCIPLINE,
  PACK_AMBUSH_BONUS,
  resolve2d6,
  runBotGame,
  SeededRng,
  serializeState,
  step,
  updateHive,
  type CrewId,
  type RoomId,
  type SimState,
} from '../../src/sim';

/** Adaptive game: MacReady in `room`, `nearby` beside him, the rest parked in Storage, `things` infected. */
function staged(room: RoomId, nearby: CrewId[], things: CrewId[]): SimState {
  const state = createGame(1982, { maxTurns: 500, adversary: 'adaptive' });
  const c = getRoomCenter(room);
  let offset = 1;
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = things.includes(id);
    m.infectedOnTurn = m.infected ? 0 : null;
    if (id === 'macready') m.pos = { ...c };
    else if (nearby.includes(id)) m.pos = { x: c.x + offset++, y: c.y };
    else m.pos = { x: 17, y: 2 };
  }
  return state;
}

describe('Adversary mode', () => {
  it('defaults to classic and replays Milestone 1–4 games byte-for-byte', () => {
    expect(createGame(5).adversary.mode).toBe('classic');
    for (const seed of [1, 42, 1982]) {
      expect(runBotGame(seed)).toEqual(runBotGame(seed, { adversary: 'classic' }));
      expect(runBotGame(seed, {}, { fair: true, social: true })).toEqual(
        runBotGame(seed, { adversary: 'classic' }, { fair: true, social: true }),
      );
    }
  });

  it('keeps the hive memory out of the PlayerView', () => {
    const view = JSON.stringify(getPlayerView(createGame(5, { adversary: 'adaptive' })));
    for (const k of ['adversary', 'testsSeen', 'vaporLearned', 'alibiDiscipline']) expect(view).not.toContain(k);
  });

  it('adaptive games are deterministic', () => {
    const cfg = { adversary: 'adaptive' as const };
    expect(runBotGame(7, cfg, { fair: true, social: true })).toEqual(runBotGame(7, cfg, { fair: true, social: true }));
  });
});

describe('Hive memory', () => {
  it('counts blood tests, learns breath vapor, and tightens alibis only when a Thing is caught', () => {
    const state = staged('rec_room', ['garry'], ['norris']);
    state.turn = 3;
    let from = state.events.length;
    state.events.push({ turn: 3, type: 'BLOOD_TEST_START', actorId: 'macready', targetId: 'garry', message: 'x' });
    updateHive(state, from);
    expect(state.adversary.testsSeen).toBe(1);

    // A contradiction between humans teaches the Things nothing.
    from = state.events.length;
    state.forensics.contradictions.push({ turn: 3, kind: 'TESTIMONY', aboutTurn: 1, crewIds: ['garry', 'blair'], message: 'x' });
    state.events.push({ turn: 3, type: 'CONTRADICTION', actorId: 'macready', targetId: 'garry', message: 'x' });
    updateHive(state, from);
    expect(state.adversary.alibiDiscipline).toBe(0);

    for (let i = 0; i < 5; i++) {
      state.turn += 1;
      from = state.events.length;
      state.forensics.contradictions.push({ turn: state.turn, kind: 'WITNESS', aboutTurn: 1, crewIds: ['norris'], message: 'x' });
      state.events.push({ turn: state.turn, type: 'CONTRADICTION', actorId: 'macready', targetId: 'norris', message: 'x' });
      updateHive(state, from);
    }
    expect(state.adversary.alibiDiscipline).toBe(MAX_ALIBI_DISCIPLINE);

    state.forensics.tells.push({ turn: state.turn, targetId: 'norris', kind: 'BREATH_VAPOR', detail: 'x' });
    updateHive(state, state.events.length);
    expect(state.adversary.vaporLearned).toBe(true);
  });
});

describe('Adaptive tactics', () => {
  it('wire avoidance: a hidden Thing flees while MacReady heats the wire on someone else', () => {
    const state = staged('rec_room', ['garry', 'norris'], ['norris']);
    state.bloodTest = { phase: 'HEATING', targetId: 'garry', wireTemp: 40, startedTurn: 1 };
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toBeNull(); // hasn't seen a test yet
    state.adversary.testsSeen = 1;
    expect(chooseAdaptiveIntent(state, state.crew.norris)?.kind).toBe('FLEE');
    state.bloodTest.targetId = 'norris';
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toBeNull(); // pinned as the target

    // Through step(): Norris walks out instead of standing beside the wire.
    const live = staged('rec_room', ['garry', 'norris'], ['norris']);
    live.adversary.testsSeen = 1;
    const startDist = Math.abs(live.crew.norris.pos.x - live.crew.macready.pos.x);
    step(live, { type: 'BLOOD_TEST_START', targetId: 'garry' });
    step(live, { type: 'BLOOD_TEST_HEAT' });
    const d = Math.abs(live.crew.norris.pos.x - live.crew.macready.pos.x) + Math.abs(live.crew.norris.pos.y - live.crew.macready.pos.y);
    expect(d).toBeGreaterThan(startDist);
  });

  it('cold avoidance: after the vapor lesson, hidden Things leave freezing rooms near MacReady', () => {
    const state = staged('kennel', ['norris'], ['norris']);
    state.stationTemp = 8; // kennel -2°C
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toBeNull();
    state.adversary.vaporLearned = true;
    const intent = chooseAdaptiveIntent(state, state.crew.norris);
    expect(intent?.kind).toBe('FLEE');
    if (intent?.kind === 'FLEE') {
      const warm = ['generator', 'rec_room', 'mess_hall', 'infirmary', 'sleeping_quarters'].map((r) =>
        JSON.stringify(getRoomCenter(r as RoomId)),
      );
      expect(warm).toContain(JSON.stringify(intent.to));
    }
  });

  it('pack ambush: two hidden Things with a lone MacReady jump him with a bonus', () => {
    const state = staged('lab', ['norris', 'fuchs'], ['norris', 'fuchs']);
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toEqual({
      kind: 'AMBUSH',
      victimId: 'macready',
      bonus: PACK_AMBUSH_BONUS,
    });
    // A human witness in the room calls it off.
    state.crew.blair.pos = { ...state.crew.macready.pos };
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toBeNull();
  });

  it('pack convergence: hidden Things close in on a lone MacReady', () => {
    const state = staged('lab', [], ['norris', 'fuchs']);
    state.crew.norris.pos = getRoomCenter('rec_room');
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toEqual({ kind: 'CONVERGE', to: state.crew.macready.pos });
    // A single Thing doesn't have a pack.
    state.crew.fuchs.alive = false;
    expect(chooseAdaptiveIntent(state, state.crew.norris)).toBeNull();
  });

  it('classic Things never take adaptive actions', () => {
    const state = staged('lab', ['norris', 'fuchs'], ['norris', 'fuchs']);
    state.adversary.mode = 'classic';
    const before = state.events.length;
    step(state, { type: 'WAIT' });
    // In classic mode two Things with MacReady do not ambush (no 1-on-1 opening).
    expect(state.events.slice(before).some((e) => e.type === 'ASSIMILATION' && e.targetId === 'macready')).toBe(false);
  });
});

describe('Alibi discipline', () => {
  it('tightens lies step by step', () => {
    const state = staged('rec_room', ['norris'], ['norris']);
    state.forensics.statements.push({ turn: 2, speakerId: 'norris', aboutTurn: 1, claimedRoom: 'kennel', claimedCompanions: [], text: 'x' });

    state.adversary.alibiDiscipline = 0;
    let plan = disciplinedLie(state, 'norris', 1, 'generator', 'rec_room');
    expect(plan.rooms).toContain('rec_room');
    expect(plan.rooms).not.toContain('generator');
    expect(plan).toMatchObject({ fixedRoom: null, allowCompanions: true });

    state.adversary.alibiDiscipline = 1;
    plan = disciplinedLie(state, 'norris', 1, 'generator', 'rec_room');
    expect(plan.rooms).not.toContain('rec_room');

    state.adversary.alibiDiscipline = 2;
    expect(disciplinedLie(state, 'norris', 1, 'generator', 'rec_room').fixedRoom).toBe('kennel');

    state.adversary.alibiDiscipline = 3;
    expect(disciplinedLie(state, 'norris', 1, 'generator', 'rec_room').allowCompanions).toBe(false);

    // Classic mode ignores discipline entirely.
    state.adversary.mode = 'classic';
    expect(disciplinedLie(state, 'norris', 1, 'generator', 'rec_room')).toMatchObject({ fixedRoom: null, allowCompanions: true });
  });

  it('a fully disciplined Thing gives MacReady nothing to catch under interrogation', () => {
    const state = staged('rec_room', ['norris'], ['norris']);
    state.adversary.alibiDiscipline = MAX_ALIBI_DISCIPLINE;
    // Turn 3: Norris alone in the Generator (incriminating), MacReady in the Rec Room.
    state.forensics.whereabouts = [{ turn: 3, rooms: { macready: 'rec_room', norris: 'generator', blair: 'lab' } }];
    state.turn = 4;
    let seed = 1;
    while (resolve2d6(new SeededRng(seed), 1, 8).outcome === 'MISS') seed++;
    interrogate(state, new SeededRng(seed), 'norris');
    const st = state.forensics.statements.at(-1)!;
    expect(st.claimedRoom).not.toBe('generator');
    expect(st.claimedRoom).not.toBe('rec_room');
    expect(st.claimedCompanions).toEqual([]);
    expect(state.forensics.contradictions).toEqual([]);
  });
});

describe('Save v4', () => {
  it('round-trips the hive memory and rejects corrupt values', () => {
    const state = createGame(3, { adversary: 'adaptive' });
    state.adversary.testsSeen = 4;
    state.adversary.alibiDiscipline = 2;
    expect(deserializeState(serializeState(state))).toEqual(state);

    const bad = (mutate: (e: Record<string, any>) => void): void => {
      const env = JSON.parse(serializeState(state));
      mutate(env);
      expect(() => deserializeState(JSON.stringify(env))).toThrow(/adversary/);
    };
    bad((e) => (e.state.adversary.mode = 'evil'));
    bad((e) => (e.state.adversary.alibiDiscipline = 4));
    bad((e) => (e.state.adversary.testsSeen = -1));
    bad((e) => delete e.state.adversary);
  });

  it('loads a v3 save as classic Things with an empty memory', () => {
    const env = JSON.parse(serializeState(createGame(3, { adversary: 'adaptive' })));
    env.version = 3;
    delete env.state.adversary;
    expect(deserializeState(JSON.stringify(env)).adversary).toEqual({
      mode: 'classic',
      testsSeen: 0,
      vaporLearned: false,
      alibiDiscipline: 0,
    });
  });
});
