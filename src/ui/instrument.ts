import { WIRE_READY_TEMP } from '../sim/bloodTest';
import type { PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { portrait } from './cast';
import { stillFrames, onMotionChange } from './motion';
import type { SampleChange } from './sample';
import { pad } from './watch';

export function createInstrument(open: (id: CrewId) => void) {
  const element = (id: string) => document.getElementById(id)!;
  const strip = element('sample');
  const file = element('sample-file');
  const record = element('lab-record');
  const pic = file.querySelector<HTMLElement>('.photo')!;
  const wire = element('wire') as HTMLMeterElement;
  wire.max = WIRE_READY_TEMP;
  let flash: Animation | undefined;
  const cancel = () => { flash?.cancel(); flash = undefined; };
  onMotionChange(cancel);
  document.addEventListener('visibilitychange', cancel);
  const relay = strip.querySelector('.sample-dial')!;
  const name = element('sample-name');
  const stamp = element('sample-stamp');
  const state = element('sample-state');
  const reading = element('sample-reading');

  return function drawSample(view: PlayerView, change?: SampleChange) {
    cancel();
    const test = view.bloodTest;
    const subject = view.crew.find(m => m.id === test.targetId);
    const temp = test.wireTemp + ' / ' + WIRE_READY_TEMP + '°C';
    wire.value = test.wireTemp;
    wire.setAttribute('aria-valuetext', temp);
    element('heat').textContent = temp;
    element('phase').textContent = (subject ? subject.name + ' / ' : '') + test.phase;
    element('phase').classList.toggle('ready', test.phase === 'READY');

    // Retain only the most recent filed result here. The full series stays
    // in the notebook. Restored tapes show a stamp without a fresh pulse.
    const latest = view.crew.filter(m => m.bloodTest).sort((a, b) => b.bloodTest!.turn - a.bloodTest!.turn)[0];
    const last = latest?.bloodTest;
    record.hidden = !latest || !last;
    record.onclick = latest ? () => open(latest.id) : null;
    record.textContent = last ? 'Last test · T' + pad(last.turn) + ' / ' + latest!.name +
      (last.verdict === 'THING' ? ' + Positive' : ' − Negative then') + ' ↗' : '';

    const restored = last?.turn === view.turn ? latest : undefined;
    const person = subject ?? (change ? view.crew.find(m => m.id === change.subject) : restored);
    strip.hidden = !person;
    if (!person) {
      name.textContent = stamp.textContent = state.textContent = reading.textContent = '';
      pic.style.backgroundPosition = '';
      file.removeAttribute('aria-label');
      file.onclick = null;
      strip.style.removeProperty('--level');
      delete strip.dataset.phase;
      return;
    }
    let mode: string = test.phase;
    let label = change?.kind === 'cooled' ? 'Cooled' : mode;
    let value = test.wireTemp + '/' + WIRE_READY_TEMP + '°C';
    if (!subject) {
      const verdict = change ? change.verdict : restored?.bloodTest?.verdict;
      mode = verdict === 'THING' ? 'POSITIVE' : verdict === 'HUMAN' ? 'NEGATIVE' : 'STOPPED';
      label = mode === 'POSITIVE' ? '+ Positive' : mode === 'NEGATIVE' ? '− Negative' : 'Stopped';
      value = mode === 'STOPPED' ? 'No result' : 'T' + pad(view.turn) + (mode === 'NEGATIVE' ? ' only' : ' exposed');
    }
    strip.dataset.phase = mode;
    strip.style.setProperty('--level', (wire.value / wire.max * 100) + '%');
    portrait(pic, person.id);
    file.setAttribute('aria-label', 'Open ' + person.name + ' file · blood sample');
    file.onclick = () => open(person.id);
    stamp.textContent = subject && test.startedTurn != null ? 'Draw T' + pad(test.startedTurn) : 'Sample';
    name.textContent = person.name + ' ↗';
    state.textContent = label;
    reading.textContent = value;
    if (change && !stillFrames() && !document.hidden) {
      flash = relay.animate([{ boxShadow: 'inset 0 0 16px var(--lamp)' }, { boxShadow: 'none' }],
        { duration: 460, easing: 'ease-out' });
    }
  };
}
