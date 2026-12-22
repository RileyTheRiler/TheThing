import { describe, expect, it } from 'vitest';
import { formatBalanceTable, runBatch, runBotGame, runMatrix, STANDARD_MATRIX, difficultyMatrix } from '../../src/sim';

describe('Balance harness', () => {
  it('summarises a batch consistently with the individual games', () => {
    const r = runBatch({ label: 'probe', runs: 40, firstSeed: 7 });
    const games = Array.from({ length: 40 }, (_, i) => runBotGame(7 + i));
    expect(r.runs).toBe(40);
    expect(Object.values(r.causes).reduce((a, b) => a + b, 0)).toBe(40);
    expect(r.wins).toBe(games.filter((g) => g.endReason === 'HUMANS_WIN').length);
    expect(r.avgTurns).toBeCloseTo(games.reduce((s, g) => s + g.turns, 0) / 40);
    const turns = games.map((g) => g.turns).sort((a, b) => a - b);
    expect(r.minTurns).toBe(turns[0]);
    expect(r.maxTurns).toBe(turns[39]);
    expect(r.p50Turns).toBe(turns[19]);
    expect(r.p90Turns).toBe(turns[35]);
    expect(r.minTurns).toBeLessThanOrEqual(r.p50Turns);
    expect(r.p50Turns).toBeLessThanOrEqual(r.p90Turns);
    expect(r.p90Turns).toBeLessThanOrEqual(r.maxTurns);
  });

  it('is deterministic and records stalled seeds', () => {
    expect(runBatch({ label: 'a', runs: 25 })).toEqual(runBatch({ label: 'a', runs: 25 }));
    // A 3-turn watch cannot resolve: every survivor of turn 3 is a TURN_LIMIT stall.
    const short = runBatch({ label: 'short', runs: 20, config: { maxTurns: 3 } });
    expect(short.stallSeeds.length).toBe(short.causes.TURN_LIMIT);
    expect(short.stallSeeds.length).toBeGreaterThan(0);
  });

  it('covers every tracked mode and preset, and formats one row per batch', () => {
    expect(new Set(STANDARD_MATRIX.map((s) => s.label)).size).toBe(STANDARD_MATRIX.length);
    expect(difficultyMatrix(5).map((s) => s.label)).toEqual([
      'preset easy / fair+social+rescue',
      'preset normal / fair+social+rescue',
      'preset hard / fair+social+rescue',
    ]);
    const rows = runMatrix(difficultyMatrix(5));
    const table = formatBalanceTable(rows).split('\n');
    expect(table).toHaveLength(4);
    expect(table[1]).toContain('preset easy');
  });
});
