import { describe, expect, it } from 'vitest';
import { runBotGame, type EndReason } from '../../src/sim';

declare const console: { log(...args: unknown[]): void };

const RUNS = 500;
const MAX_TURNS = 120;

describe('Monte Carlo balance harness (500 seeded bot games)', () => {
  it('completes 500 seeded runs with zero crashes, zero infinite loops, and deterministic replay', () => {
    const causes: Record<EndReason, number> = {
      HUMANS_WIN: 0,
      THINGS_WIN: 0,
      MACREADY_DEAD: 0,
      MACREADY_ASSIMILATED: 0,
      FROZEN_OUTPOST: 0,
      TURN_LIMIT: 0,
    };

    let totalTurns = 0;
    let minTurns = Infinity;
    let maxTurnsSeen = 0;

    for (let seed = 1; seed <= RUNS; seed++) {
      const summary = runBotGame(seed, { maxTurns: MAX_TURNS });
      expect(summary.turns).toBeGreaterThan(0);
      expect(summary.turns).toBeLessThanOrEqual(MAX_TURNS);
      expect(Object.prototype.hasOwnProperty.call(causes, summary.endReason)).toBe(true);

      causes[summary.endReason] += 1;
      totalTurns += summary.turns;
      if (summary.turns < minTurns) minTurns = summary.turns;
      if (summary.turns > maxTurnsSeen) maxTurnsSeen = summary.turns;
    }

    // Verify deterministic replay on fixed seed.
    const replayA = runBotGame(1982, { maxTurns: MAX_TURNS });
    const replayB = runBotGame(1982, { maxTurns: MAX_TURNS });
    expect(replayA).toEqual(replayB);

    const winRate = ((causes.HUMANS_WIN / RUNS) * 100).toFixed(1);
    const avgTurns = (totalTurns / RUNS).toFixed(1);

    const lines = [
      '',
      `=== THE SICK ROSE — MONTE CARLO (${RUNS} SEEDED BOT GAMES) ===`,
      `Human Win Rate : ${winRate}% (${causes.HUMANS_WIN}/${RUNS})`,
      `Average Turns  : ${avgTurns} (min ${minTurns}, max ${maxTurnsSeen})`,
      'Cause of End   :',
      ...Object.entries(causes).map(
        ([reason, count]) =>
          `  - ${reason.padEnd(20)} : ${String(count).padStart(3)} (${((count / RUNS) * 100).toFixed(1)}%)`,
      ),
      '==============================================================',
      '',
    ];
    console.log(lines.join('\n'));
  });
});
