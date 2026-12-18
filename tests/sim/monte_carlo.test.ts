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
const PINNED_WINS: Record<string, number> = {
  'classic / baseline': 258,
  'classic / forensics': 224,
  'classic / fair': 227,
  'classic / fair+social': 235,
  'classic / fair+social+rescue': 232,
  'adaptive / baseline': 273,
  'adaptive / fair+social': 251,
  'adaptive / fair+social+rescue': 248,
  'preset easy / fair+social+rescue': 545,
  'preset normal / fair+social+rescue': 232,
  'preset hard / fair+social+rescue': 107,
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
    it(`${spec.label}: zero crashes, zero stalls, within the envelope, pinned`, () => {
      const r = runBatch({ ...spec, runs: RUNS });
      results.push(r);
      assertBalance(r);
      assertPinned(r);

      if (spec.label === 'adaptive / fair+social') {
        // The pack ambush makes assimilation, not combat, the leading way MacReady falls.
        expect(r.causes.MACREADY_ASSIMILATED).toBeGreaterThan(r.causes.MACREADY_DEAD);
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
    });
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
    // Normal is the standard classic game under the same bot.
    expect(normal!.wins).toBe(PINNED_WINS['classic / fair+social+rescue']);
  });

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
    ];
    for (const options of modes) {
      for (const seed of [1, 42, 1982]) {
        expect(runBotGame(seed, {}, options)).toEqual(runBotGame(seed, {}, options));
      }
    }
  });
});
