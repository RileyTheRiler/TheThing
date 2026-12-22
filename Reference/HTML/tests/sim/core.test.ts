import { describe, expect, it } from 'vitest';
import {
  computeThermalDecay,
  createGame,
  CREW_IDS,
  getRoomIdAt,
  getVentAt,
  MAP_HEIGHT,
  MAP_WIDTH,
  resolve2d6,
  ROOMS,
  SeededRng,
  step,
  VENT_BY_ID,
  VENTS,
  WIRE_READY_TEMP,
} from '../../src/sim';

describe('Outpost 31 map, vents & thermal decay', () => {
  it('defines a 20x20 grid with 10 named rooms and 12 connected vents', () => {
    expect(MAP_WIDTH).toBe(20);
    expect(MAP_HEIGHT).toBe(20);
    expect(ROOMS).toHaveLength(10);
    expect(VENTS).toHaveLength(12);

    expect(getRoomIdAt({ x: 7, y: 7 })).toBe('rec_room');
    expect(getRoomIdAt({ x: 17, y: 17 })).toBe('generator');
    expect(getRoomIdAt({ x: 2, y: 2 })).toBe('infirmary');

    for (const vent of VENTS) {
      expect(getVentAt(vent.coord)?.id).toBe(vent.id);
      expect(vent.neighbors.length).toBeGreaterThanOrEqual(2);
      for (const nId of vent.neighbors) {
        expect(VENT_BY_ID[nId]?.neighbors).toContain(vent.id);
      }
    }
  });

  it('decays station temperature when power is off and stabilizes when power is on', () => {
    expect(computeThermalDecay(12, true, false, -40)).toBe(11.5);
    expect(computeThermalDecay(0, true, false, -40)).toBe(2);
    expect(computeThermalDecay(12, false, false, -40)).toBe(10);
    expect(computeThermalDecay(12, false, true, -40)).toBe(9);
  });
});

describe('Crew & deterministic 2d6 resolution', () => {
  it('initializes the canonical 8-person crew deterministically', () => {
    expect(CREW_IDS).toEqual([
      'macready',
      'childs',
      'blair',
      'garry',
      'copper',
      'palmer',
      'norris',
      'fuchs',
    ]);

    const a = createGame(1982);
    const b = createGame(1982);
    expect(a.crew).toEqual(b.crew);
    expect(a.crew.macready.infected).toBe(false);

    const infectedCount = CREW_IDS.filter((id) => a.crew[id].infected).length;
    expect(infectedCount).toBe(2);
  });

  it('produces identical 2d6 sequences for the same seed', () => {
    const r1 = new SeededRng(42);
    const r2 = new SeededRng(42);
    const seq1 = Array.from({ length: 20 }, () => resolve2d6(r1, 1, 9));
    const seq2 = Array.from({ length: 20 }, () => resolve2d6(r2, 1, 9));
    expect(seq1).toEqual(seq2);
    for (const res of seq1) {
      expect(res.dice[0]).toBeGreaterThanOrEqual(1);
      expect(res.dice[0]).toBeLessThanOrEqual(6);
      expect(res.dice[1]).toBeGreaterThanOrEqual(1);
      expect(res.dice[1]).toBeLessThanOrEqual(6);
      expect(res.total).toBe(res.dice[0] + res.dice[1] + 1);
    }
  });
});

describe('Movement & copper-wire blood test', () => {
  it('moves MacReady within 20x20 bounds', () => {
    const state = createGame(7);
    const start = { ...state.crew.macready.pos };
    step(state, { type: 'MOVE', dir: 'N' });
    expect(state.crew.macready.pos).toEqual({ x: start.x, y: start.y - 1 });
  });

  it('heats wire to ready threshold and exposes an infected crew member', () => {
    const state = createGame(101);
    // Place Garry right next to MacReady and guarantee Garry is infected.
    state.crew.garry.pos = { ...state.crew.macready.pos };
    state.crew.garry.infected = true;
    state.crew.garry.exposed = false;
    // Keep other crew away so test completes cleanly.
    for (const id of CREW_IDS) {
      if (id !== 'macready' && id !== 'garry') {
        state.crew[id].pos = { x: 17, y: 17 };
      }
    }

    step(state, { type: 'BLOOD_TEST_START', targetId: 'garry' });
    expect(state.bloodTest.phase).toBe('HEATING');

    let guard = 0;
    while (state.bloodTest.phase !== 'READY' && guard < 10) {
      step(state, { type: 'BLOOD_TEST_HEAT' });
      guard += 1;
    }
    expect(state.bloodTest.phase).toBe('READY');
    expect(state.bloodTest.wireTemp).toBeGreaterThanOrEqual(WIRE_READY_TEMP);

    step(state, { type: 'BLOOD_TEST_APPLY' });
    expect(state.crew.garry.exposed).toBe(true);
    expect(state.bloodTest.phase).toBe('IDLE');
  });

  it('clears a human crew member on negative blood test', () => {
    const state = createGame(202);
    state.crew.garry.pos = { ...state.crew.macready.pos };
    state.crew.garry.infected = false;
    state.crew.garry.testedHuman = false;

    step(state, { type: 'BLOOD_TEST_START', targetId: 'garry' });
    let guard = 0;
    while (state.bloodTest.phase !== 'READY' && guard < 10) {
      step(state, { type: 'BLOOD_TEST_HEAT' });
      guard += 1;
    }
    step(state, { type: 'BLOOD_TEST_APPLY' });

    expect(state.crew.garry.exposed).toBe(false);
    expect(state.crew.garry.testedHuman).toBe(true);
  });
});
