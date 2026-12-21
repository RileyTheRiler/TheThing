import type { EnvironmentEventKind, PlayerAction } from '../sim/environment';
import type { PlayerView } from '../sim/perception';
import { roomTone } from './ambient';
import type { SampleChange } from './sample';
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

// The score and effects share one soft ceiling even at 100% volume. Both
// buses are still independently switchable and start at zero gain.
export function createOutput(ctx: BaseAudioContext) {
  const limit = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh(i / 1024 - 1);
  limit.curve = curve;
  limit.connect(ctx.destination);
  return limit;
}

export function createFoley(ctx: BaseAudioContext, output: AudioNode) {
  const bus = ctx.createGain();
  bus.gain.value = 0;
  bus.connect(output);
  const noise = texture(ctx);
  const playing = new Map<AudioScheduledSourceNode, GainNode>();
  let active = false;
  let room: ReturnType<typeof roomTone> | undefined;
  const receiver = createReceiver(ctx, noise, bus, hit, tone);

  function cut(source: AudioScheduledSourceNode, level: GainNode) {
    const now = ctx.currentTime;
    if (level.gain.cancelAndHoldAtTime) level.gain.cancelAndHoldAtTime(now);
    else level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(0, now, .005);
    source.stop(now + .03);
    playing.delete(source);
  }

  function clear() {
    playing.forEach((level, source) => cut(source, level));
    room?.stop();
    room = undefined;
    receiver.update(active, false);
  }

  function update(enabled: boolean, volume: number, view: PlayerView) {
    const now = ctx.currentTime;
    active = enabled && volume > 0;
    bus.gain.setTargetAtTime(active ? volume : 0, now, .012);
    if (!active || view.ended) return clear();
    receiver.update(true, view.station.stormActive);
    if (view.powerOn) {
      room ??= roomTone(ctx, noise, bus);
      room.tune(view);
    } else if (room) {
      room.stop();
      room = undefined;
    }
  }

  function strike(source: AudioScheduledSourceNode, output: AudioNode, at: number, duration: number, peak: number) {
    // Bound even a burst of repeated keyboard commands. Retire the oldest
    // transient with a short fade rather than dropping an incoming alert.
    if (playing.size >= 32) {
      const [old, gain] = playing.entries().next().value!;
      cut(old, gain);
    }
    const level = ctx.createGain();
    level.gain.value = 0;
    level.gain.setValueAtTime(0, at);
    level.gain.linearRampToValueAtTime(peak, at + .004);
    level.gain.exponentialRampToValueAtTime(.00001, at + duration);
    output.connect(level).connect(bus);
    playing.set(source, level);
    source.onended = () => {
      playing.delete(source);
      level.disconnect();
    };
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

  function footfall(now: number, { room, inVent }: PlayerView['player']) {
    const hard = !room || room === 'generator' || room === 'hangar';
    const soft = room === 'sleeping_quarters' || room === 'rec_room';
    const sole = inVent ? 1380 : soft ? 340 : hard ? 740 : 510;
    // A single boot, heel then sole. Keep a short reflection in open steel bays.
    tone(now, inVent ? 312 : 176, 51, .15, .107);
    hit(now + .023, sole, .14, inVent ? .16 : .103);
    hit(now + .105, sole * .67, .115, soft ? .048 : .087);
    if (inVent || hard) tone(now + .068, inVent ? 542 : 340, 283, .19, inVent ? .052 : .023);
  }

  function lab(at: number, change: SampleChange) {
    switch (change.kind) {
      case 'draw':
        hit(at, 1350, .12, .11);
        tone(at + .046, 1770, 1560, .21, .037);
        break;
      case 'heat': case 'ready':
        hit(at, 2350, .36, .075);
        tone(at, 104, change.kind === 'ready' ? 248 : 154, .32, .064);
        if (change.kind === 'ready') {
          hit(at + .17, 3460, .066, .153);
          tone(at + .19, 818, 818, .32, .064);
        }
        break;
      case 'result':
        hit(at, 3200, .42, .155);
        if (change.verdict === 'THING') {
          hit(at + .035, 2040, .17, .16);
          tone(at + .04, 630, 1890, .39, .112);
          tone(at + .09, 1870, 292, .52, .069);
        } else if (change.verdict === 'HUMAN') {
          tone(at + .092, 643, 641, .13, .051);
          tone(at + .235, 482, 482, .25, .056);
        }
        break;
      case 'cooled': case 'interrupted':
        hit(at, 1270, .13, .094);
        tone(at + .025, 362, 158, .156, .041);
    }
  }

  function turn(lines: readonly Entry[], action: PlayerAction['type'], wasOn: boolean,
    view: PlayerView, sample?: SampleChange, hurt = false) {
    if (!active) return;
    const now = ctx.currentTime;
    receiver.turn(lines, action === 'MOVE', wasOn, view.powerOn);
    // One close, low impact for a loss of your own HP during a
    // reported exchange. No count, position or attacker is implied.
    if (hurt && lines.some(e => e.turn === view.turn && (e.type === 'ATTACK' || e.type === 'ASSIMILATION'))) {
      hit(now + .02, 1430, .13, .22);
      tone(now + .028, 241, 53, .24, .147);
      hit(now + .069, 472, .34, .18);
    }
    if (action === 'MOVE') footfall(now, view.player);
    if (action === 'VENT_MOVE') {
      hit(now, 380, .46, .205);
      tone(now + .081, 387, 143, .33, .082);
      hit(now + .181, 1550, .184, .121);
    }
    if (action === 'CALL_RESCUE' || action === 'REPAIR_RADIO') {
      hit(now, 2130, .33, .124);
      hit(now + .131, 3500, .09, .102);
    }
    if (sample) lab(now, sample);
  }
  return { update, relay: receiver.relay, bump: receiver.bump, turn, clear };
}

// The receiver handles only the station log and public power and weather.
// A silent turn has no acknowledgement tone. Keep local actions in the
// room mix above so remote movement can never become a second set of boots.
function createReceiver(ctx: BaseAudioContext, noise: AudioBuffer, bus: AudioNode,
  hit: (time: number, frequency: number, duration: number, peak: number) => void,
  tone: (time: number, start: number, end: number, duration: number, peak: number) => void) {
  let active = false;
  let wind: { air: AudioBufferSourceNode; swell: OscillatorNode; level: GainNode } | undefined;

  function update(enabled: boolean, storm: boolean) {
    const now = ctx.currentTime;
    active = enabled;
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
    // A short carrier tone only for a live exchange. Other quiet actions
    // (including a test or Wait) need space for the sound of the room.
    if (!impact && !radio && wasOn === powerOn && !lines.some(line =>
      line.category === 'Alerts' || line.type === 'INTERROGATE' || line.type === 'OBSERVE')) return;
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
