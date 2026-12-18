import { describe, expect, it } from 'vitest';
import { runBotGame, type BotOptions, type EndDetail, type EndReason, type SimConfig } from '../../src/sim';

declare const console: { log(...args: unknown[]): void };

const RUNS = 1000;
const MAX_TURNS = 120;

// Balance envelope. Milestone 1 baseline (500 runs) was 25.4% human wins, 29.0 avg turns.
const MIN_WIN_RATE = 0.15;
const MAX_WIN_RATE = 0.4;
const MIN_AVG_TURNS = 15;
const MAX_AVG_TURNS = 50;

interface BatchResult {
  causes: Record<EndReason, number>;
  details: Record<EndDetail, number>;
  winRate: number;
  avgTurns: number;
  minTurns: number;
  maxTurns: number;
}

function runBatch(options: BotOptions, config: SimConfig = {}): BatchResult {
  const causes: Record<EndReason, number> = {
    HUMANS_WIN: 0,
    THINGS_WIN: 0,
    MACREADY_DEAD: 0,
    MACREADY_ASSIMILATED: 0,
    FROZEN_OUTPOST: 0,
    MACREADY_RESTRAINED: 0,
    TURN_LIMIT: 0,
  };
  const details: Record<EndDetail, number> = { RESCUED: 0, RESCUE_CONTAMINATED: 0 };
  let totalTurns = 0;
  let minTurns = Infinity;
  let maxTurns = 0;

  for (let seed = 1; seed <= RUNS; seed++) {
    // runBotGame throws on an infinite loop; any throw fails the test (zero crashes).
    const summary = runBotGame(seed, { maxTurns: MAX_TURNS, ...config }, options);
    expect(summary.turns).toBeGreaterThan(0);
    expect(summary.turns).toBeLessThanOrEqual(MAX_TURNS);
    expect(Object.prototype.hasOwnProperty.call(causes, summary.endReason)).toBe(true);

    causes[summary.endReason] += 1;
    if (summary.endDetail) details[summary.endDetail] += 1;
    totalTurns += summary.turns;
    minTurns = Math.min(minTurns, summary.turns);
    maxTurns = Math.max(maxTurns, summary.turns);
  }

  return { causes, details, winRate: causes.HUMANS_WIN / RUNS, avgTurns: totalTurns / RUNS, minTurns, maxTurns };
}

function report(label: string, r: BatchResult): void {
  const lines = [
    '',
    `=== THE SICK ROSE — MONTE CARLO (${RUNS} SEEDED BOT GAMES, ${label}) ===`,
    `Human Win Rate : ${(r.winRate * 100).toFixed(1)}% (${r.causes.HUMANS_WIN}/${RUNS})`,
    `Average Turns  : ${r.avgTurns.toFixed(1)} (min ${r.minTurns}, max ${r.maxTurns})`,
    'Cause of End   :',
    ...Object.entries(r.causes).map(
      ([reason, count]) =>
        `  - ${reason.padEnd(20)} : ${String(count).padStart(4)} (${((count / RUNS) * 100).toFixed(1)}%)`,
    ),
    `Helicopter     : RESCUED ${r.details.RESCUED}, RESCUE_CONTAMINATED ${r.details.RESCUE_CONTAMINATED}`,
    '',
  ];
  console.log(lines.join('\n'));
}

function assertBalance(r: BatchResult): void {
  expect(r.causes.TURN_LIMIT).toBe(0);
  expect(r.winRate).toBeGreaterThanOrEqual(MIN_WIN_RATE);
  expect(r.winRate).toBeLessThanOrEqual(MAX_WIN_RATE);
  expect(r.avgTurns).toBeGreaterThanOrEqual(MIN_AVG_TURNS);
  expect(r.avgTurns).toBeLessThanOrEqual(MAX_AVG_TURNS);
  // No single loss mode should dominate the outcome space.
  for (const [reason, count] of Object.entries(r.causes)) {
    if (reason !== 'HUMANS_WIN') expect(count / RUNS).toBeLessThan(0.6);
  }
}

describe(`Monte Carlo balance harness (${RUNS} seeded bot games per mode)`, () => {
  it('baseline bot: zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({});
    report('BASELINE', r);
    assertBalance(r);
  });

  it('forensics bot: zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({ forensics: true });
    report('FORENSICS', r);
    assertBalance(r);
  });

  it('fair bot (PlayerView only, no ground truth): zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({ fair: true });
    report('FAIR / PLAYER VIEW', r);
    assertBalance(r);
  });

  it('social fair bot (PlayerView + ACCUSE/RELEASE): zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({ fair: true, social: true });
    report('FAIR + SOCIAL', r);
    assertBalance(r);
  });

  it('adaptive Things vs baseline bot: zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({}, { adversary: 'adaptive' });
    report('ADAPTIVE THINGS / BASELINE', r);
    assertBalance(r);
  });

  it('adaptive Things vs fair + social bot: zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({ fair: true, social: true }, { adversary: 'adaptive' });
    report('ADAPTIVE THINGS / FAIR + SOCIAL', r);
    assertBalance(r);
    // The pack ambush makes assimilation, not combat, the leading way MacReady falls.
    expect(r.causes.MACREADY_ASSIMILATED).toBeGreaterThan(r.causes.MACREADY_DEAD);
  });

  it('rescue-calling fair + social bot: zero crashes, zero TURN_LIMIT stalls, win rate within bounds', () => {
    const r = runBatch({ fair: true, social: true, rescue: true });
    report('FAIR + SOCIAL + RESCUE', r);
    assertBalance(r);
    // Both helicopter endings occur: everything tied up, and a Thing still loose.
    expect(r.details.RESCUED).toBeGreaterThan(0);
    expect(r.details.RESCUE_CONTAMINATED).toBeGreaterThan(0);
    expect(r.causes.THINGS_WIN).toBe(r.details.RESCUE_CONTAMINATED);
  });

  it('rescue-calling fair + social bot vs adaptive Things: zero stalls, win rate within bounds', () => {
    const r = runBatch({ fair: true, social: true, rescue: true }, { adversary: 'adaptive' });
    report('ADAPTIVE / FAIR + SOCIAL + RESCUE', r);
    assertBalance(r);
    expect(r.details.RESCUED).toBeGreaterThan(0);
  });

  it('replays deterministically in every mode', () => {
    for (const options of [{}, { forensics: true }, { fair: true }, { fair: true, social: true }, { fair: true, social: true, rescue: true }] as BotOptions[]) {
      for (const seed of [1, 42, 1982]) {
        expect(runBotGame(seed, { maxTurns: MAX_TURNS }, options)).toEqual(
          runBotGame(seed, { maxTurns: MAX_TURNS }, options),
        );
      }
    }
  });
});
