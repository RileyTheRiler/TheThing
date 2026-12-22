// Breaker · original score for a live encounter. The bass alternates
// groups of 3+3+2 eighths against a four-beat drum machine. No samples.
import type { PlayerView } from '../sim/perception';
import type { SampleChange } from './sample';
import { contactChange, type Entry } from './watch';

export type Accent = 'danger' | 'alarm' | 'dark' | 'power' | 'evidence' | 'conflict' |
  'sample' | 'ready' | 'clear' | 'radio' | 'loss' | 'return' | 'withdraw' | 'question' | 'look' | 'online' |
  'sighting' | 'arrival' | 'overheard';

export function visibleThreat(view: PlayerView) {
  return view.crew.find(m => !m.isPlayer && m.inSight && m.alive && m.exposed && !m.restrained);
}

// This is also the visual event hierarchy. No sound is keyed to the
// identity of an unseen crew member or to a private encounter.
export function accent(before: PlayerView, now: PlayerView, lines: readonly Entry[], sample?: SampleChange): Accent | undefined {
  if (now.ended) return now.endReason === 'HUMANS_WIN' ? 'return' : 'loss';
  const has = (type: Entry['type']) => lines.some(e => e.turn === now.turn && e.type === type);
  const previous = visibleThreat(before);
  const opponent = visibleThreat(now);
  const lost = previous && !opponent;
  const death = lost && lines.some(e => e.turn === now.turn && e.type === 'DEATH' && e.subjectId === previous.id);
  if (has('ASSIMILATION') || sample?.verdict === 'THING' || (opponent && !previous)) return 'danger';
  // A witnessed last hit and death can share a transmission. Land the
  // ending chord now, even when the player stays here to read the file.
  if (death) return 'withdraw';
  if (has('ATTACK')) return 'danger';
  if (has('DEATH') || has('MUTINY') || now.player.hp < before.player.hp || has('THERMAL')) return 'alarm';
  if (before.powerOn !== now.powerOn) return now.powerOn ? 'power' : 'dark';
  if (now.station.rescueEta !== before.station.rescueEta) return 'radio';
  if (sample?.verdict === 'HUMAN') return 'clear';
  if (has('CONTRADICTION') || has('TELL')) return 'conflict';
  if (sample?.kind === 'ready') return 'ready';
  if (sample?.kind === 'draw') return 'sample';
  const radio = now.station.readings.radio;
  if (has('REPAIR') && radio?.turn === now.turn && radio.value === 'ONLINE' &&
      before.station.readings.radio?.value === 'SABOTAGED') return 'online';
  if (has('SABOTAGE') || lines.some(e => e.turn === now.turn && e.event?.kind === 'DOOR_BROKEN')) return 'alarm';
  if (lines.some(e => e.turn === now.turn && e.type === 'OBSERVE' && e.channel === 'PHYSICAL')) return 'evidence';
  if (lines.some(e => e.turn === now.turn && e.partnerId && e.subjectId)) return 'overheard';
  if (has('EVIDENCE_FOUND')) return 'evidence';
  if (lost) return 'withdraw';
  if (has('INTERROGATE')) return 'question';
  if (has('OBSERVE')) return 'look';
  if (now.crew.some(m => contactChange(before, m) === 'in sight')) return 'sighting';
}

export type Voice = (time: number, pitch: number, volume: number, attack: number, tail: number,
  pan?: number, cents?: number, echo?: boolean, wave?: OscillatorType) => void;

const calls: Record<Accent, readonly number[]> = {
  sighting: [71, 72, 67], arrival: [57, 64, 69], overheard: [69, 72, 76, 74],
  withdraw: [70, 69, 64, 62], question: [69, 72, 64], look: [65, 69], online: [62, 69, 76],
  danger: [74, 75, 69, 62], alarm: [63, 57, 51], dark: [62, 57, 51, 38],
  power: [50, 57, 62, 65], evidence: [76, 81], conflict: [77, 76, 68],
  sample: [57, 58, 69], ready: [69, 81], clear: [69, 65, 72],
  radio: [74, 69, 81, 86], loss: [62, 61, 58, 52, 50], return: [50, 57, 64, 66, 74],
};

export function lightCall(what: Accent) {
  return what === 'evidence' || what === 'question' || what === 'look' ||
    what === 'sighting' || what === 'arrival' || what === 'overheard';
}

