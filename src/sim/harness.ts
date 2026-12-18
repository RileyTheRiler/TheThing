import { runBotGame, type BotOptions } from './bot';
import { DIFFICULTY_PRESETS, type DifficultyName, type EndDetail } from './gameloop';
import type { EndReason, SimConfig } from './types';

/**
 * Milestone 8: reusable, headless Monte Carlo harness.
 *
 * Runs seeded bot games in bulk and summarises them. Everything here is pure and
 * deterministic: the same batch spec always returns the same stats, so results can
 * be pinned in tests and diffed across branches to make balance drift deliberate.
 */

export const END_REASONS: readonly EndReason[] = [
  'HUMANS_WIN',
  'THINGS_WIN',
  'MACREADY_DEAD',
  'MACREADY_ASSIMILATED',
  'FROZEN_OUTPOST',
  'MACREADY_RESTRAINED',
  'TURN_LIMIT',
];

export interface BatchSpec {
  /** Short label for reports. */
  label: string;
  config?: SimConfig;
  bot?: BotOptions;
  /** Seeds 1..runs (default 1000). */
  runs?: number;
  /** First seed (default 1). */
  firstSeed?: number;
}

export interface BatchStats {
  label: string;
  runs: number;
  wins: number;
  winRate: number;
  causes: Record<EndReason, number>;
  details: Record<EndDetail, number>;
  avgTurns: number;
  minTurns: number;
  maxTurns: number;
  /** Median and 90th-percentile game length (nearest-rank). */
  p50Turns: number;
  p90Turns: number;
  /** Average turns of won games only (0 when there are none). */
  avgWinTurns: number;
  /** Seeds that hit TURN_LIMIT: games that never resolved. */
  stallSeeds: number[];
}

function percentile(sorted: readonly number[], p: number): number {
  if (sorted.length === 0) return 0;
  const rank = Math.max(1, Math.ceil((p / 100) * sorted.length));
  return sorted[rank - 1]!;
}

/** Run one batch of seeded bot games and summarise it. Throws if any game loops. */
export function runBatch(spec: BatchSpec): BatchStats {
  const runs = spec.runs ?? 1000;
  const first = spec.firstSeed ?? 1;
  const causes = Object.fromEntries(END_REASONS.map((r) => [r, 0])) as Record<EndReason, number>;
  const details: Record<EndDetail, number> = { RESCUED: 0, RESCUE_CONTAMINATED: 0 };
  const turns: number[] = [];
  const stallSeeds: number[] = [];
  let winTurns = 0;

  for (let seed = first; seed < first + runs; seed++) {
    const summary = runBotGame(seed, spec.config ?? {}, spec.bot ?? {});
    causes[summary.endReason] += 1;
    if (summary.endDetail) details[summary.endDetail] += 1;
    if (summary.endReason === 'TURN_LIMIT') stallSeeds.push(seed);
    if (summary.endReason === 'HUMANS_WIN') winTurns += summary.turns;
    turns.push(summary.turns);
  }

  const sorted = [...turns].sort((a, b) => a - b);
  const total = turns.reduce((s, t) => s + t, 0);
  return {
    label: spec.label,
    runs,
    wins: causes.HUMANS_WIN,
    winRate: runs === 0 ? 0 : causes.HUMANS_WIN / runs,
    causes,
    details,
    avgTurns: runs === 0 ? 0 : total / runs,
    minTurns: sorted[0] ?? 0,
    maxTurns: sorted[sorted.length - 1] ?? 0,
    p50Turns: percentile(sorted, 50),
    p90Turns: percentile(sorted, 90),
    avgWinTurns: causes.HUMANS_WIN === 0 ? 0 : winTurns / causes.HUMANS_WIN,
    stallSeeds,
  };
}

export function runMatrix(specs: readonly BatchSpec[]): BatchStats[] {
  return specs.map(runBatch);
}

/** The bot/adversary combinations the balance suite tracks. */
export const STANDARD_MATRIX: readonly BatchSpec[] = [
  { label: 'classic / baseline' },
  { label: 'classic / forensics', bot: { forensics: true } },
  { label: 'classic / fair', bot: { fair: true } },
  { label: 'classic / fair+social', bot: { fair: true, social: true } },
  { label: 'classic / fair+social+rescue', bot: { fair: true, social: true, rescue: true } },
  { label: 'classic / fair+social+cautious', bot: { fair: true, social: true, cautious: true } },
  { label: 'classic / random', bot: { random: true } },
  { label: 'adaptive / baseline', config: { adversary: 'adaptive' } },
  { label: 'adaptive / fair+social', config: { adversary: 'adaptive' }, bot: { fair: true, social: true } },
  {
    label: 'adaptive / fair+social+rescue',
    config: { adversary: 'adaptive' },
    bot: { fair: true, social: true, rescue: true },
  },
];

/** One batch per difficulty preset, played by the strongest fair (PlayerView-only) bot. */
export function difficultyMatrix(runs = 1000): BatchSpec[] {
  return (Object.keys(DIFFICULTY_PRESETS) as DifficultyName[]).map((name) => ({
    label: `preset ${name} / fair+social+rescue`,
    config: DIFFICULTY_PRESETS[name],
    bot: { fair: true, social: true, rescue: true },
    runs,
  }));
}

/** Plain-text table of a set of batch results, one row per batch. */
export function formatBalanceTable(rows: readonly BatchStats[]): string {
  const pct = (n: number, d: number): string => `${((n / Math.max(1, d)) * 100).toFixed(1)}%`;
  const header = [
    'batch'.padEnd(36),
    'win%'.padStart(6),
    'avgT'.padStart(5),
    'p50'.padStart(4),
    'p90'.padStart(4),
    'dead'.padStart(6),
    'assim'.padStart(6),
    'frozen'.padStart(7),
    'tied'.padStart(5),
    'heli+/-'.padStart(8),
    'stall'.padStart(5),
  ].join(' ');
  const lines = rows.map((r) =>
    [
      r.label.padEnd(36),
      pct(r.wins, r.runs).padStart(6),
      r.avgTurns.toFixed(1).padStart(5),
      String(r.p50Turns).padStart(4),
      String(r.p90Turns).padStart(4),
      pct(r.causes.MACREADY_DEAD, r.runs).padStart(6),
      pct(r.causes.MACREADY_ASSIMILATED, r.runs).padStart(6),
      pct(r.causes.FROZEN_OUTPOST, r.runs).padStart(7),
      pct(r.causes.MACREADY_RESTRAINED, r.runs).padStart(5),
      `${r.details.RESCUED}/${r.details.RESCUE_CONTAMINATED}`.padStart(8),
      String(r.stallSeeds.length).padStart(5),
    ].join(' '),
  );
  return [header, ...lines].join('\n');
}
