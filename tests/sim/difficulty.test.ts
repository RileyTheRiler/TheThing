import { describe, expect, it } from 'vitest';
import { createGame, CREW_IDS, DIFFICULTY_NAMES, DIFFICULTY_PRESETS } from '../../src/sim';

// The 1,000-game preset sweep lives in monte_carlo.test.ts (M8 harness); this covers the preset table itself.
describe('Difficulty presets', () => {
  it('are frozen, named, and set infection count, adversary and watch length', () => {
    expect(DIFFICULTY_NAMES).toEqual(['easy', 'normal', 'hard']);
    expect(Object.keys(DIFFICULTY_PRESETS)).toEqual([...DIFFICULTY_NAMES]);
    expect(Object.isFrozen(DIFFICULTY_PRESETS)).toBe(true);
    for (const name of DIFFICULTY_NAMES) {
      const preset = DIFFICULTY_PRESETS[name];
      expect(Object.isFrozen(preset)).toBe(true);
      expect(() => {
        (preset as { maxTurns?: number }).maxTurns = 1;
      }).toThrow(TypeError);
      const game = createGame(9, preset);
      expect(CREW_IDS.filter((id) => game.crew[id].infected)).toHaveLength(preset.initialInfectedCount!);
      expect(game.adversary.mode).toBe(preset.adversary);
      expect(game.maxTurns).toBe(preset.maxTurns);
    }
  });
});
