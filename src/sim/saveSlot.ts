import { deserializeState, serializeState } from './save';
import type { SimState } from './types';

/**
 * Two-generation save slot. Saves alternate between two entries, so a damaged or
 * half-written save leaves the one before it readable.
 *
 * Each entry is `<revision> <sha256>\n<body>`, with the hash taken over
 * `<revision>\n<body>`: the same text as GameKit's SaveSlot. The body is the save
 * from serializeState, unchanged, so this adds no save version.
 *
 * Storage is supplied by the caller (localStorage, a file, a Map), which keeps this
 * module free of browser and file APIs.
 */
export interface SlotStorage {
  /** The stored text, or null if there is none. */
  read(key: string): string | null;
  write(key: string, text: string): void;
}

interface Generation {
  revision: number;
  body: string;
}

/** GameKit reads the revision as a 32-bit integer. */
const MAX_REVISION = 0x7fffffff;

export class SaveSlot {
  /** Revision of the newest readable save, 0 if there is none. */
  revision = 0;
  /** True if the last load or save found a damaged entry. */
  recovered = false;

  constructor(
    private readonly storage: SlotStorage,
    private readonly prefix: string,
  ) {}

  /** The newest undamaged text, or null if there is none. */
  loadText(): string | null {
    return this.scan().newest?.body ?? null;
  }

  /**
   * Replaces the older entry, then reads it back. Returns false if it did not store
   * correctly, in which case the previous save is still intact.
   */
  saveText(body: string): boolean {
    if (body === '') return false;
    // Read both entries every time: another tab may have saved since.
    const { newest, target } = this.scan();
    const revision = (newest?.revision ?? 0) + 1;
    if (revision > MAX_REVISION) return false;
    try {
      this.storage.write(target, encode({ revision, body }));
      if (decode(this.storage.read(target))?.body !== body) return false;
    } catch {
      return false;
    }
    this.revision = revision;
    return true;
  }

  /**
   * The newest undamaged game, or null if there is none. An undamaged save that this
   * version cannot read throws SaveValidationError instead of quietly loading the
   * older one: it may come from a newer version of the game.
   */
  loadGame(): SimState | null {
    const text = this.loadText();
    return text === null ? null : deserializeState(text);
  }

  saveGame(state: SimState): boolean {
    return this.saveText(serializeState(state));
  }

  private scan(): { newest: Generation | null; target: string } {
    const keys = [`${this.prefix}0`, `${this.prefix}1`] as const;
    let newest: Generation | null = null;
    let target: string = keys[0];
    this.recovered = false;
    keys.forEach((key, i) => {
      let raw: string | null = null;
      let failed = false;
      try {
        raw = this.storage.read(key);
      } catch {
        failed = true;
      }
      const found = decode(raw);
      if (!found) {
        if (failed || raw !== null) this.recovered = true;
      } else if (!newest || found.revision > newest.revision) {
        newest = found;
        target = keys[1 - i]!;
      }
    });
    this.revision = (newest as Generation | null)?.revision ?? 0;
    return { newest, target };
  }
}

function encode({ revision, body }: Generation): string {
  return `${revision} ${sha256Hex(`${revision}\n${body}`)}\n${body}`;
}

/** The generation in `raw`, or null if it is missing or damaged. */
function decode(raw: string | null): Generation | null {
  if (raw === null) return null;
  const newline = raw.indexOf('\n');
  if (newline < 0) return null;
  const header = /^([1-9]\d{0,9}) ([0-9a-f]{64})\r?$/i.exec(raw.slice(0, newline));
  if (!header) return null;
  const revision = Number(header[1]);
  const body = raw.slice(newline + 1);
  if (revision > MAX_REVISION || sha256Hex(`${revision}\n${body}`) !== header[2]!.toLowerCase()) return null;
  return { revision, body };
}

// ---------------------------------------------------------------------------
// SHA-256 (FIPS 180-4). Browsers only offer an asynchronous one.
// ---------------------------------------------------------------------------

function utf8(text: string): number[] {
  const out: number[] = [];
  for (const char of text) {
    let c = char.codePointAt(0)!;
    // Half a surrogate pair has no UTF-8 form; encoders write U+FFFD.
    if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

/** The first 32 bits of the fractional part of `x`. */
const fraction = (x: number): number => ((x - Math.floor(x)) * 0x100000000) | 0;

const PRIMES: readonly number[] = (() => {
  const out: number[] = [];
  for (let n = 2; out.length < 64; n++) if (out.every((p) => n % p !== 0)) out.push(n);
  return out;
})();
const INITIAL_HASH = PRIMES.slice(0, 8).map((p) => fraction(Math.sqrt(p)));
const ROUND_KEYS = PRIMES.map((p) => fraction(Math.cbrt(p)));

const rotr = (x: number, n: number): number => (x >>> n) | (x << (32 - n));

export function sha256Hex(text: string): string {
  const bytes = utf8(text);
  const length = bytes.length;
  const data = new Uint8Array(((length + 8) >> 6) * 64 + 64);
  data.set(bytes);
  data[length] = 0x80;
  const view = new DataView(data.buffer);
  view.setUint32(data.length - 8, Math.floor(length / 0x20000000));
  view.setUint32(data.length - 4, (length * 8) >>> 0);

  const hash = [...INITIAL_HASH];
  const w = new Int32Array(64);
  for (let block = 0; block < data.length; block += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getInt32(block + i * 4);
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15]!;
      const y = w[i - 2]!;
      const s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
      const s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
      w[i] = w[i - 16]! + s0 + w[i - 7]! + s1;
    }
    let [a, b, c, d, e, f, g, h] = hash as [number, number, number, number, number, number, number, number];
    for (let i = 0; i < 64; i++) {
      const t1 =
        (h + (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) + ((e & f) ^ (~e & g)) + ROUND_KEYS[i]! + w[i]!) | 0;
      const t2 = ((rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      h = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => (hash[i] = (hash[i]! + v) | 0));
  }
  return hash.map((v) => (v >>> 0).toString(16).padStart(8, '0')).join('');
}
