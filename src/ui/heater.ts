import type { FieldReading } from './field-data';
import { holdTime, walkTimer } from './walking';
import { byId } from './sheet';

// A short press is still a native button click. A deliberate hold can
// repeat Heat only. Never transfer that press to Apply or a new patient.
export function bindHeater(read: () => FieldReading) {
  const panel = byId('field-sheet') as HTMLDialogElement;
  const control = () => panel.querySelector<HTMLButtonElement>('[data-pick=heat]:enabled');
  let session: AbortController | undefined;
  let delay: number | undefined;
  const suppressed = new Set<number>();

  function stop() {
    window.clearTimeout(delay);
    session?.abort();
    session = undefined;
    panel.classList.remove('heating');
  }
  window.addEventListener('click', event => {
    if (!suppressed.size || !event.detail) return;
    if ('pointerId' in event && !suppressed.delete(event.pointerId)) return;
    if (!('pointerId' in event)) suppressed.clear();
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
  window.addEventListener('pointerdown', e => {
    if (session) {
      suppressed.add(e.pointerId);
      stop();
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    suppressed.clear();
    if (!panel.open || panel.dataset.page !== 'wire' || !e.isPrimary || e.button !== 0) return;
    const button = control();
    if (!button || !(e.target instanceof Node) || !button.contains(e.target)) return;
    const id = e.pointerId;
    const bounds = button.getBoundingClientRect();
    let expected = read().view;
    const subject = expected.bloodTest.targetId;
    if (!subject) return;
    session = new AbortController();
    const settings = { signal: session.signal, capture: true };
    // A native click from either pointer is consumed on interruption.
    suppressed.add(id);
    const cancel = () => stop();
    let heating = false;
    function heat() {
      const current = control();
      if (!current || !panel.open || document.hidden || !panel.matches('[open][data-page=wire]') ||
          read().view !== expected || expected.ended || expected.bloodTest.targetId !== subject) return cancel();
      if (!heating) {
        // The choice list will be redrawn. Capture on the stable dialog.
        try { panel.setPointerCapture(id); } catch { return cancel(); }
        heating = true;
        panel.classList.add('heating');
      }
      current.click();
      const next = read().view;
      if (!session || next === expected || !control()) return stop();
      expected = next;
      delay = walkTimer(520, heat, cancel);
    }
    const finish = (event: PointerEvent) => {
      if (event.pointerId !== id) return;
      if (!heating) suppressed.delete(id);
      stop();
    };
    window.addEventListener('pointerup', finish, settings);
    window.addEventListener('pointercancel', cancel, settings);
    panel.addEventListener('lostpointercapture', event => {
      if (event.target === panel && event.pointerId === id) cancel();
    }, settings);
    window.addEventListener('pointermove', event => {
      if (event.pointerId === id && (event.clientX < bounds.left || event.clientY < bounds.top ||
          event.clientX >= bounds.right || event.clientY >= bounds.bottom)) cancel();
    }, settings);
    window.addEventListener('keydown', event => {
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
      cancel();
    }, settings);
    for (const name of ['resize', 'blur', 'pagehide', 'wheel', 'contextmenu']) {
      window.addEventListener(name, cancel, { signal: session.signal });
    }
    for (const name of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(name, cancel, settings);
    panel.addEventListener('beforetoggle', cancel, settings);
    delay = walkTimer(holdTime, heat, cancel);
  }, true);
  return stop;
}
