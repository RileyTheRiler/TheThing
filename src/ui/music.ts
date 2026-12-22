/** Whiteout, 64 BPM. Each voicing lasts two bars. Pitches are MIDI notes. */
const changes = [
  [38, 53, 57, 64], [34, 53, 57, 62], [38, 52, 57, 65], [39, 51, 58, 62],
  [43, 53, 58, 69], [34, 50, 57, 65], [33, 52, 58, 62], [33, 52, 55, 61],
] as const;
const phrases = [
  [[0, 76], [3, 77], [8, 69], [13, 74]],
  [[5, 81], [7, 76], [10, 74]],
  [[2, 74], [8, 69], [11, 65], [14, 64]],
  [[0, 70], [6, 69], [7, 64], [12, 61]],
] as const;
const eighth = 30 / 64;
export type Scene = 'watch' | 'test' | 'outage' | 'closed';

export function createScore(ctx: AudioContext) {
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  // A dark, dotted-eighth tape echo for the high notes.
  const delay = ctx.createDelay();
  delay.delayTime.value = eighth * 1.5;
  const feedback = ctx.createGain();
  feedback.gain.value = .37;
  const filter = ctx.createBiquadFilter();
  filter.frequency.value = 1250;
  delay.connect(filter).connect(feedback);
  feedback.connect(delay);
  feedback.connect(master);

  function note(at: number, pitch: number, level: number, attack: number, decay: number,
                pan = 0, cents = 0, echo = false, wave: OscillatorType = 'sine') {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    const stereo = ctx.createStereoPanner();
    osc.type = wave;
    osc.frequency.value = 440 * 2 ** ((pitch - 69) / 12);
    osc.detune.setValueAtTime(cents, at);
    osc.detune.linearRampToValueAtTime(-cents * .6, at + attack + decay);
    stereo.pan.value = pan;
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(level, at + attack);
    env.gain.exponentialRampToValueAtTime(.00001, at + attack + decay);
    osc.connect(env).connect(stereo).connect(master);
    if (echo) stereo.connect(delay);
    osc.start(at);
    osc.stop(at + attack + decay);
  }

  let scene: Scene = 'watch';
  function play(step: number, at: number) {
    const section = Math.floor(step / 16);
    const slot = step % 16;
    const [bass, low, middle, high] = changes[section % changes.length]!;
    const cycle = Math.floor(section / changes.length) % 4;
    if (slot === 0) {
      // Slow overlapping swells, with a pair of drifting upper voices.
      note(at, low, .076, 1.8, 14, -.28, 4, false, 'triangle');
      note(at, middle, .06, 2.8, 12, .35, -5);
      note(at, high, .047, 3.6, 11, -.55, -8);
      note(at, high, .042, 3.1, 11, .55, 7);
    }
    if (scene === 'closed') return;
    if ([0, 6, 10].includes(slot % 16) || (cycle === 1 && slot === 13)) {
      note(at, bass, slot ? .15 : .22, .026, 2.1, 0, 0, false, 'triangle');
      note(at, bass + 12, .065, .012, .64);
    }
    if (scene === 'outage' || scene === 'test') {
      const outage = scene === 'outage';
      if (outage || slot % 2) {
        note(at, (outage ? bass + 12 : middle) + (slot % 3 ? 0 : 12),
          slot % 3 ? .044 : .08, .009, .41, slot % 2 ? .3 : -.3, 0, true, 'triangle');
      }
    }
    if (cycle === 2 || section % 2 !== (cycle % 2)) return;
    const phrase = phrases[(Math.floor(section / 2) + cycle) % phrases.length]!;
    for (const [position, pitch] of phrase) {
      if (slot !== position) continue;
      const key = cycle === 3 ? pitch - 12 : pitch;
      note(at, key, .068, .045, 4.5, -.15, 3, true);
      note(at, key + 12, .017, .008, .85, .32, -6, true);
    }
  }

  let step = 0;
  let next = 0;
  let timer: number | undefined;
  function schedule() {
    // The audio clock sets note times. Skip missed time after a browser stall.
    if (next < ctx.currentTime) next = ctx.currentTime + .03;
    while (next < ctx.currentTime + .22) {
      play(step++, next);
      next += eighth;
    }
  }
  return {
    setScene(value: Scene) { scene = value; },
    update(enabled: boolean, volume: number) {
      master.gain.setTargetAtTime(enabled ? volume : 0, ctx.currentTime, .025);
      if (enabled && timer === undefined) {
        schedule();
        timer = window.setInterval(schedule, 80);
      } else if (!enabled && timer !== undefined) {
        clearInterval(timer);
        timer = undefined;
      }
    },
  };
}

// Short one-shots share the effects bus with footsteps, independent of music.
export function ambientTone(ctx: AudioContext, bus: GainNode, kind: 'drop' | 'relay' | 'pipe') {
  const tones = {
    drop: [144, 37, .64, .09],
    relay: [1260, 880, .045, .023],
    pipe: [430, 250, .105, .035],
  } as const;
  const [from, to, duration, peak] = tones[kind];
  const at = ctx.currentTime;
  const osc = ctx.createOscillator();
  const env = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + duration);
  env.gain.setValueAtTime(0, at);
  env.gain.linearRampToValueAtTime(peak, at + .005);
  env.gain.exponentialRampToValueAtTime(.0001, at + duration);
  osc.connect(env).connect(bus);
  osc.start(at);
  osc.stop(at + duration);
}
