import type { Direction } from '../sim/types';
import { strideTime } from './motion';

export type Gesture = { kind: 'route' }
  | { kind: 'key'; key: string; dir: Direction }
  | { kind: 'pointer'; id: number; button: HTMLButtonElement; dir: Direction };

const keyId = (e: KeyboardEvent) => e.code || e.key;
function consume(event: Event) {
  event.preventDefault();
  event.stopImmediatePropagation();
}

export const holdTime = 350;

// A suspended page can wake with a timeout already due and a release
// still waiting in the input queue. A missed stride expires the gesture.
// Use wall time here because the animation clock can pause during sleep.
export function walkTimer(delay: number, fire: () => void, expire: () => void) {
  const started = Date.now();
  return window.setTimeout(() => {
    const elapsed = Date.now() - started;
    if (elapsed < 0 || elapsed >= delay + strideTime) expire();
    else fire();
  }, delay);
}

// A tap still uses the original native click. Only a deliberate hold takes
// ownership of the pointer, including the click generated on release.
// Ignore a consumed key through keyup, never the next fresh press.
export function bindWalking(ready: () => boolean, active: () => Gesture | undefined,
  start: (gesture: Gesture) => void, interrupt: () => void, release: () => void) {
  type Press = Extract<Gesture, { kind: 'pointer' }>;
  let press: Press | undefined;
  let delay: number | undefined;
  const consumed = new Set<number>();
  let released: number | undefined;
  const keys = new Set<string>();

  function cancelPress(swallow = true) {
    if (swallow && press) consumed.add(press.id);
    press = undefined;
    window.clearTimeout(delay);
  }
  function cancel() {
    cancelPress();
    if (active()) interrupt();
  }
  function held() {
    const run = active();
    return run?.kind === 'pointer' ? run : press;
  }
  function outside(e: PointerEvent, button: HTMLButtonElement) {
    const r = button.getBoundingClientRect();
    return e.clientX < r.left || e.clientY < r.top || e.clientX >= r.right || e.clientY >= r.bottom;
  }

  window.addEventListener('pointerdown', e => {
    released = undefined;
    consumed.delete(e.pointerId);
    if (active() || press) {
      consumed.add(e.pointerId);
      consume(e);
      cancel();
      return;
    }
    const button = e.target;
    if (!e.isPrimary || e.button !== 0 || !(button instanceof HTMLButtonElement)
      || !button.matches('.directions button:enabled') || !ready()) return;
    const pending: Press = { kind: 'pointer', id: e.pointerId, button,
      dir: button.dataset.key!.toUpperCase() as Direction };
    press = pending;
    if (button.hasPointerCapture(e.pointerId) || e.isTrusted) button.setPointerCapture(e.pointerId);
    delay = walkTimer(holdTime, () => {
      if (press !== pending) return;
      cancelPress();
      if (ready() && !button.disabled) start(pending);
    }, cancel);
  }, true);
  window.addEventListener('pointermove', e => {
    const p = held();
    if (p?.id === e.pointerId && outside(e, p.button)) cancel();
  }, true);
  window.addEventListener('pointerup', e => {
    const p = held();
    if (p?.id === e.pointerId) {
      if (press) cancelPress(outside(e, p.button));
      else release();
    }
    if (consumed.delete(e.pointerId)) released = e.pointerId;
  }, true);
  const lost = (e: PointerEvent) => {
    if (held()?.id === e.pointerId) cancel();
  };
  window.addEventListener('pointercancel', e => {
    lost(e);
    consumed.delete(e.pointerId);
  }, true);
  window.addEventListener('lostpointercapture', lost, true);
  window.addEventListener('click', e => {
    // Older engines send a MouseEvent without an id for a touch click.
    // Keyboard and assistive activation have detail 0 and remain independent.
    if (released !== undefined && e.detail && (!('pointerId' in e) || e.pointerId === released)) {
      released = undefined;
      consume(e);
    } else if (active() || press) {
      consume(e);
      cancel();
    }
  }, true);

  window.addEventListener('keydown', e => {
    const run = active(), id = keyId(e);
    if (!e.repeat) keys.delete(id);
    if (e.repeat && (keys.has(id) || (run?.kind === 'key' && run.key === id))) return consume(e);
    if (!run && !press) return;
    keys.add(id);
    consume(e);
    cancel();
  }, true);
  window.addEventListener('keyup', e => {
    const run = active(), id = keyId(e);
    if (keys.delete(id)) consume(e);
    if (run?.kind === 'key' && run.key === id) release();
  }, true);

  window.addEventListener('blur', cancel);
  window.addEventListener('pagehide', cancel);
  window.addEventListener('resize', cancel);
  window.addEventListener('wheel', cancel, { passive: true });
  document.addEventListener('visibilitychange', cancel);
  document.addEventListener('freeze', cancel);
  document.addEventListener('resume', cancel);
  document.addEventListener('beforetoggle', e => {
    if (e.target instanceof HTMLDialogElement && e.newState === 'open') cancel();
  }, true);

  return {
    cancelPress,
    hold(e: KeyboardEvent, dir: Direction) {
      if (!ready()) return false;
      start({ kind: 'key', key: keyId(e), dir });
      return true;
    },
  };
}
