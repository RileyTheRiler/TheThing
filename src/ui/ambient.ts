import type { PlayerView } from '../sim/perception';

// Three shared sources. Retune with short ramps, without allocating a loop
// per room or consulting any equipment readings acquired out of sight.
export function roomTone(ctx: BaseAudioContext, noise: AudioBuffer, bus: AudioNode) {
  const air = ctx.createBufferSource();
  air.buffer = noise;
  air.loop = true;
  const vent = ctx.createBiquadFilter();
  vent.type = 'bandpass';
  const breath = ctx.createGain();
  const motor = ctx.createOscillator();
  motor.type = 'triangle';
  const engine = ctx.createGain();
  // Very slight speed variation in the rotating machinery.
  const spin = ctx.createOscillator();
  const drift = ctx.createGain();
  spin.frequency.value = .41;
  drift.gain.value = 4;
  spin.connect(drift).connect(motor.detune);
  air.connect(vent).connect(breath).connect(bus);
  motor.connect(engine).connect(bus);
  breath.gain.value = engine.gain.value = 0;
  air.start();
  motor.start();
  spin.start();

  return {
    tune({ player, station, turn, bloodTest }: PlayerView) {
      const now = ctx.currentTime;
      const radio = station.readings.radio;
      const online = player.room === 'radio_room' && radio?.turn === turn && radio.value === 'ONLINE';
      const plant = player.room === 'generator';
      const quiet = player.room === 'sleeping_quarters' || player.room === 'infirmary';
      const testing = bloodTest.phase !== 'IDLE';
      // Duck the machinery under the wire. A dead radio never transmits.
      motor.frequency.setTargetAtTime(plant ? 59.5 : 119.6, now, .09);
      engine.gain.setTargetAtTime(testing ? .003 : plant ? .044 : quiet ? .004 : .009, now, .14);
      vent.frequency.setTargetAtTime(player.inVent ? 280 : online ? 1680 : plant ? 175 : 395, now, .12);
      vent.Q.setTargetAtTime(online ? 4 : 1.1, now, .1);
      breath.gain.setTargetAtTime(testing ? .008 : player.inVent ? .074 : online ? .036 : plant ? .07 :
        quiet ? .01 : player.room ? .021 : .03, now, .14);
    },
    stop() {
      const now = ctx.currentTime;
      for (const level of [engine, breath]) level.gain.setTargetAtTime(0, now, .028);
      for (const source of [air, motor, spin]) source.stop(now + .16);
    },
  };
}
