import { describe, expect, it } from 'vitest';
import {
  chooseFairBotStep,
  createGame,
  deserializeState,
  getActiveTriggers,
  getActorOrder,
  getContractEvents,
  getPlayerView,
  runBatch,
  serializeState,
  step,
  type PlayerAction,
  type SimConfig,
  type SimState,
} from '../../src/sim';

const CONFIGS: SimConfig[] = [{}, { adversary: 'adaptive' }];
const SEEDS = [0, 1, 42, 1982, 0xffffffff];

/** Plays one fair-bot game, returning its inputs and the full save after every turn. */
function record(seed: number, config: SimConfig): { inputs: PlayerAction[]; saves: string[] } {
  const s = createGame(seed, config);
  const inputs: PlayerAction[] = [];
  const saves = [serializeState(s)];
  while (!s.ended) {
    const action = chooseFairBotStep(getPlayerView(s), { social: true });
    step(s, action);
    inputs.push(action);
    saves.push(serializeState(s));
  }
  return { inputs, saves };
}

function readContracts(s: SimState): void {
  getContractEvents(s);
  getActiveTriggers(s);
  getActorOrder(s);
}

describe('Deterministic replay', () => {
  for (const config of CONFIGS) {
    it(`${config.adversary ?? 'classic'}: the same seed and inputs give the same save every turn`, () => {
      for (const seed of SEEDS) {
        const { inputs, saves } = record(seed, config);
        const s = createGame(seed, config);
        expect(serializeState(s)).toBe(saves[0]);
        inputs.forEach((action, i) => {
          step(s, action);
          expect(serializeState(s), `seed ${seed} turn ${i + 1}`).toBe(saves[i + 1]);
        });
      }
    });

    it(`${config.adversary ?? 'classic'}: reading contracts and reloading every turn changes nothing`, () => {
      for (const seed of SEEDS) {
        const { inputs, saves } = record(seed, config);
        let s = createGame(seed, config);
        inputs.forEach((action, i) => {
          readContracts(s);
          expect(serializeState(s)).toBe(saves[i]);
          s = deserializeState(serializeState(s));
          step(s, action);
        });
        expect(serializeState(s)).toBe(saves[saves.length - 1]);
      }
    });
  }
});

describe('Termination', () => {
  it('ends by maxTurns even if MacReady does nothing, and then ignores input', () => {
    for (const maxTurns of [1, 5, 40]) {
      for (let seed = 1; seed <= 20; seed++) {
        const s = createGame(seed, { maxTurns });
        let steps = 0;
        while (!s.ended && steps <= maxTurns) {
          step(s, { type: 'WAIT' });
          steps += 1;
        }
        expect(s.ended).toBe(true);
        expect(steps).toBeLessThanOrEqual(maxTurns);
        const final = serializeState(s);
        step(s, { type: 'WAIT' });
        expect(serializeState(s)).toBe(final);
      }
    }
  });
});

describe('Quick Monte Carlo check (500 games)', () => {
  // A fast signal while developing: npx vitest run tests/sim/transfer_replay.test.ts
  // monte_carlo.test.ts stays the authority on balance.
  it('finishes every game with no stalls and a plausible win rate', () => {
    const spec = { bot: { fair: true, social: true, rescue: true }, runs: 250 };
    for (const config of CONFIGS) {
      const r = runBatch({ ...spec, label: config.adversary ?? 'classic', config });
      expect(r.stallSeeds).toEqual([]);
      expect(Object.values(r.causes).reduce((a, b) => a + b, 0)).toBe(250);
      expect(r.winRate).toBeGreaterThan(0.15);
      expect(r.winRate).toBeLessThan(0.4);
    }
  }, 30_000);
});
