import { describe, expect, it } from 'vitest';
import {
  buildDeathReport,
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  deserializeState,
  getPlayerView,
  getRoomCenter,
  perceiveTurn,
  serializeState,
  step,
  type CrewId,
  type RoomId,
  type SimEvent,
  type SimState,
} from '../../src/sim';

/**
 * Milestone 10 — public death reports: witnessed deaths, where the body lies,
 * who found it and how word reached MacReady. Unwitnessed reports must never
 * name the killer, the cause, or anything that depends on who is infected.
 */

const LAB = getRoomCenter('lab');
const PARKED = { x: 2, y: 17 };

/** MacReady in `playerRoom`; Norris's body in the lab; `atScene` beside it; everyone else parked far away. */
function scene(atScene: CrewId[], playerRoom: RoomId = 'rec_room'): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  state.turn = 5;
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = false;
    if (id === 'macready') m.pos = getRoomCenter(playerRoom);
    else if (id === 'norris') m.pos = { ...LAB };
    else if (atScene.includes(id)) m.pos = { x: LAB.x + 1, y: LAB.y };
    else m.pos = { ...PARKED };
  }
  state.crew.norris.alive = false;
  state.crew.norris.hp = 0;
  return state;
}

const killed = (by: string): SimEvent => ({ turn: 5, type: 'DEATH', targetId: 'norris', message: `Norris was killed by ${by}.` });

/** Emits a death and folds it into perception the way the engine does. */
function perceiveDeath(state: SimState, e: SimEvent): void {
  const from = state.events.length;
  state.events.push(e);
  perceiveTurn(state, from);
}

describe('Death reports', () => {
  it('a crew member at the scene calls an unwitnessed death in over the intercom', () => {
    const state = scene(['garry']);
    perceiveDeath(state, killed("Fuchs's covert attack"));
    const [r] = getPlayerView(state).deathReports;
    expect(r).toEqual({
      victimId: 'norris',
      turn: 5,
      witnessed: false,
      witnesses: [],
      location: { room: 'lab', roomName: 'Lab', pos: LAB },
      discovererId: 'garry',
      method: 'INTERCOM',
      cause: null,
      message: 'Garry reports over the intercom: Norris is found dead in the Lab.',
    });
    expect(state.perception.log.at(-1)).toMatchObject({ type: 'DEATH', subjectId: 'norris', message: r!.message });
  });

  it('in a blackout the finder runs to tell MacReady instead', () => {
    const state = scene(['garry']);
    state.powerOn = false;
    perceiveDeath(state, killed('hypothermia'));
    const [r] = state.perception.deathReports;
    expect(r!.method).toBe('RUNNER');
    expect(r!.discovererId).toBe('garry');
    expect(r!.message).not.toContain('hypothermia');
  });

  it('with nobody near, the body is found at the head count with no named finder', () => {
    const state = scene([]);
    perceiveDeath(state, killed("Childs's counterattack"));
    const [r] = state.perception.deathReports;
    expect(r).toMatchObject({ witnessed: false, discovererId: null, method: 'ROLL_CALL', cause: null, witnesses: [] });
    expect(r!.message).toBe('Norris misses the head count and is found dead in the Lab.');
  });

  it('the nearest free crew member finds the body; restrained crew cannot go looking', () => {
    const state = scene(['garry']);
    state.crew.childs.pos = { ...LAB }; // closer than Garry
    state.social.restrained.childs = 4;
    perceiveDeath(state, killed('hypothermia'));
    expect(state.perception.deathReports[0]!.discovererId).toBe('garry');

    const free = scene(['garry']);
    free.crew.childs.pos = { x: LAB.x, y: LAB.y + 1 };
    free.crew.garry.pos = { x: LAB.x + 2, y: LAB.y };
    perceiveDeath(free, killed('hypothermia'));
    expect(free.perception.deathReports[0]!.discovererId).toBe('childs');
  });

  it('a witnessed death names the cause and everyone MacReady saw at the scene', () => {
    const state = scene(['garry', 'fuchs'], 'lab');
    perceiveDeath(state, killed("Fuchs's covert attack"));
    const [r] = state.perception.deathReports;
    expect(r).toMatchObject({
      witnessed: true,
      discovererId: 'macready',
      method: 'WITNESSED',
      cause: "Norris was killed by Fuchs's covert attack.",
    });
    expect(r!.witnesses).toEqual(['macready', 'garry', 'fuchs']);
    expect(state.perception.log.at(-1)!.message).toBe("Norris was killed by Fuchs's covert attack.");
  });

  it('MacReady\'s own death is always witnessed', () => {
    const state = scene([]);
    state.crew.macready.alive = false;
    perceiveDeath(state, { turn: 5, type: 'DEATH', targetId: 'macready', message: 'MacReady was killed by hypothermia.' });
    const [r] = state.perception.deathReports;
    expect(r).toMatchObject({ victimId: 'macready', witnessed: true, witnesses: ['macready'], method: 'WITNESSED' });
  });

  it('reports are identical whether the killer, finder or victim is a Thing', () => {
    const report = (infect: CrewId[]) => {
      const state = scene(['garry', 'fuchs']);
      for (const id of infect) {
        state.crew[id].infected = true;
        state.crew[id].infectedOnTurn = 1;
      }
      perceiveDeath(state, killed("Fuchs's covert attack"));
      return getPlayerView(state).deathReports;
    };
    const human = report([]);
    expect(human[0]!.discovererId).toBe('garry');
    for (const infect of [['garry'], ['fuchs'], ['norris'], ['garry', 'fuchs']] as CrewId[][]) {
      expect(report(infect)).toEqual(human);
    }
  });

  it('blind rebuilds keep the body location but name no witnesses or finder', () => {
    const state = scene(['garry'], 'lab');
    const r = buildDeathReport(state, killed('hypothermia'), true);
    expect(r).toMatchObject({ witnessed: false, witnesses: [], discovererId: null, method: 'ROLL_CALL', cause: null });
    expect(r.location.room).toBe('lab');
  });

  it('over full games: one report per known death, never naming an unseen killer, and saves round-trip', () => {
    let deaths = 0;
    const methods = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
      const state = createGame(seed);
      while (!state.ended) step(state, chooseFairBotAction(getPlayerView(state)));
      const view = getPlayerView(state);
      const known = Object.entries(state.perception.knownDead);
      expect(view.deathReports.map((r) => [r.victimId, r.turn])).toEqual(known);
      for (const r of view.deathReports) {
        deaths++;
        methods.add(r.method);
        expect(r.location.pos).toEqual(state.crew[r.victimId].pos);
        if (!r.witnessed) {
          expect(r.cause).toBeNull();
          expect(r.witnesses).toEqual([]);
          expect(r.message).not.toContain('killed by');
          expect(r.message).not.toMatch(/attack|defense|hypothermia/);
        }
      }
      expect(deserializeState(serializeState(state))).toEqual(state);
    }
    expect(deaths).toBeGreaterThan(0);
    expect(methods.size).toBeGreaterThan(1);
  });

  it('rejects a save whose report claims WITNESSED without a witness', () => {
    const state = scene(['garry']);
    perceiveDeath(state, killed('hypothermia'));
    const env = JSON.parse(serializeState(state));
    env.state.perception.deathReports[0].method = 'WITNESSED';
    expect(() => deserializeState(JSON.stringify(env))).toThrow(/deathReports\[0\]\.method/);
    delete env.state.perception.deathReports;
    expect(() => deserializeState(JSON.stringify(env))).toThrow(/deathReports/);
  });
});
