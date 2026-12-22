import { describe, expect, it } from 'vitest';
import {
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  getPlayerView,
  getRoomCenter,
  HYPOTHERMIA_INTERVAL,
  step,
  type CrewId,
  type SimState,
} from '../../src/sim';

/**
 * Milestone 10 — hypothermia warnings. Nobody freezes to death unwarned: the turn
 * before a strike that would kill someone, they are warned; a lethal strike on
 * someone not yet warned becomes a warning instead. Warnings go by HP only.
 */

/** A dead-cold station (generator wrecked) about to reach `turn` on the next step. */
function frozen(turn: number): SimState {
  const state = createGame(77, { maxTurns: 500 });
  for (const id of CREW_IDS) state.crew[id].infected = false;
  // One Thing, tied up out of the way, so the game does not end at once.
  state.crew.fuchs.infected = true;
  state.crew.fuchs.infectedOnTurn = 0;
  state.crew.fuchs.pos = getRoomCenter('kennel');
  state.social.restrained.fuchs = 0;
  state.turn = turn - 1;
  state.stationTemp = -40;
  state.powerOn = false;
  state.generatorDamaged = true;
  state.station.fuel = 0; // even a repaired generator stays dead
  state.crew.macready.pos = getRoomCenter('rec_room');
  return state;
}

const warnings = (state: SimState, id: CrewId) =>
  state.events.filter((e) => e.type === 'THERMAL' && e.targetId === id);

describe('Hypothermia warnings', () => {
  it('warns MacReady the turn before a strike that would kill him, then the strike lands', () => {
    const state = frozen(3);
    state.crew.macready.hp = 1;
    step(state, { type: 'WAIT' });
    expect(state.crew.macready.alive).toBe(true);
    expect(warnings(state, 'macready').map((e) => e.turn)).toEqual([3]);
    const view = getPlayerView(state);
    expect(view.log.some((l) => l.type === 'THERMAL' && l.subjectId === 'macready' && l.message.includes('HYPOTHERMIA WARNING'))).toBe(true);
    expect(view.hypothermia).toEqual({ active: true, nextStrikeTurn: 4, lethalForPlayer: true });

    step(state, { type: 'WAIT' });
    expect(state.crew.macready.alive).toBe(false);
    expect(state.endReason).toBe('MACREADY_DEAD');
    expect(state.events.some((e) => e.type === 'DEATH' && e.targetId === 'macready' && e.message.includes('hypothermia'))).toBe(true);
  });

  it('a lethal strike on someone never warned becomes a warning instead', () => {
    const state = frozen(HYPOTHERMIA_INTERVAL);
    state.crew.macready.hp = 1;
    step(state, { type: 'WAIT' });
    expect(state.crew.macready.alive).toBe(true);
    expect(warnings(state, 'macready').map((e) => e.turn)).toEqual([4]);
    for (let t = 5; t < 8; t++) {
      step(state, { type: 'WAIT' });
      expect(state.crew.macready.alive).toBe(true);
    }
    step(state, { type: 'WAIT' }); // turn 8: warned on 7
    expect(state.crew.macready.alive).toBe(false);
  });

  it('non-lethal strikes need no warning and still land', () => {
    const state = frozen(HYPOTHERMIA_INTERVAL);
    state.crew.macready.hp = 3;
    step(state, { type: 'WAIT' });
    expect(state.crew.macready.hp).toBe(2);
    expect(warnings(state, 'macready')).toEqual([]);
  });

  it('announces the onset of hypothermia once, when the station crosses the line', () => {
    const state = frozen(2);
    state.stationTemp = -29;
    step(state, { type: 'WAIT' });
    const onset = state.events.filter((e) => e.message.startsWith('HYPOTHERMIA RISK'));
    expect(onset).toHaveLength(1);
    step(state, { type: 'WAIT' });
    expect(state.events.filter((e) => e.message.startsWith('HYPOTHERMIA RISK'))).toHaveLength(1);
    expect(getPlayerView(state).log.some((l) => l.message.startsWith('HYPOTHERMIA RISK'))).toBe(true);
  });

  it('warns by HP alone: a Thing at 1 HP is warned exactly like a human (and simply survives)', () => {
    const run = (infected: boolean) => {
      const state = frozen(3);
      state.crew.norris.hp = 1;
      state.crew.norris.pos = { x: 2, y: 17 };
      state.crew.norris.infected = infected;
      state.crew.norris.infectedOnTurn = infected ? 0 : null;
      step(state, { type: 'WAIT' });
      return warnings(state, 'norris');
    };
    expect(run(true)).toEqual(run(false));
    expect(run(true)).toHaveLength(1);
  });

  it('MacReady only hears warnings about crew he can see', () => {
    const state = frozen(3);
    state.crew.norris.hp = 1;
    state.crew.norris.pos = { x: 2, y: 17 };
    step(state, { type: 'WAIT' });
    expect(warnings(state, 'norris')).toHaveLength(1);
    expect(getPlayerView(state).log.some((l) => l.subjectId === 'norris' && l.type === 'THERMAL')).toBe(false);
  });

  it('is inactive above the line', () => {
    const state = createGame(5);
    expect(getPlayerView(state).hypothermia).toEqual({ active: false, nextStrikeTurn: null, lethalForPlayer: false });
  });

  it('over 300 bot games, every hypothermia death was warned within the previous strike interval', () => {
    let coldDeaths = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const state = createGame(seed);
      while (!state.ended) step(state, chooseFairBotAction(getPlayerView(state), { social: true, rescue: true }));
      for (const d of state.events) {
        if (d.type !== 'DEATH' || !d.message.includes('hypothermia')) continue;
        coldDeaths++;
        const warned = state.events.some(
          (w) => w.type === 'THERMAL' && w.targetId === d.targetId && w.turn < d.turn && w.turn >= d.turn - HYPOTHERMIA_INTERVAL,
        );
        expect(warned, `seed ${seed}: ${d.message} on turn ${d.turn}`).toBe(true);
      }
    }
    expect(coldDeaths).toBeGreaterThan(0);
  });
});
