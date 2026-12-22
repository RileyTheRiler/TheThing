import type { PlayerView } from '../sim/perception';
import type { Entry } from './watch';
import { createScore } from './music';

export type Signal = 'danger' | 'weather' | 'positive' | 'evidence' | 'death' | 'clear' | 'action';

export function signalFor(lines: Entry[], hurt: boolean, storm: boolean): Signal {
  const has = (type: Entry['type']) => lines.some(line => line.type === type);
  if (has('DEATH')) return 'death';
  if (lines.some(line => line.type === 'BLOOD_TEST_RESULT' && line.message.startsWith('POSITIVE'))) return 'positive';
  if (hurt || has('ATTACK') || has('ASSIMILATION') || has('SABOTAGE') || has('MUTINY')) return 'danger';
  if (has('THERMAL') && (storm || lines.some(e => e.type === 'THERMAL' && !e.message.includes('blows itself out')))) return 'weather';
  if (has('BLOOD_TEST_RESULT')) return 'clear';
  if (lines.some(line => line.category === 'Evidence')) return 'evidence';
  return 'action';
}

const notes: Record<Signal, number[]> = {
  action: [660], evidence: [494, 740], clear: [392, 494, 587],
  danger: [587, 370, 587], positive: [440, 466, 880, 932],
  weather: [523, 392, 294], death: [392, 311, 196],
};

export function receiver() {
  const music = document.querySelector<HTMLButtonElement>('#music')!;
  const cues = document.querySelector<HTMLInputElement>('#sound')!;
  const volume = document.querySelector<HTMLInputElement>('#volume')!;
  const status = document.getElementById('audio-status')!;
  let ctx: AudioContext | undefined;
  let score: ReturnType<typeof createScore> | undefined;
  let playing = false;
  let scene: Parameters<ReturnType<typeof createScore>['setScene']>[0] = 'watch';
  music.disabled = volume.disabled = cues.disabled = !window.AudioContext;
  if (music.disabled) status.textContent = 'Audio unavailable in this browser.';

  function mix() {
    score?.update(playing && !document.hidden, volume.valueAsNumber / 100);
    music.setAttribute('aria-pressed', String(playing));
    music.textContent = playing ? 'Music on' : 'Music off';
  }
  function failed() {
    playing = false;
    mix();
    status.textContent = 'Audio paused. Tap Music to retry.';
  }
  // Create and resume directly from a tap or key, including after a phone interruption.
  function unlock() {
    if (!window.AudioContext) return;
    try {
      ctx ??= new AudioContext();
      if (ctx.state !== 'running') void ctx.resume().catch(failed);
      status.textContent = '';
      return ctx;
    } catch { failed(); }
  }
  music.onclick = () => {
    if (!playing) {
      const audio = unlock();
      if (!audio) return;
      score ??= createScore(audio);
      score.setScene(scene);
    }
    playing = !playing;
    mix();
  };
  volume.oninput = mix;
  document.addEventListener('visibilitychange', mix);
  for (const event of ['click', 'keydown']) {
    document.addEventListener(event, () => {
      if (playing && ctx?.state !== 'running') unlock();
    }, true);
  }

  function play(signal: Signal) {
    if (!cues.checked) return;
    const audio = unlock();
    if (!audio) return;
    const now = audio.currentTime;
    const duration = signal === 'action' ? .065 : signal === 'death' ? .45 : .16;
    for (const [index, hz] of notes[signal].entries()) {
      const tone = audio.createOscillator();
      const gain = audio.createGain();
      const at = now + index * duration * .84;
      tone.type = 'triangle';
      tone.frequency.value = hz;
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(signal === 'action' ? .025 : .13, at + .009);
      gain.gain.exponentialRampToValueAtTime(.0001, at + duration);
      tone.connect(gain).connect(audio.destination);
      tone.start(at);
      tone.stop(at + duration);
    }
  }
  cues.onchange = () => play('evidence');
  return {
    play,
    sync(view: PlayerView) {
      scene = view.ended ? 'closed' : !view.powerOn || view.station.stormActive ? 'outage'
        : view.bloodTest.phase !== 'IDLE' ? 'test' : 'watch';
      score?.setScene(scene);
    },
  };
}
