import type { CrewId, Direction } from '../sim/types';
import { strideTime } from './motion';

interface Anchor { x: number; y: number }
interface Steering {
  stick: HTMLButtonElement;
  compass: HTMLElement;
  grip: (e: PointerEvent) => boolean;
}

export type Gesture = { kind: 'route'; passing?: readonly CrewId[] }
  | { kind: 'key'; key: string; dir: Direction }
  | { kind: 'pointer'; id: number; button: HTMLButtonElement; dir: Direction; anchor?: Anchor };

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
export function bindWalking(pointerReady: () => boolean, active: () => Gesture | undefined,
  start: (gesture: Gesture) => boolean, interrupt: () => void, release: () => void, pad: Steering) {
  type Finger = Extract<Gesture, { kind: 'pointer' }>;
  type Press = Finger | { kind: 'stick'; id: number; button: HTMLButtonElement; anchor?: Anchor };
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

  // A press on the centre of the field pad is inert until it has a
  // deliberate direction. Read the current thumb position, never a queue
  // of earlier swipes. Returning to centre ends this particular gesture.
  function steer(e: PointerEvent, p: Press) {
    const b = p.button.getBoundingClientRect();
    const origin = p.anchor ?? { x: b.left + b.width/2, y: b.top + b.height/2 };
    const x = e.clientX - origin.x, y = e.clientY - origin.y;
    const dx = Math.abs(x), dy = Math.abs(y);
    const reach = Math.max(dx,dy);
    if (!pointerReady() || p.button.hidden || reach > (p.anchor ? 164 : b.width*2.15)) return cancel();
    if (reach < (p.anchor ? 41 : b.width) * (press ? .64 : .34)) {
      if (!press) release();
      return;
    }
    if (Math.max(dx,dy) < Math.min(dx,dy)*1.12) return;
    const dir = dx > dy ? (x > 0 ? 'E' : 'W') : (y > 0 ? 'S' : 'N');
    p.button.dataset.steer = dir;
    if (p.anchor) {
      pad.compass.dataset.heading = dir;
      pad.compass.hidden = false;
    }
    if (p.kind === 'stick') {
      cancelPress();
      if (!start({ ...p, kind: 'pointer', dir })) {
        delete p.button.dataset.steer;
        pad.compass.hidden = true;
      }
    } else p.dir = dir;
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
    if (!e.isPrimary || e.button !== 0) return;
    if (button instanceof HTMLCanvasElement && pad.grip(e) && pointerReady()) {
      // Anchor to the down point on the painted coat, never to a camera
      // or tile that may be moving under the same finger.
      if (e.isTrusted) button.setPointerCapture(e.pointerId);
      const bounds = pad.compass.parentElement!.getBoundingClientRect();
      pad.compass.style.left = e.clientX - bounds.left + 'px';
      pad.compass.style.top = e.clientY - bounds.top + 'px';
      press = { kind: 'stick', id: e.pointerId, button: pad.stick, anchor: { x: e.clientX, y: e.clientY } };
      return;
    }
    if (!(button instanceof HTMLButtonElement)
      || !button.matches('.directions button:enabled, #field-stick') || !pointerReady()) return;
    if (button.hasPointerCapture(e.pointerId) || e.isTrusted) button.setPointerCapture(e.pointerId);
    if (button.id === 'field-stick') {
      press = { kind: 'stick', id: e.pointerId, button };
      return;
    }
    const pending: Finger = { kind: 'pointer', id: e.pointerId, button,
      dir: button.dataset.key!.toUpperCase() as Direction };
    press = pending;
    delay = walkTimer(button.closest('#field-steer') ? strideTime : holdTime, () => {
      if (press !== pending) return;
      cancelPress();
      if (pointerReady() && !button.disabled) start(pending);
    }, cancel);
  }, true);
  window.addEventListener('pointermove', e => {
    const p = held();
    if (p?.id !== e.pointerId) return;
    if (p.button === pad.stick) steer(e, p);
    else if (outside(e, p.button)) cancel();
  }, true);
  window.addEventListener('pointerup', e => {
    const p = held();
    if (p?.id === e.pointerId) {
      if (press) cancelPress(p.anchor ? Math.hypot(e.clientX-p.anchor.x, e.clientY-p.anchor.y) > 12 : outside(e, p.button));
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
      return start({ kind: 'key', key: keyId(e), dir });
    },
  };
}
