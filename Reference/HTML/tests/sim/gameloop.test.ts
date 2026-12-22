import { describe, expect, it } from 'vitest';
import {
  callRescue,
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  delayRescueForStorm,
  deserializeState,
  DIFFICULTY_PRESETS,
  getAvailableActions,
  getEndgameReport,
  getPlayerView,
  getRoomCenter,
  RESCUE_DELAY,
  serializeState,
  step,
  type Action,
  type RoomId,
  type SimState,
} from '../../src/sim';

function at(room: RoomId, things: string[] = ['norris']): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.pos = id === 'macready' ? getRoomCenter(room) : { x: 2, y: 17 };
    m.infected = things.includes(id);
    m.infectedOnTurn = m.infected ? 0 : null;
  }
  return state;
}

describe('Rescue', () => {
  it('can only be called from the Radio Room with a working radio, once', () => {
    const state = at('rec_room');
    expect(callRescue(state)).toBe(false);
    state.crew.macready.pos = getRoomCenter('radio_room');
    state.station.radio = 'SABOTAGED';
    expect(callRescue(state)).toBe(false);
    state.station.radio = 'ONLINE';
    state.turn = 10;
    expect(callRescue(state)).toBe(true);
    expect(state.station.rescueEta).toBe(10 + RESCUE_DELAY);
    expect(callRescue(state)).toBe(false);
    expect(getPlayerView(state).station.rescueEta).toBe(10 + RESCUE_DELAY);
  });

  it('is held off by a blizzard', () => {
    const state = at('rec_room');
    state.station.rescueEta = 30;
    state.turn = 29;
    state.station.stormActive = true;
    delayRescueForStorm(state);
    expect(state.station.rescueEta).toBe(31);
    delayRescueForStorm(state); // at most one slip per turn
    expect(state.station.rescueEta).toBe(31);
    state.station.stormActive = false;
    delayRescueForStorm(state);
    expect(state.station.rescueEta).toBe(31);
  });

  it('lands as a win when every surviving Thing is tied up', () => {
    const state = at('rec_room');
    state.social.restrained.norris = 0;
    state.station.rescueEta = state.turn + 1;
    state.station.stormChangeTurn = 999; // clear skies
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    expect(state.endReason).toBe('HUMANS_WIN');
    expect(state.endDetail).toBe('RESCUED');
    const report = getEndgameReport(state);
    expect(report.outcome).toBe('VICTORY');
    expect(report.headline).toContain('helicopter lands');
  });

  it('lands as a loss when a Thing is still loose', () => {
    const state = at('rec_room');
    state.station.rescueEta = state.turn + 1;
    state.station.stormChangeTurn = 999;
    step(state, { type: 'WAIT' });
    expect(state.endReason).toBe('THINGS_WIN');
    expect(state.endDetail).toBe('RESCUE_CONTAMINATED');
    expect(getEndgameReport(state).outcome).toBe('DEFEAT');
  });
});

describe('getAvailableActions', () => {
  it('lists moves, room actions and per-target actions from the view only', () => {
    const state = at('radio_room');
    state.crew.garry.pos = { x: 12, y: 2 };
    step(state, { type: 'WAIT' }); // read the radio gauge
    state.crew.garry.pos = { x: 12, y: 2 };
    const types = (opts: ReturnType<typeof getAvailableActions>): string[] => opts.map((o) => o.action.type);

    let opts = getAvailableActions(getPlayerView(state));
    expect(types(opts)).toContain('WAIT');
    expect(types(opts)).toContain('CALL_RESCUE');
    expect(opts.some((o) => o.action.type === 'ACCUSE' && o.action.targetId === 'garry')).toBe(true);
    expect(opts.some((o) => 'targetId' in o.action && o.action.targetId === 'norris')).toBe(false); // out of sight

    state.social.restrained.garry = state.turn;
    opts = getAvailableActions(getPlayerView(state));
    expect(opts.some((o) => o.action.type === 'RELEASE' && o.action.targetId === 'garry')).toBe(true);
    expect(opts.some((o) => o.action.type === 'ACCUSE' && o.action.targetId === 'garry')).toBe(false);

    // Infirmary's west wall, just below the beds along its north wall (row 0 is furniture).
    state.crew.macready.pos = { x: 0, y: 1 };
    expect(types(getAvailableActions(getPlayerView(state)))).not.toContain('CALL_RESCUE');
    const corner = getAvailableActions(getPlayerView(state)).filter((o) => o.action.type === 'MOVE');
    expect(corner.map((o) => (o.action as { dir: string }).dir).sort()).toEqual(['E', 'S']);
  });

  it('is empty once the game has ended', () => {
    const state = at('rec_room', []);
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    expect(getAvailableActions(getPlayerView(state))).toEqual([]);
  });

  it('every listed action is accepted by the engine without throwing', () => {
    for (const seed of [3, 11, 29]) {
      const state = createGame(seed);
      for (let t = 0; t < 40 && !state.ended; t++) {
        const opts = getAvailableActions(getPlayerView(state));
        for (const o of opts) {
          const clone = deserializeState(serializeState(state));
          expect(() => step(clone, o.action as Action)).not.toThrow();
        }
        step(state, chooseFairBotAction(getPlayerView(state), { social: true }));
      }
    }
  });
});

