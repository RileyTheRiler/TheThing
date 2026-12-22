import type { PlayerView } from '../sim/perception';
import type { PlayerAction } from '../sim/environment';
import type { SampleChange } from './sample';
import type { Entry } from './watch';
import { createFoley, createOutput } from './audio';
import { accent, visibleThreat, type Accent } from './pursuit';
import { createScore } from './music';
import { coldStrikeNext } from './notice';

type Foley = ReturnType<typeof createFoley>;

// Keep a single device for both channels. Only the checkboxes can request
// a new one. Never restore permission from settings or a recorded watch.
export function createMixer(current: () => PlayerView) {
  const input = (id: string) => document.getElementById(id) as HTMLInputElement;
  const sound = input('sound');
  const music = input('soundtrack');
  const volume = input('volume');
  const status = document.getElementById('audio-status')!;
  let ctx: AudioContext | undefined;
  let output: AudioNode | undefined;
  let score: ReturnType<typeof createScore> | undefined;
  let foley: Foley | undefined;
  let timer: number | undefined;
  let leaving = false;
  const wanted = () => !leaving && !document.hidden && volume.valueAsNumber > 0 && (sound.checked || music.checked);
  const live = () => ctx?.state === 'running' && wanted();

  function message(text: string) {
    status.hidden = !text;
    status.textContent = text;
  }
  music.checked = sound.checked = false;
  sound.disabled = music.disabled = volume.disabled = !window.AudioContext;
  if (!window.AudioContext) message('Audio unavailable in this browser.');

  function lost() {
    clearTimeout(timer);
    music.checked = sound.checked = false;
    if (ctx) {
      ctx.onstatechange = null;
      score?.update(false, 0);
      if (ctx.state !== 'closed') void ctx.close().catch(() => {});
    }
    ctx = output = score = foley = undefined;
    message('Audio stopped. Switch a channel on to retry.');
  }

  let cue: Accent | undefined;
  let listening = false;
  function sync(signal?: Accent) {
    const view = current();
    foley?.update(sound.checked && live(), volume.valueAsNumber / 100, view);
    score?.setScene(view.ended ? 'closed' : cue === 'danger' || visibleThreat(view) ? 'danger' :
      !view.powerOn ? 'outage' : view.bloodTest.phase !== 'IDLE' ? 'test' :
        listening ? 'conversation' : view.station.rescueEta !== null ? 'flight' : 'watch', signal);
  }
  function mix() {
    if (!ctx) return;
    if (ctx.state === 'closed') return lost();
    sync();
    score?.update(music.checked && live(), volume.valueAsNumber / 100);
    message(wanted() && !live() ? 'Audio paused. Tap or press a key to resume.' : '');
  }

  function reconcile(returning = false) {
    const device = ctx;
    if (!device) return;
    clearTimeout(timer);
    mix();
    if (device !== ctx) return;
    if (wanted()) {
      // The page may have returned from a phone call or the back/forward
      // cache. A rejected request on an old device must not mute a retry.
      void device.resume().catch(error => {
        if (ctx !== device || !wanted()) return;
        // A foreground transition alone may not carry user activation.
        // Leave the existing opt-in intact until the next real gesture.
        if (returning && error?.name === 'NotAllowedError') return mix();
        lost();
      });
    } else {
      // Allow the wind and room fades to finish on the audio clock before
      // freezing it. This also keeps short mute/unmute cycles click-free.
      timer = window.setTimeout(() => {
        if (ctx === device && !wanted() && device.state === 'running') {
          void device.suspend().catch(() => {});
        }
      }, 560);
    }
  }

  // A phone can interrupt an already opted-in device while the page
  // stays visible. Resume only that device, never create one here.
  function wake(event: PointerEvent | KeyboardEvent) {
    if (!event.isTrusted || !ctx || !wanted() || ctx.state === 'running' || ctx.state === 'closed') return;
    if ('key' in event ? event.repeat || event.metaKey || event.altKey || event.ctrlKey :
        event.button !== 0 || !event.isPrimary) return;
    if (event.target instanceof Element && event.target.closest(
      '#field-sheet[data-page=sound] #sheet-options, label')) return;
    reconcile();
  }
  window.addEventListener('pointerup', wake, true);
  window.addEventListener('keydown', wake, true);

  sound.onchange = music.onchange = event => {
    try {
      if ((event.target as HTMLInputElement).checked) {
        if (!ctx) {
          ctx = new AudioContext();
          ctx.onstatechange = mix;
        }
        output ??= createOutput(ctx);
        if (sound.checked) foley ??= createFoley(ctx, output);
        if (music.checked) score ??= createScore(ctx, output);
      }
      reconcile();
      if (event.target === sound && sound.checked) foley?.relay();
    } catch {
      lost();
    }
  };
  volume.oninput = () => {
    document.getElementById('gain-readout')!.textContent = volume.value + '%';
    reconcile();
  };
  document.addEventListener('visibilitychange', () => reconcile(true));
  window.addEventListener('pagehide', () => { leaving = true; reconcile(); });
  window.addEventListener('pageshow', () => { leaving = false; reconcile(true); });

  const relay = () => foley?.relay();
  document.getElementById('display')!.addEventListener('click', relay);
  return {
    relay,
    listen(open: boolean) {
      if (listening === open) return;
      listening = open;
      sync();
    },
    reset() {
      listening = false;
      cue = undefined;
      foley?.clear();
      score?.clear();
      mix();
    },
    bump: () => foley?.bump(),
    turn(before: PlayerView, lines: Entry[], action: PlayerAction['type'], now: PlayerView,
      sample?: SampleChange, arrived = false) {
      // Navigation never masks an event and never sounds on a mere map
      // selection, restore, or detour to consult a record.
      cue = accent(before, now, lines, sample) ?? (arrived && action === 'MOVE' ? 'arrival' : undefined);
      sync(cue);
      const moved = action === 'MOVE' && (before.player.pos.x !== now.player.pos.x || before.player.pos.y !== now.player.pos.y);
      score?.stride(moved && !cue);
      score?.exposure(!now.ended && coldStrikeNext(now));
      foley?.turn(lines, action, before.powerOn, now, sample, now.player.hp < before.player.hp);
      return cue;
    },
  };
}
