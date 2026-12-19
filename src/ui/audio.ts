import type { EnvironmentEventKind } from '../sim/environment';
import type { Entry } from './watch';

type DoorSound = Exclude<EnvironmentEventKind, 'EVIDENCE_FOUND'>;

// Use a fixed, flat-spectrum Rudin–Shapiro waveform for steel impacts and
// wind. No samples, random source, timers or work per animation frame.
function texture(ctx: BaseAudioContext) {
  const buffer = ctx.createBuffer(1, 65536, 16384);
  const data = buffer.getChannelData(0);
  data[0] = 1;
  for (let i = 1; i < data.length; i++) {
    data[i] = data[i >> 1]! * ((i & 3) === 3 ? -1 : 1);
  }
  return buffer;
}

export function createFoley(ctx: BaseAudioContext) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(ctx.destination);
  const noise = texture(ctx);
  let active = false;
  let wind: { air: AudioBufferSourceNode; swell: OscillatorNode; level: GainNode } | undefined;

  function update(enabled: boolean, volume: number, storm: boolean) {
    const now = ctx.currentTime;
    active = enabled && volume > 0;
    bus.gain.setTargetAtTime(active ? volume : 0, now, .012);
    if (active && storm && !wind) {
      const air = ctx.createBufferSource();
      air.buffer = noise;
      air.loop = true;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = 470;
      filter.Q.value = 1.6;
      const swell = ctx.createOscillator();
      const depth = ctx.createGain();
      swell.frequency.value = .14;
      depth.gain.value = 220;
      swell.connect(depth).connect(filter.frequency);
      const level = ctx.createGain();
      level.gain.value = 0;
      level.gain.setTargetAtTime(.09, now, .7);
      air.connect(filter).connect(level).connect(bus);
      air.start();
      swell.start();
      wind = { air, swell, level };
    } else if ((!active || !storm) && wind) {
      wind.level.gain.setTargetAtTime(0, now, .09);
      wind.air.stop(now + .48);
      wind.swell.stop(now + .48);
      wind = undefined;
    }
  }

  function strike(source: AudioScheduledSourceNode, output: AudioNode, at: number, duration: number, peak: number) {
    const level = ctx.createGain();
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(peak, at + .004);
    level.gain.exponentialRampToValueAtTime(.00001, at + duration);
    output.connect(level).connect(bus);
    source.start(at);
    source.stop(at + duration);
  }
  function tone(at: number, start: number, end: number, duration: number, peak: number) {
    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(start, at);
    osc.frequency.exponentialRampToValueAtTime(end, at + duration);
    strike(osc, osc, at, duration, peak);
  }
  function hit(at: number, frequency: number, duration: number, peak: number) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = frequency;
    source.connect(filter);
    strike(source, filter, at, duration, peak);
  }

  function relay() {
    if (!active) return;
    hit(ctx.currentTime, 2600, .045, .11);
    tone(ctx.currentTime + .018, 680, 235, .045, .044);
  }

  function door(at: number, kind: DoorSound) {
    switch (kind) {
      case 'DOOR_OPENED': case 'DOOR_CLOSED':
        hit(at, 3200, .056, .16);
        tone(at + .015, 1460, 1180, .11, .043);
        tone(at + .05, kind === 'DOOR_OPENED' ? 420 : 280, 115, .14, .085);
        break;
      case 'DOOR_LOCKED': case 'DOOR_UNLOCKED':
        hit(at, 1600, .16, .18);
        tone(at + .078, 220, 60, .23, .18);
        hit(at + .08, 850, .11, .21);
        break;
      case 'DOOR_BROKEN':
        hit(at, 2300, .28, .26);
        hit(at + .063, 820, .32, .21);
        tone(at, 170, 38, .52, .23);
        break;
      case 'DOOR_BLOCKED':
        tone(at, 132, 52, .24, .16);
        hit(at, 270, .16, .17);
    }
  }

  function bump() {
    if (active) door(ctx.currentTime, 'DOOR_BLOCKED');
  }

  function turn(lines: readonly Entry[], moved: boolean, wasOn: boolean, powerOn: boolean) {
    if (!active) return;
    const now = ctx.currentTime;
    // Keep simultaneous contacts intelligible. One mechanical impact and
    // one radio chirp per turn, even for a multi-clue discovery.
    const kinds = lines.map(line => line.event?.kind);
    const impact = (['DOOR_BROKEN', 'DOOR_BLOCKED', 'DOOR_LOCKED', 'DOOR_UNLOCKED',
      'DOOR_OPENED', 'DOOR_CLOSED'] as const).find(kind => kinds.includes(kind));
    const radio = lines.some(line => line.type === 'EVIDENCE_FOUND' ||
      line.type === 'CONTRADICTION' || line.partnerId);
    if (impact) door(now, impact);
    if (moved) {
      for (const delay of [0, .14]) tone(now + delay, 185, 48, .12, .11);
    }
    if (radio) {
      const at = now + (impact || moved ? .18 : 0);
      tone(at, 965, 980, .095, .061);
      tone(at + .081, 1300, 1200, .115, .046);
    }
    if (wasOn !== powerOn) {
      if (powerOn) {
        hit(now, 330, .26, .16);
        hit(now + .16, 430, .35, .19);
        tone(now + .14, 46, 121, .74, .17);
      } else {
        tone(now, 120, 34, .88, .2);
        tone(now, 239, 68, .62, .065);
      }
    }
    if (lines.some(e => e.category === 'Alerts' && e.type !== 'DOOR')) {
      tone(now + (impact || radio ? .13 : 0), 158, 134, .48, .085);
    } else if (wasOn === powerOn && !impact && !radio && !moved) {
      tone(now, 740, 740, .09, .045);
    }
  }
  return { update, relay, bump, turn };
}