export function playCall(note: Voice, what: Accent, at: number) {
  if (what === 'overheard') {
    // Two short voices across the receiver. The response has its own
    // register and attack so the phrase also reads on one phone speaker.
    calls[what].forEach((key, index) => {
      const reply = index > 1;
      const time = at + index * .145 + (reply ? .135 : 0);
      const side = reply ? .36 : -.36;
      note(time, key, .118, reply ? .024 : .009, index === 3 ? 1.24 : .54, side, 4, false, 'triangle');
      note(time, key + (reply ? -12 : 7), .052, .017, .56, side, -6);
    });
    return;
  }
  const close = what === 'return' || what === 'loss';
  const soft = lightCall(what);
  const loud = what === 'alarm' || what === 'danger';
  const pace = close ? .28 : what === 'withdraw' ? .19 : what === 'question' || what === 'arrival' ? .154 : what === 'danger' ? beat : soft ? .095 : .14;
  calls[what].forEach((key, index, line) => {
    const time = at + index * pace;
    const tail = index === line.length - 1 ? close ? 4.8 : .94 : close ? 2 : pace * 2.4;
    note(time, key, loud ? .217 : soft ? .108 : .147, .008, tail, -.12, 4, false, 'triangle');
    note(time, key + (loud || close ? 12 : 7), loud ? .068 : .037, .017, tail * .8, .21, -6);
    if (close) note(time, key - 12, .13, .065, tail * 1.4);
  });
}

// Sixteenth-note grid at 132 BPM. Vary the response and let the theme
// breathe after the first eight bars if a player takes time to read.
export const beat = 15 / 132;
const roots = [38, 38, 34, 33, 38, 41, 39, 33];
const leads = [
  [0, 62], [3, 69], [6, 70], [10, 69], [12, 65], [14, 64],
  [16, 62], [22, 57], [26, 62], [28, 63],
  [32, 65], [35, 70], [38, 74], [44, 72], [46, 70],
  [48, 69], [54, 64], [58, 61], [62, 57],
] as const;

export function pursuit(note: Voice, kick: (at: number) => void, step: number, at: number) {
  const bar = Math.floor(step / 16);
  const slot = step % 16;
  const root = roots[bar % roots.length]!;
  const low = bar % 16 >= 8;
  if (slot === 0 || slot === 8 || (!low && (slot === 6 || (slot === 14 && bar % 2)))) kick(at);
  if (slot === 4 || slot === 12) {
    // Tuned metallic backbeat, with a second transient just behind it.
    note(at, 52, .126, .002, .22, 0, 7, false, 'triangle');
    note(at + .012, 90, .031, .002, .085, -.22, -19, false, 'sawtooth');
    note(at + .014, 95, .026, .002, .08, .22, 23, false, 'square');
  }
  if (!low && slot % 2 === 0) note(at, 101, .014, .002, .053, .22, -27, false, 'square');
  if (slot % 2 === 0 || (!low && slot === 15)) {
    const accent = slot === 0 || slot === 6 || slot === 12;
    const pitch = root + (slot === 10 || slot === 4 ? 12 : 0);
    note(at, pitch, accent ? .252 : .141, .006, accent ? .45 : .31, 0, 0, false, 'triangle');
    note(at, pitch + 12, accent ? .074 : .044, .014, .21, .08, 4, false, 'triangle');
    // Keep the syncopation audible when the speaker rolls off the bass.
    note(at, pitch + 24, accent ? .085 : .039, .01, .22, -.08, -6, false, 'triangle');
  }
  if (slot === 0) {
    note(at, root + 19, .093, .16, 2.1, -.4, 6, false, 'triangle');
    note(at, root + 24, .072, .22, 1.94, .4, -7);
  }
  if (low && bar % 4 < 2) return;
  for (const [pulse, key] of leads) {
    if (step % 64 !== pulse) continue;
    const pitch = key + (bar % 8 >= 4 ? 12 : 0);
    note(at, pitch, low ? .087 : .173, .012, .68, -.15, 5, false, 'triangle');
    note(at + .016, pitch, low ? .05 : .08, .02, .72, .19, -8);
    if (!low) note(at + .008, pitch + 12, .045, .023, .47, .12, 4, false, 'triangle');
    if (!low) note(at + beat * 3, pitch, .043, .013, .47, .36);
  }
}
