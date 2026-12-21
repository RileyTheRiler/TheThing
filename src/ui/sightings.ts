import type { CrewDossier } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { locationRecord } from './dossier';
import { type FieldDesk, type FieldReading, contact, persons, seenCrew } from './field-data';
import { chart } from './navigation';
import { link } from './sheet';
import { pad, position, sectorName } from './watch';

// This warning is about the number in sight, never who they are.
export function routeNote({ view, walk }: FieldReading, name: string, start: boolean) {
  if (start && seenCrew(view).length === 1) return 'Only one other person in sight. You can be hurt on the way.';
  if (walk?.next && walk.name !== name) return 'This replaces your route to ' + walk.name + '.';
}

// The file and a fresh eyewitness report use the same fixed spot and
// the same interrupted approach. A lost contact never redirects a walk.
export function sightingRoute(desk: FieldDesk, m: CrewDossier) {
  const data = desk.read();
  const { view, available, walking } = data;
  const record = locationRecord(view, m);
  if (!record || !m.alive || view.ended || persons(data).includes(m) || !m.inSight && m.lastSeen?.searched) return;
  const goal = { pos: { ...record.pos }, label: m.name + ' · ' + record.label };
  const route = chart(view, available, goal);
  if (!route?.next) return;
  const depart = walking && !route.next.unlock;
  const meet = depart && m.inSight && !m.exposed && !view.bloodTest.targetId;
  const label = meet ? 'Walk over to talk' : depart ? 'Walk to this spot' : 'Mark this spot';
  return { meet, tip: routeNote(data, route.name, depart), choice: link('follow', label, desk.leave(() =>
    meet ? desk.approach(goal, m.id) : desk.route(goal, depart)), route.distance, 'primary') };
}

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
    const { view } = data;
    const m = contact(view, id);
    if (!m || m.isPlayer) return;
    const record = locationRecord(view, m);
    if (!record || !m.alive) return desk.profile(id, back);
    if (view.ended) return;
    const { pos, turn, label } = record;
    const near = persons(data).includes(m);
    const cold = !m.inSight && m.lastSeen?.searched;
    const route = sightingRoute(desk, m);
    const file = link('file', 'Open file', () => desk.profile(id, () => visit(id, back)));
    const message = near ? 'Close enough to talk.' : route?.meet
      ? 'Walk toward ' + m.name + '. You’ll stop if you lose sight of them.'
      : m.inSight ? 'You can see ' + m.name + ' from here.'
      : cold ? 'You’ve already checked that spot. The trail is cold.' : 'The crew can move. This is where you last saw ' + m.name + '.';
    show({
      kind: 'sighting', tag: label, title: m.name, face: id, back,
      sub: sectorName(pos) + ' · ' + position(pos), message, alert: m.exposed,
      choices: [
        near && link('talk', 'Talk to ' + m.name, () => talk(id), undefined, 'primary'),
        route?.choice,
        file,
        link('record', 'Timeline', leave(() => desk.review(turn)), 'T' + pad(turn)),
      ],
      tip: m.exposed ? 'Exposed. You can be hurt approaching.' : route?.tip,
    });
  }
  return { list, visit };
}