describe('Endgame report', () => {
  it('refuses to reveal anything before the game ends', () => {
    expect(() => getEndgameReport(createGame(1))).toThrow();
  });

  it('reveals the Things, tallies stats and scores deterministically', () => {
    const play = (): SimState => {
      const s = createGame(77);
      while (!s.ended) step(s, chooseFairBotAction(getPlayerView(s), { social: true }));
      return s;
    };
    const state = play();
    const report = getEndgameReport(state);
    expect(report).toEqual(getEndgameReport(play()));
    expect(report.turns).toBe(state.turn);
    expect(report.score).toBeGreaterThanOrEqual(0);
    expect(report.crew).toHaveLength(7);
    expect(report.crew.filter((c) => c.wasThing).map((c) => c.id).sort()).toEqual(
      CREW_IDS.filter((id) => state.crew[id].infected).sort(),
    );
    expect(report.outcome).toBe(state.endReason === 'HUMANS_WIN' ? 'VICTORY' : 'DEFEAT');
    expect(report.stats.bloodTests).toBe(state.events.filter((e) => e.type === 'BLOOD_TEST_START').length);
  });

  it('scores a win above a loss', () => {
    const win = at('rec_room', []);
    step(win, { type: 'WAIT' });
    const loss = at('rec_room');
    loss.crew.macready.hp = 0;
    loss.crew.macready.alive = false;
    step(loss, { type: 'WAIT' });
    expect(getEndgameReport(win).score).toBeGreaterThan(getEndgameReport(loss).score);
  });
});

describe('Difficulty presets', () => {
  it('bundle infection count, adversary and watch length', () => {
    expect(DIFFICULTY_PRESETS.easy.initialInfectedCount).toBe(1);
    expect(DIFFICULTY_PRESETS.hard).toMatchObject({ initialInfectedCount: 3, adversary: 'adaptive' });
    const hard = createGame(5, DIFFICULTY_PRESETS.hard);
    expect(CREW_IDS.filter((id) => hard.crew[id].infected)).toHaveLength(3);
    expect(hard.adversary.mode).toBe('adaptive');
    expect(createGame(5, DIFFICULTY_PRESETS.easy).maxTurns).toBe(150);
  });
});

describe('Save v6', () => {
  it('round-trips rescue ETA and end detail, and rejects inconsistent endings', () => {
    const state = at('rec_room');
    state.social.restrained.norris = 0;
    state.station.rescueEta = state.turn + 1;
    state.station.stormChangeTurn = 999;
    step(state, { type: 'WAIT' });
    expect(deserializeState(serializeState(state))).toEqual(state);

    const env = JSON.parse(serializeState(state));
    env.state.endReason = 'THINGS_WIN';
    expect(() => deserializeState(JSON.stringify(env))).toThrow('endDetail');
  });

  it('loads a v5 save with no rescue called and no end detail', () => {
    const env = JSON.parse(serializeState(createGame(8)));
    env.version = 5;
    delete env.state.endDetail;
    delete env.state.station.rescueEta;
    const loaded = deserializeState(JSON.stringify(env));
    expect(loaded.station.rescueEta).toBeNull();
    expect(loaded.endDetail).toBeNull();
  });
});

describe('Rescue bot planning', () => {
  const rescueBot = (s: SimState): Action => chooseFairBotAction(getPlayerView(s), { fair: true, social: true, rescue: true });

  it('holds off the radio while too many crew are unaccounted for', () => {
    const state = at('radio_room');
    state.turn = 30;
    expect(rescueBot(state).type).not.toBe('CALL_RESCUE');
  });

  it('radios once a suspect is tied up and the rest are mostly cleared', () => {
    const state = at('radio_room');
    state.turn = 30;
    state.social.restrained.norris = 28;
    for (const id of ['garry', 'childs', 'blair'] as const) {
      state.perception.bloodResults[id] = { turn: 25, verdict: 'HUMAN' };
    }
    expect(rescueBot(state)).toEqual({ type: 'CALL_RESCUE' });
    state.turn = 20;
    expect(rescueBot(state).type).not.toBe('CALL_RESCUE'); // never before turn 25
  });
});
