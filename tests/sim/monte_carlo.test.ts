import { describe, expect, it } from 'vitest';
import {
  difficultyMatrix,
  formatBalanceTable,
  runBatch,
  runBotGame,
  STANDARD_MATRIX,
  type BatchStats,
  type BotOptions,
} from '../../src/sim';

declare const console: { log(...args: unknown[]): void };

const RUNS = 1000;
// Explicit per-batch budget: one 1,000-game batch can exceed Vitest's 5s default on a
// loaded machine. Applied per test so global test configuration stays untouched.
const BATCH_TIMEOUT_MS = 30_000;

// Balance envelope. Milestone 1 baseline (500 runs) was 25.4% human wins, 29.0 avg turns.
const MIN_WIN_RATE = 0.15;
const MAX_WIN_RATE = 0.4;
const MIN_AVG_TURNS = 15;
const MAX_AVG_TURNS = 50;

/**
 * Pinned human-win counts per 1,000 seeded games. The sim is deterministic, so any
 * change here is a real balance shift: update this table (and NOW.md's baselines)
 * on purpose, in the same PR that causes it.
 */
// Environmental Forensics: physical clues (seeing someone climb out of a vent or stand
// alone over fresh sabotage scores +25 evidence; tracks a statement contradicts score as
// a PHYSICAL contradiction), the fair bot detours to fresh vent/tampering/blood evidence
// before patrolling, and locks a door on an exposed Thing when down to 1 HP. Every mode
// moves by -1 to +9 wins per 1,000 (classic / fair 264 -> 273); baseline, forensics and
// random move through hidden suspicion, the hive's CONTRADICTION count and accusations.
// Previous (Environmental Simulation): baseline 257, forensics 268, fair 264, fair+social
// 259, +rescue 256, +cautious 258, random 98, adaptive fair+social 265, easy 545, hard 113.
const PINNED_WINS: Record<string, number> = {
  'classic / baseline': 261,
  'classic / forensics': 272,
  'classic / fair': 273,
  'classic / fair+social': 262,
  'classic / fair+social+rescue': 256,
  'classic / fair+social+cautious': 260,
  'classic / random': 97,
  'adaptive / baseline': 296,
  'adaptive / fair+social': 266,
  'adaptive / fair+social+rescue': 266,
  'preset easy / fair+social+rescue': 546,
  'preset normal / fair+social+rescue': 256,
  'preset hard / fair+social+rescue': 115,
};

const results: BatchStats[] = [];

function assertBalance(r: BatchStats): void {
  expect(r.stallSeeds).toEqual([]);
  expect(r.causes.TURN_LIMIT).toBe(0);
  expect(r.winRate).toBeGreaterThanOrEqual(MIN_WIN_RATE);
  expect(r.winRate).toBeLessThanOrEqual(MAX_WIN_RATE);
  expect(r.avgTurns).toBeGreaterThanOrEqual(MIN_AVG_TURNS);
  expect(r.avgTurns).toBeLessThanOrEqual(MAX_AVG_TURNS);
  // No single loss mode should dominate the outcome space.
  for (const [reason, count] of Object.entries(r.causes)) {
    if (reason !== 'HUMANS_WIN') expect(count / r.runs).toBeLessThan(0.6);
  }
}

function assertPinned(r: BatchStats): void {
  expect(r.wins, `${r.label}: win count moved; update PINNED_WINS deliberately`).toBe(PINNED_WINS[r.label]);
}

describe(`Monte Carlo balance harness (${RUNS} seeded bot games per mode)`, () => {
  for (const spec of STANDARD_MATRIX) {
    it(`${spec.label}: zero crashes, zero stalls, balance checks, pinned`, () => {
      const r = runBatch({ ...spec, runs: RUNS });
      results.push(r);
      assertPinned(r);
      if (spec.bot?.random) {
        // Skill floor: legal moves picked at random. It never stalls, wins far less
        // than any real strategy, and mostly gets itself tied up by the crew.
        expect(r.stallSeeds).toEqual([]);
        expect(r.winRate).toBeLessThan(0.1);
        expect(r.causes.MACREADY_RESTRAINED).toBeGreaterThan(r.causes.MACREADY_DEAD);
        return;
      }
      assertBalance(r);
      // Every real strategy beats the random floor by a wide margin. (Was 3x before the
      // Environmental Simulation: walls keep the random bot from straying into the cold,
      // raising the floor from 62 to 98 wins, so real bots now sit ~2.6-3x above it.)
      expect(r.wins).toBeGreaterThan(PINNED_WINS['classic / random']! * 2.5);

      if (spec.label === 'adaptive / fair+social') {
        // The pack ambush keeps assimilation a leading way MacReady falls (classic: ~26%).
        expect(r.causes.MACREADY_ASSIMILATED / r.runs).toBeGreaterThan(0.3);
      }
      if (spec.bot?.rescue) {
        // The rescue bot sees the clean helicopter ending; contamination is always a THINGS_WIN.
        expect(r.details.RESCUED).toBeGreaterThan(0);
        expect(r.causes.THINGS_WIN).toBe(r.details.RESCUE_CONTAMINATED);
      } else {
        expect(r.details).toEqual({ RESCUED: 0, RESCUE_CONTAMINATED: 0 });
      }
      if (spec.label === 'classic / fair+social+rescue') {
        expect(r.details.RESCUE_CONTAMINATED).toBeGreaterThan(0);
      }
    }, BATCH_TIMEOUT_MS);
  }

  it('difficulty presets are ordered easy > normal > hard, with no stalls', () => {
    const [easy, normal, hard] = difficultyMatrix(RUNS).map(runBatch);
    results.push(easy!, normal!, hard!);
    for (const r of [easy!, normal!, hard!]) {
      expect(r.stallSeeds).toEqual([]);
      assertPinned(r);
    }
    expect(easy!.winRate).toBeGreaterThan(normal!.winRate);
    expect(normal!.winRate).toBeGreaterThan(hard!.winRate);
    expect(easy!.winRate).toBeLessThan(0.7);
    expect(hard!.winRate).toBeGreaterThan(0.05);
    // Milestone 9: no single loss mode swamps hard mode (assimilation was 49%).
    for (const [reason, count] of Object.entries(hard!.causes)) {
      if (reason !== 'HUMANS_WIN') expect(count / hard!.runs).toBeLessThan(0.45);
    }
    // Normal is the standard classic game under the same bot.
    expect(normal!.wins).toBe(PINNED_WINS['classic / fair+social+rescue']);
  }, 3 * BATCH_TIMEOUT_MS); // three 1,000-game batches

  it('prints the balance table', () => {
    expect(results.length).toBe(STANDARD_MATRIX.length + 3);
    console.log(`\n=== THE SICK ROSE — BALANCE TABLE (${RUNS} seeded games per row) ===\n${formatBalanceTable(results)}\n`);
  });

  it('replays deterministically in every mode', () => {
    const modes: BotOptions[] = [
      {},
      { forensics: true },
      { fair: true },
      { fair: true, social: true },
      { fair: true, social: true, rescue: true },
      { fair: true, social: true, cautious: true },
      { random: true },
    ];
    for (const options of modes) {
      for (const seed of [1, 42, 1982]) {
        expect(runBotGame(seed, {}, options)).toEqual(runBotGame(seed, {}, options));
      }
    }
  });
});
