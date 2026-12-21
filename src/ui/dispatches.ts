import type { DeathReport, TrackView } from '../sim/perception';
import type { Coord, CrewId } from '../sim/types';
import { checkIn, type Connection } from './interviews';
import type { Caption } from './field-line';
import { type FieldDesk, contact, persons } from './field-data';
import { arrows, bearings, printAge } from './field';
import { button, link } from './sheet';
import { pad, position, sectorName, type Entry } from './watch';
import { chart } from './navigation';
import { reportText } from './encounter';
import { visibleThreat } from './pursuit';
import { routeNote, sightingRoute } from './sightings';
import { imprint } from './traces';

// Only the reported location. Never extend the path in the direction
// of a print, assign a name to it or join up separate tracks.
function site(desk: FieldDesk, point: Coord, what: 'scene' | 'trace' | 'print') {
  const data = desk.read();
  const { view, walking, available } = data;
  if (view.ended || visibleThreat(view) || view.bloodTest.targetId) return;
  const pos = { x: point.x, y: point.y };
  const names = { scene: 'Reported location', trace: 'Physical trace', print: 'Boot print' };
  const goal = { pos, label: names[what] + ' · T' + pad(view.turn) };
  const route = chart(view, available, goal);
  if (!route?.next) return;
  const start = walking && !route.next.unlock;
  const verb = route.path.length === 1 ? 'Step' : 'Walk';
  const title = start ? verb + ' to the ' + what : 'Mark the spot';
  const choice = link('scene', title, desk.leave(() => desk.route(goal, start)),
    position(pos) + ' · ' + route.distance);
  return { choice, tip: routeNote(data, route.name, start) };
}

function closeUp(desk: FieldDesk, print: TrackView) {
  const { view } = desk.read();
  if (!view.tracks.includes(print) || print.mine || view.ended) return;
  const title = print.tread === 'BLOOD' ? 'Blood prints' : 'Snow prints';
  const display = document.createElement('div');
  display.className = 'boot-mark';
  const sample = imprint(print);
  if (sample) display.append(sample);
  const words = document.createElement('div');
  const label = document.createElement('b');
  label.textContent = arrows[print.dir] + ' Heading ' + bearings[print.dir];
  const age = document.createElement('span');
  age.textContent = printAge(print.age) + ' · Owner unknown';
  words.append(label, age);
  display.append(words);
  const response = site(desk, print, 'print');
  desk.show({
    kind: 'print', title, tag: 'In sight · T' + pad(view.turn),
    sub: sectorName(print) + ' · ' + position(print), extra: display, tip: response?.tip,
    choices: [
      response?.choice,
      link('traces', 'All traces', desk.leave(() => button('traces').click())),
      link('map', 'Back to map', desk.close),
    ],
  });
}

// Offer one response to the headline, never an association between
// anonymous evidence and the nearest coat.
function lead(desk: FieldDesk, entry?: Entry, death?: DeathReport) {
  const { view, available, powerGoal } = desk.read();
  if (!entry || entry.turn !== view.turn || view.ended || visibleThreat(view) || view.bloodTest.targetId) return;
  if (!view.powerOn && powerGoal && (entry.type === 'SABOTAGE' || entry.type === 'THERMAL')) {
    const route = chart(view, available, { room: powerGoal });
    if (route?.next) return { choice: link('power', 'Route to ' + route.name, () => desk.destination(powerGoal),
      route.distance + ' on foot', 'primary'), tip: undefined };
  }
  if (entry.type === 'OBSERVE' && entry.channel === 'PHYSICAL') {
    const m = contact(view, entry.subjectId);
    if (m && m.inSight && !m.isPlayer && !m.exposed) return sightingRoute(desk, m);
  }
  if (death) return site(desk, death.location.pos, 'scene');
  if (entry.type === 'EVIDENCE_FOUND') {
    const trace = view.evidence.find(e => e.id === entry.event?.evidenceId && e.visibleNow);
    if (trace) return site(desk, trace, 'trace');
  }
}

// The headline and both names come from a single public line. In
// particular, never attach someone nearby to an anonymous sound or trace.
export function dispatches(desk: FieldDesk, signal: Caption, talk: (id: CrewId) => void, status: () => void,
    compare: (pair: Connection, back: () => void) => void) {
  if (signal.print) return closeUp(desk, signal.print);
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
  const death = view.deathReports.find(d => entry?.type === 'DEATH' &&
    d.victimId === entry.subjectId && d.turn === entry.turn);
  const station = !view.powerOn || view.hypothermia.active || entry?.type === 'SABOTAGE' ||
    entry?.type === 'REPAIR' || entry?.type === 'THERMAL';
  const conversation = checkIn(entry);
  const back = () => dispatches(desk, signal, talk, status, compare);
  const combat = entry?.type === 'ATTACK' || entry?.type === 'ASSIMILATION';
  const headline = death ? death.message : combat ? signal.text : entry?.event?.message ?? entry?.message ?? signal.text;
  const message = signal.related ? reportText(signal.related) + '\n' + headline : headline;
  const alert = entry?.category === 'Alerts';
  const response = lead(desk, entry, death);
  desk.show({
    kind: 'dispatch', title: conversation ? 'Within earshot' : signal.source, alert,
    tag: 'Field report · T' + pad(view.turn), message,
    face: names.length === 1 ? names[0]!.id : undefined, tip: response?.tip,
    choices: [
      response?.choice,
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
