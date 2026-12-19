import { describe, expect, it } from 'vitest';
import {
  computeEvidenceScore,
  createGame,
  CREW_IDS,
  deserializeState,
  EVIDENCE_TAMPERING_SCENE,
  EVIDENCE_UNTESTED_BASE,
  getEnvironmentView,
  getPlayerView,
  serializeState,
  step,
  type Coord,
  type DoorAction,
  type SimState,
} from '../../src/sim';

/**
 * Regression: evidence MacReady finds behind a door is remembered, not re-found.
 *
 * Open the Radio Room door -> discover fresh tool marks (and Norris standing over
 * them). Close it -> the evidence stays listed but is no longer visible. Reopen it
 * -> no second discovery, no second physical clue, no extra evidence score. A
 * save/load round trip at any point keeps that memory.
 */

const DOOR = 'radio_s'; // joins Radio (12,4) | corridor (12,5)
const ME: Coord = { x: 12, y: 5 };
const MARKS: Coord = { x: 12, y: 3 }; // inside the Radio Room, two tiles past the door

const open: DoorAction = { type: 'DOOR', doorId: DOOR, op: 'OPEN' };
const close: DoorAction = { type: 'DOOR', doorId: DOOR, op: 'CLOSE' };

/**
 * MacReady in the corridor outside the closed Radio Room door. Norris (a hidden
 * Thing, restrained so he cannot move and the game cannot end) stands alone in the
 * Radio Room over tool marks dated the turn the door will open. Everyone else is dead
 * in the Kennel corner. No prints, no other evidence.
 */
function scene(): { state: SimState; marksId: number } {
  const state = createGame(1982, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = id === 'norris';
    m.infectedOnTurn = m.infected ? 0 : null;
    m.pos = id === 'macready' ? { ...ME } : id === 'norris' ? { ...MARKS } : { x: 1, y: 18 };
    if (id !== 'macready' && id !== 'norris') m.alive = false;
  }
  state.social.restrained.norris = 0;
  const env = state.environment;
  env.footprints = [];
  env.evidence = [];
  env.discovered = [];
  env.events = [];
  env.doors[DOOR] = 'CLOSED';
  const marksId = env.nextEvidenceId++;
  env.evidence.push({
    id: marksId,
    kind: 'TAMPERING',
    x: MARKS.x,
    y: MARKS.y,
    turn: state.turn + 1,
    expiresTurn: null,
    detail: 'Fresh tool marks and torn wiring in Radio Room.',
  });
  return { state, marksId };
}

function foundEvents(state: SimState, id: number): number {
  return state.environment.events.filter((e) => e.kind === 'EVIDENCE_FOUND' && e.evidenceId === id).length;
}

function norrisInSight(state: SimState): boolean {
  return getPlayerView(state).crew.find((c) => c.id === 'norris')!.inSight;
}

/** Everything about the remembered evidence and what it is worth, in one comparable shape. */
function memory(state: SimState) {
  return {
    discovered: [...state.environment.discovered],
    envEvidence: getEnvironmentView(state).evidence,
    viewEvidence: getPlayerView(state).evidence,
    physical: state.forensics.physical.map((c) => ({ ...c })),
    score: computeEvidenceScore(state, 'norris'),
  };
}

describe('Evidence memory behind doors', () => {
  it('open -> discover; close -> remembered not visible; reopen -> no duplicate; save/load keeps it', () => {
    const { state, marksId } = scene();
    const baseScore = computeEvidenceScore(state, 'norris');
    expect(baseScore).toBe(EVIDENCE_UNTESTED_BASE);

    // Closed door: nothing known, nothing seen.
    expect(getEnvironmentView(state).evidence).toEqual([]);
    expect(norrisInSight(state)).toBe(false);

    // 1. Open the door: the tool marks are discovered once, Norris is tied to them.
    step(state, open);
    expect(state.environment.doors[DOOR]).toBe('OPEN');
    expect(state.crew.macready.alive).toBe(true);
    expect(state.ended).toBe(false);
    expect(state.environment.discovered).toEqual([marksId]);
    expect(foundEvents(state, marksId)).toBe(1);
    expect(getEnvironmentView(state).evidence).toEqual([
      expect.objectContaining({ id: marksId, kind: 'TAMPERING', x: MARKS.x, y: MARKS.y, visibleNow: true }),
    ]);
    expect(getPlayerView(state).evidence).toEqual(getEnvironmentView(state).evidence);
    expect(norrisInSight(state)).toBe(true);
    expect(state.forensics.physical).toEqual([
      expect.objectContaining({ crewId: 'norris', kind: 'TAMPERING_SCENE', evidenceId: marksId }),
    ]);
    const scored = computeEvidenceScore(state, 'norris');
    expect(scored).toBe(baseScore + EVIDENCE_TAMPERING_SCENE);

    // 2. Close it: still remembered, no longer visible, nothing new found or scored.
    step(state, close);
    expect(state.environment.doors[DOOR]).toBe('CLOSED');
    expect(state.environment.discovered).toEqual([marksId]);
    expect(foundEvents(state, marksId)).toBe(1);
    expect(getEnvironmentView(state).evidence).toEqual([
      expect.objectContaining({ id: marksId, visibleNow: false }),
    ]);
    expect(getPlayerView(state).evidence).toEqual(getEnvironmentView(state).evidence);
    expect(norrisInSight(state)).toBe(false);
    expect(state.forensics.physical).toHaveLength(1);
    expect(computeEvidenceScore(state, 'norris')).toBe(scored);

    // 3. Save and load while the evidence is remembered but out of sight.
    const closedMemory = memory(state);
    const loaded = deserializeState(serializeState(state));
    expect(memory(loaded)).toEqual(closedMemory);
    expect(serializeState(loaded)).toBe(serializeState(state));

    // 4. Reopen, on both the live game and the loaded one: visible again, never found twice.
    for (const game of [state, loaded]) {
      step(game, open);
      expect(game.environment.doors[DOOR]).toBe('OPEN');
      expect(game.environment.discovered).toEqual([marksId]);
      expect(foundEvents(game, marksId)).toBe(1);
      expect(getEnvironmentView(game).evidence).toEqual([
        expect.objectContaining({ id: marksId, visibleNow: true }),
      ]);
      expect(norrisInSight(game)).toBe(true);
      expect(game.forensics.physical).toHaveLength(1);
      expect(computeEvidenceScore(game, 'norris')).toBe(scored);
    }
    // The loaded game plays on exactly like the one that never left memory.
    expect(serializeState(loaded)).toBe(serializeState(state));

    // 5. Save and load once more with the door open: the same single memory comes back.
    const reloaded = deserializeState(serializeState(state));
    expect(memory(reloaded)).toEqual(memory(state));
    expect(reloaded.environment.discovered).toEqual([marksId]);
    expect(computeEvidenceScore(reloaded, 'norris')).toBe(scored);
  });
});
