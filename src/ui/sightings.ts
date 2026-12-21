import type { CrewId } from '../sim/types';
import { locationRecord } from './dossier';
import { type FieldDesk, contact, persons } from './field-data';
import { chart } from './navigation';
import { link } from './sheet';
import { pad, position, sectorName } from './watch';

// A pin is fixed at the time of the sighting. It never follows the crew,
// even if they return to view on the very next step.
export function sightings(desk: FieldDesk, talk: (id: CrewId) => void, files: () => void) {
  const { read, show, leave } = desk;
  function list() {
    const { view } = read();
    const people = view.crew.flatMap(m => {
      if (m.isPlayer || !m.alive) return [];
      const record = locationRecord(view, m);
      if (!record) return [];
      const cold = !m.inSight && m.lastSeen?.searched;
      const label = m.inReach ? 'In reach' : m.inSight ? 'In sight'
        : (cold ? 'Trail cold' : sectorName(record.pos)) + ' · T' + pad(record.turn);
      return [{ m, label, turn: record.turn, cold: !!cold }];
    }).sort((a, b) => Number(a.cold) - Number(b.cold) || b.turn - a.turn);
    show({
      kind: 'sightings', tag: 'Casebook', title: 'Find crew',
      message: people.length ? 'Choose someone to check their last sighting.' : 'No sightings on file for the living crew.',
      choices: [
        ...people.map(({ m, label }) => ({ ...link(m.id, m.name, () => visit(m.id, list), label), face: m.id })),
        link('files', 'All crew files', files),
        link('map', 'Station plan', leave(() => desk.plan())),
      ],
    });
  }

  function visit(id: CrewId, back?: () => void) {
    const data = read();
    const { view, available, walking } = data;
    const m = contact(view, id);
    if (!m || m.isPlayer) return;
    const record = locationRecord(view, m);
    if (!record || !m.alive) return desk.profile(id, back);
    if (view.ended) return;
    const { pos, turn, label } = record;
    const near = persons(data).includes(m);
    const cold = !m.inSight && m.lastSeen?.searched;
    const goal = { pos: { ...pos }, label: m.name + ' · ' + label };
    const route = !near && !cold && chart(view, available, goal);
    const depart = walking && !!route && !route.next?.unlock;
    const meet = depart && m.inSight && !m.exposed && !view.bloodTest.targetId;
    const file = link('file', 'Open file', () => desk.profile(id, () => visit(id, back)));
    const message = near ? 'Close enough to talk.' : meet
      ? 'Walk toward ' + m.name + '. You’ll stop if you lose sight of them.'
      : m.inSight ? 'You can see ' + m.name + ' from here.'
      : cold ? 'You’ve already checked that spot. The trail is cold.' : 'The crew can move. This is where you last saw ' + m.name + '.';
    show({
      kind: 'sighting', tag: label, title: m.name, face: id, back,
      sub: sectorName(pos) + ' · ' + position(pos), message, alert: m.exposed,
      choices: [
        near && link('talk', 'Talk to ' + m.name, () => talk(id), undefined, 'primary'),
        route && route.next && link('follow', meet ? 'Walk over to talk' : depart ? 'Walk to this spot' : 'Mark this spot',
          leave(() => meet ? desk.approach(goal, id) : desk.route(goal, depart)), route.distance, 'primary'),
        file,
        link('record', 'Timeline', leave(() => desk.review(turn)), 'T' + pad(turn)),
      ],
      tip: m.exposed ? 'Exposed. You can be hurt approaching.' : undefined,
    });
  }
  return { list, visit };
}
