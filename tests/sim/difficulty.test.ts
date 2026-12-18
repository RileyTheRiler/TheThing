import { describe, expect, it } from 'vitest';
import {
  createGame,
  CREW_IDS,
  DIFFICULTY_NAMES,
  DIFFICULTY_PRESETS,
  runBotGame,
  type BotOptions,
  type DifficultyName,
  type EndReason,
} from '../../src/sim';

declare const console: { log(...args: unknown[]): void };

/**
 * Milestone 7 — difficulty presets, each run as its own 1,000-game seeded Monte Carlo
 * mode with the fair (PlayerView-only) social rescue bot.
 */

const RUNS = 1000;
const BOT: BotOptions = { fair: true, social: true, rescue: true };

interface PresetResult {
  wins: number;
  causes: Partial<Record<EndReason, number>>;
  rescued: number;
  contaminated: number;
  avgTurns: number;
  maxTurns: number;
}

function runPreset(name: DifficultyName): PresetResult {
  const preset = DIFFICULTY_PRESETS[name];
  const causes: Partial<Record<EndReason, number>> = {};
  let rescued = 0;
  let contaminated = 0;
  let total = 0;
  let longest = 0;
  for (let seed = 1; seed <= RUNS; seed++) {
    // runBotGame throws on a stalled game; any throw fails the test (zero crashes).
    const r = runBotGame(seed, preset, BOT);
    expect(r.turns).toBeGreaterThan(0);
    expect(r.turns).toBeLessThanOrEqual(preset.maxTurns!);
    causes[r.endReason] = (causes[r.endReason] ?? 0) + 1;
    if (r.endDetail === 'RESCUED') rescued += 1;
    if (r.endDetail === 'RESCUE_CONTAMINATED') contaminated += 1;
    total += r.turns;
    longest = Math.max(longest, r.turns);
  }
  const result = { wins: causes.HUMANS_WIN ?? 0, causes, rescued, contaminated, avgTurns: total / RUNS, maxTurns: longest };
  console.log(
    [
      '',
      `=== THE SICK ROSE — DIFFICULTY ${name.toUpperCase()} (${RUNS} SEEDED GAMES, FAIR + SOCIAL + RESCUE) ===`,
      `Human Win Rate : ${((result.wins / RUNS) * 100).toFixed(1)}% (${result.wins}/${RUNS})`,
      `Average Turns  : ${result.avgTurns.toFixed(1)} (max ${result.maxTurns})`,
      `Cause of End   : ${JSON.stringify(causes)}`,
      `Helicopter     : RESCUED ${rescued}, RESCUE_CONTAMINATED ${contaminated}`,
    ].join('\n'),
  );
  return result;
}

describe(`Difficulty presets (${RUNS} seeded games per preset)`, () => {
  const results = {} as Record<DifficultyName, PresetResult>;

  for (const name of ['easy', 'normal', 'hard'] as const) {
    it(`${name}: zero crashes, zero TURN_LIMIT stalls`, () => {
      results[name] = runPreset(name);
      expect(results[name].causes.TURN_LIMIT ?? 0).toBe(0);
      // Every preset is winnable and losable.
      expect(results[name].wins).toBeGreaterThan(0);
      expect(results[name].wins).toBeLessThan(RUNS);
    });
  }

  it('win rates order easy > normal > hard', () => {
    expect(results.easy.wins).toBeGreaterThan(results.normal.wins);
    expect(results.normal.wins).toBeGreaterThan(results.hard.wins);
  });

  it('presets are frozen, named, and set infection count, adversary and watch length', () => {
    expect(DIFFICULTY_NAMES).toEqual(['easy', 'normal', 'hard']);
    expect(Object.isFrozen(DIFFICULTY_PRESETS)).toBe(true);
    for (const name of DIFFICULTY_NAMES) {
      expect(Object.isFrozen(DIFFICULTY_PRESETS[name])).toBe(true);
      const preset = DIFFICULTY_PRESETS[name];
      const game = createGame(9, preset);
      expect(CREW_IDS.filter((id) => game.crew[id].infected)).toHaveLength(preset.initialInfectedCount!);
      expect(game.adversary.mode).toBe(preset.adversary);
      expect(game.maxTurns).toBe(preset.maxTurns);
    }
  });

  it('replays every preset deterministically', () => {
    for (const name of DIFFICULTY_NAMES) {
      for (const seed of [1, 42, 1982]) {
        expect(runBotGame(seed, DIFFICULTY_PRESETS[name], BOT)).toEqual(runBotGame(seed, DIFFICULTY_PRESETS[name], BOT));
      }
    }
  });
});
