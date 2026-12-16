import type { Roll2d6Result, RollOutcome } from './types';

/**
 * Deterministic 32-bit Mulberry32 PRNG.
 * Serializable via `.state` so simulations can be replayed or snapshotted cleanly.
 */
export class SeededRng {
  private _state: number;

  constructor(seed: number) {
    this._state = (seed >>> 0) || 0x6d2b79f5;
  }

  get state(): number {
    return this._state >>> 0;
  }

  set state(value: number) {
    this._state = value >>> 0;
  }

  /** Returns a float in [0, 1). */
  nextFloat(): number {
    this._state = (this._state + 0x6d2b79f5) | 0;
    let t = Math.imul(this._state ^ (this._state >>> 15), 1 | this._state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Returns an integer in [min, max] inclusive. */
  nextInt(min: number, max: number): number {
    if (max < min) {
      throw new RangeError(`nextInt: max (${max}) < min (${min})`);
    }
    const span = max - min + 1;
    return min + Math.floor(this.nextFloat() * span);
  }

  rollD6(): number {
    return this.nextInt(1, 6);
  }

  roll2d6(): [number, number] {
    return [this.rollD6(), this.rollD6()];
  }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('Cannot pick from an empty array');
    }
    const idx = this.nextInt(0, items.length - 1);
    return items[idx]!;
  }

  shuffle<T>(items: readonly T[]): T[] {
    const out = [...items];
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.nextInt(0, i);
      const tmp = out[i]!;
      out[i] = out[j]!;
      out[j] = tmp;
    }
    return out;
  }
}

export function classify2d6(total: number): RollOutcome {
  if (total >= 12) return 'CRITICAL';
  if (total >= 10) return 'SUCCESS';
  if (total >= 7) return 'PARTIAL';
  return 'MISS';
}

/**
 * Deterministic 2d6 resolution with modifier and target threshold.
 * Tiers: <=6 MISS, 7-9 PARTIAL, 10-11 SUCCESS, 12+ CRITICAL.
 */
export function resolve2d6(
  rng: SeededRng,
  modifier = 0,
  target = 10,
): Roll2d6Result {
  const dice = rng.roll2d6();
  const total = dice[0] + dice[1] + modifier;
  return {
    dice,
    modifier,
    total,
    target,
    passed: total >= target,
    outcome: classify2d6(total),
  };
}
