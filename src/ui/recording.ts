import { createGame, getCrewById, step } from '../sim/engine';
import type { PlayerAction } from '../sim/environment';
import { DIFFICULTY_PRESETS, type DifficultyName } from '../sim/gameloop';
import { tileIndex } from '../sim/map';
import { deserializeState, serializeState } from '../sim/save';
import type { SimState } from '../sim/types';

// Session commands are copies of dispatched options, never instructions from
// a tape. Only a finished watch may open the recorder. A resumed watch starts
// at its original validated load point, including non-preset and legacy saves.
export function reconstructStation(finished: SimState, preset: DifficultyName,
  commands: readonly PlayerAction[], resume?: string) {
  if (finished.ended !== true) return null;
  const { mode } = finished.adversary;
  const cursor = resume === undefined
    ? createGame(finished.seed, { ...DIFFICULTY_PRESETS[preset], adversary: mode })
    : deserializeState(resume);
  const first = cursor.turn;
  if (first + commands.length !== finished.turn) return null;

  function snapshot() {
    const crew = cursor.crewOrder.map(id => {
      const { name, pos, alive, inVent } = getCrewById(cursor, id);
      return { id, name, pos: { ...pos }, alive, inVent };
    });
    return { crew };
  }

  const frames = new Map([[first, snapshot()]]);
  for (const action of commands) {
    step(cursor, action);
    frames.set(cursor.turn, snapshot());
  }
  // Never publish a plausible-looking route for a divergent run. Compare the
  // entire resulting simulation, including its history, without touching it.
  if (!cursor.ended || serializeState(cursor) !== serializeState(finished)) return null;

  const hops = [];
  for (const [turn, frame] of frames) {
    const previous = frames.get(turn - 1);
    if (!previous) continue;
    for (const member of frame.crew) {
      const before = previous.crew.find(c => c.id === member.id);
      // inVent can stay set on a stationary turn. It is a transit only if
      // the simulation actually moved this person to another tile.
      if (before && member.inVent && tileIndex(before.pos) !== tileIndex(member.pos)) {
        hops.push({ turn, id: member.id, name: member.name, from: before.pos, to: member.pos });
      }
    }
  }
  return { first, frames, hops };
}
