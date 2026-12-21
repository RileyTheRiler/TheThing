import { beat, lightCall, playCall, pursuit, type Accent, type Voice } from './pursuit';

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
export type Scene = 'watch' | 'danger' | 'test' | 'outage' | 'closed' | 'conversation' | 'flight';

export function createScore(ctx: BaseAudioContext, output: AudioNode) {
  const playing = new Map<OscillatorNode, { bus: GainNode; env: GainNode }>();
  const bed = ctx.createGain();
  const backing = ctx.createGain();
  const rhythm = ctx.createGain();
  const signal = ctx.createGain();
  const ice = ctx.createGain();
  const master = ctx.createGain();
  master.gain.value = 0;
  master.connect(output);
  bed.connect(backing).connect(master);
  rhythm.connect(master);
  signal.connect(master);
  ice.connect(master);
  // A dark, dotted-eighth tape echo for the high notes.
  let delay: DelayNode | undefined;
  const feedback = ctx.createGain();
  feedback.gain.value = .37;
  const filter = ctx.createBiquadFilter();
  filter.frequency.value = 1250;
  function echoLine() {
    if (!delay) {
      delay = ctx.createDelay();
      delay.delayTime.value = eighth * 1.5;
      delay.connect(filter).connect(feedback);
      feedback.connect(delay);
      feedback.connect(bed);
    }
    return delay;
  }

  function voice(bus: GainNode): Voice {
    return (at, pitch, level, attack, decay, pan = 0, cents = 0, echo = false, wave = 'sine') => {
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
      osc.connect(env).connect(stereo).connect(bus);
      if (echo) stereo.connect(echoLine());
      playing.set(osc, { bus, env });
      osc.onended = () => {
        stereo.disconnect();
        playing.delete(osc);
      };
      osc.start(at);
      osc.stop(at + attack + decay);
    };
  }
  const note = voice(bed), synth = voice(rhythm), chime = voice(signal), glass = voice(ice);
  function kick(at: number) {
    const drum = ctx.createOscillator();
    const env = ctx.createGain();
    drum.frequency.setValueAtTime(172, at);
    drum.frequency.exponentialRampToValueAtTime(48, at + .095);
    env.gain.setValueAtTime(0, at);
    env.gain.linearRampToValueAtTime(.246, at + .004);
    env.gain.exponentialRampToValueAtTime(.00001, at + .34);
    drum.connect(env).connect(rhythm);
    playing.set(drum, { bus: rhythm, env });
    drum.onended = () => { env.disconnect(); playing.delete(drum); };
    drum.start(at);
    drum.stop(at + .34);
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
    if (scene === 'conversation') {
      // A quiet two-voice exchange on the same pulse. Let each phrase
      // answer the one above, then leave some air for reading.
      if (slot === 0 || slot === 3 || slot === 8 || slot === 10) {
        const pitch = slot === 0 ? high + 12 : slot === 3 ? middle + 12 : slot === 8 ? low + 12 : high;
        note(at, pitch, .073, .021, 1.65, slot < 8 ? -.19 : .22, 3, true);
        note(at, pitch - 12, .043, .012, .94, 0, -4, false, 'triangle');
      }
      return;
    }
    if (scene === 'flight') {
      // A rotating low figure and a distant, syncopated reply from the
      // receiver. The rhythm is musical and carries no countdown data.
      if (slot % 2 === 0) {
        note(at, (slot % 4 ? middle : bass) + 12, .086, .018, .58, .12, 0, false, 'triangle');
        note(at + eighth / 2, high, .037, .025, .24, -.2, -4);
      }
      if ([1, 4, 11].includes(slot)) note(at, slot === 4 ? 76 : 69, .047, .01, .57, -.22, 4, true);
      return;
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
  let lastCall = -Infinity;
  let previous: Accent | undefined;
  let lastStep = -Infinity;
  let strideIndex = 0;
  // Borrow the current chord for a plucked counter-line. Each quiet
  // step after the first plays one note. No click track, predicted
  // movement or scheduled steps to survive a pause.
  function stride(quiet: boolean) {
    const now = ctx.currentTime;
    const gap = now - lastStep;
    if (!quiet || timer === undefined || (scene !== 'watch' && scene !== 'outage')) {
      lastStep = -Infinity;
      return;
    }
    lastStep = now;
    if (gap > .46) { strideIndex = 0; return; }
    if (gap < .115 || now - lastCall < .34) return;
    const [root, low, middle, high] = changes[Math.floor(Math.max(0, step - 1) / 16) % changes.length]!;
    const pulse = strideIndex++ % 8;
    const shape = [root + 12, middle, high, low + 12, middle, root + 24, high, middle + 12];
    const pitch = shape[pulse]!;
    const side = pulse % 2 ? .14 : -.14;
    const accent = pulse === 0 || pulse === 3 || pulse === 5;
    note(now + .008, pitch, accent ? .135 : .085, .009, .39, side, 3, false, 'triangle');
    note(now + .016, pitch + 12, accent ? .071 : .044, .012, .24, -side, -4);
  }
  function schedule() {
    // Only the music runs on wall time. A stalled page never catches up.
    if (next < ctx.currentTime) next = ctx.currentTime + .025;
    while (next < ctx.currentTime + .22) {
      if (scene === 'danger') pursuit(synth, kick, step++, next);
      else play(step++, next);
      next += scene === 'danger' ? beat : eighth;
    }
  }

  function retire(bus?: GainNode) {
    const now = ctx.currentTime;
    for (const [source, layer] of playing) {
      if (bus && layer.bus !== bus) continue;
      const level = layer.env.gain;
      if (level.cancelAndHoldAtTime) level.cancelAndHoldAtTime(now);
      else level.cancelScheduledValues(now);
      level.setTargetAtTime(0, now, .006);
      source.stop(now + .04);
      playing.delete(source);
    }
  }

  function fade(node: GainNode, level: number, time: number) {
    node.gain.setTargetAtTime(level, ctx.currentTime, time);
  }

  function setScene(value: Scene, call?: Accent) {
    const fighting = value === 'danger';
    const entered = fighting && scene !== 'danger';
    const change = entered || (!fighting && scene === 'danger') || (value === 'closed') !== (scene === 'closed');
    scene = value;
    if (timer === undefined) return;
    if (change) {
      // The new downbeat lands immediately, independent of the ambient bar.
      fade(bed, fighting ? .06 : 1, fighting ? .042 : .26);
      fade(rhythm, fighting ? 1 : 0, .014);
      if (!fighting) retire(rhythm);
      step = 0;
      next = ctx.currentTime + .024;
      schedule();
    }
    const now = ctx.currentTime;
    if (entered) call = 'danger';
    // Sustain the piece through successive hits. Do not retrigger its
    // opening phrase for every swing or stack a clue under a louder cue.
    if (!call || (fighting && !entered && call !== 'clear')) return;
    const light = lightCall(call);
    // A quick question can follow an observation, and a check-in can
    // immediately follow a sighting. Hand off the melody instead of
    // muting the new event. Preserve priority for safety calls.
    const handoff = previous && lightCall(previous) && previous !== call;
    if (!change && !handoff && now - lastCall < (light ? .92 : .35)) return;
    if (change || (handoff && now - lastCall < .85)) retire(signal);
    // Leave space for the cue on small speakers. Duck only the backing
    // pad and pulse, keeping the encounter downbeat at full strength.
    if (!fighting && value !== 'closed') {
      backing.gain.cancelScheduledValues(now);
      fade(backing, .68, .019);
      const hold = call === 'overheard' ? .64 : light ? .28 : .46;
      backing.gain.setTargetAtTime(1, now + hold, .13);
    }
    playCall(chime, call, now + (entered || value === 'closed' ? .062 : .016));
    lastCall = now;
    previous = call;
  }

  // Three falling chimes on the last decision before a forecast strike.
  // Leave the downbeat to any concurrent alert. Advancing, muting or
  // changing watch cancels the tail, even before its first note.
  function exposure(due: boolean) {
    retire(ice);
    if (!due || timer === undefined) return;
    const now = ctx.currentTime;
    const at = now + (now - lastCall < .24 ? .36 : .024);
    [89, 84, 78].forEach((pitch, i) => {
      const t = at + i * .135;
      glass(t, pitch, .082, .004, .46, .06, 8);
      glass(t, pitch - 12, .063, .011, .53, -.06, -7, false, 'triangle');
    });
  }

  function clear() {
    clearInterval(timer);
    timer = undefined;
    fade(master, 0, .012);
    backing.gain.cancelScheduledValues(ctx.currentTime);
    fade(backing, 1, .014);
    retire();
    if (delay) {
      delay.disconnect();
      filter.disconnect();
      feedback.disconnect();
      delay = undefined;
    }
    previous = undefined;
    lastStep = lastCall = -Infinity;
    step = next = strideIndex = 0;
  }
  return {
    setScene, stride, exposure, clear,
    update(enabled: boolean, volume: number) {
      if (!enabled || volume <= 0) {
        if (timer !== undefined) clear();
        return;
      }
      fade(master, volume, .014);
      if (timer === undefined) {
        fade(bed, scene === 'danger' ? .06 : 1, .014);
        fade(rhythm, scene === 'danger' ? 1 : 0, .014);
        schedule();
        timer = window.setInterval(schedule, 80);
      }
    },
  };
}
