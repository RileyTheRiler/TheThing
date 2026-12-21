import type { CrewId } from '../sim/types';
import { checkIn, type Connection } from './interviews';
import type { Caption } from './field-line';
import { type FieldDesk, contact, persons } from './field-data';
import { button, link } from './sheet';
import { pad } from './watch';

// The headline and both names come from a single public line. In
// particular, never attach someone nearby to an anonymous sound or trace.
export function dispatches(desk: FieldDesk, signal: Caption, talk: (id: CrewId) => void, status: () => void,
    compare: (pair: Connection, back: () => void) => void) {
  const data = desk.read();
  const { view, recent } = data;
  const entry = signal.entry;
  const { leave } = desk;
  const names = [entry?.subjectId, entry?.partnerId].flatMap(id => {
    const member = contact(view, id);
    return member && !member.isPlayer ? [member] : [];
  });
  const reach = persons(data);
  const trace = recent.some(e => e.turn === view.turn && (e.type === 'EVIDENCE_FOUND' ||
    (e.type === 'OBSERVE' && e.channel === 'PHYSICAL')));
  const death = entry?.type === 'DEATH' && view.deathReports.find(d =>
    d.victimId === entry.subjectId && d.turn === entry.turn);
  const station = !view.powerOn || view.hypothermia.active || entry?.type === 'SABOTAGE' ||
    entry?.type === 'REPAIR' || entry?.type === 'THERMAL';
  const conversation = checkIn(entry);
  const back = () => dispatches(desk, signal, talk, status, compare);
  const message = death ? death.message : entry?.event?.message ?? entry?.message ?? signal.text;
  const alert = entry?.category === 'Alerts';
  desk.show({
    kind: 'dispatch', title: conversation ? 'Within earshot' : signal.source, alert,
    tag: 'Field report · T' + pad(view.turn), message,
    face: names.length === 1 ? names[0]!.id : undefined,
    choices: [
      ...names.map(m => {
        const nearby = reach.includes(m);
        const open = nearby ? () => talk(m.id) : () => desk.profile(m.id, back);
        const text = nearby ? 'Talk to ' + m.name : m.name + ' · File';
        return { ...link('contact-' + m.id, text, open), face: names.length > 1 ? m.id : undefined };
      }),
      conversation && link('pair', 'Compare accounts', () => compare(conversation, back)),
      station && link('status', 'Station readings', status),
      trace && link('traces', 'Inspect traces', leave(() => button('traces').click())),
      link('record', 'Timeline', leave(() => desk.review(view.turn))),
      link('map', 'Back to map', desk.close),
    ],
  });
}
