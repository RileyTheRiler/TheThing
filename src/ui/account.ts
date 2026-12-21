import type { CrewStatement } from '../sim/types';
import { type FieldDesk, type FieldReading, chapter, contact } from './field-data';
import { type Choice, link } from './sheet';
import { station } from './station';
import { pad, sectorName, type Entry } from './watch';

// The first incident offers one optional lead. No task flags, clocks or
// scripted outcomes. Skip the hint if the player already went there.
export function suggestLab(data: FieldReading) {
  const { view } = data;
  return chapter(data) === 0 && data.questioned && view.player.room === 'rec_room' &&
    view.roomVisits.lab === undefined && view.powerOn && !view.hypothermia.active &&
    !view.crew.some(m => m.inSight && m.exposed && m.alive);
}

// Optional destinations for the three independent watches. A visit,
// active emergency or player choice supersedes the opening suggestion.
export function firstStop(data: FieldReading) {
  const { view } = data;
  if (view.ended || !view.powerOn || view.hypothermia.active || view.bloodTest.targetId ||
      view.crew.some(m => m.inSight && m.exposed && m.alive)) return;
  const i = chapter(data);
  if (i === 1 && view.roomVisits.radio_room === undefined) return 'radio_room';
  if (i === 2 && view.roomVisits.generator === undefined) return 'generator';
  if (suggestLab(data)) return 'lab';
}

export function said({ view }: FieldReading, line?: Entry) {
  const speaker = contact(view, line?.subjectId);
  if (!speaker || line?.type !== 'INTERROGATE') return;
  return speaker.statements.find(s => s.speakerId === speaker.id && s.turn === line.turn && line.message.endsWith(s.text));
}

// Show the speaker's words beside the actual sighting at the time described.
// An old save has gaps. A room named in testimony is never a sighting.
export function checkStory(desk: FieldDesk, claim: CrewStatement, back: () => void,
    named: (id: CrewStatement['speakerId'], restore: () => void) => Choice | undefined) {
  const data = desk.read();
  const id = claim.speakerId;
  const speaker = contact(data.view, id);
  if (!speaker || !speaker.statements.includes(claim)) return;
  const about = claim.aboutTurn;
  const frame = desk.sighting(about);
  const witness = frame?.contacts.find(c => c.id === id);
  const conflict = [...speaker.contradictions].reverse().find(c => c.aboutTurn === about);
  const name = speaker.name;
  const place = station.rooms.find(r => r.id === claim.claimedRoom)?.name ?? 'Corridor';
  const companions = claim.claimedCompanions.map(c => contact(data.view, c)?.name).filter(Boolean);
  const details = document.createElement('div');
  details.className = 'story';
  function row(label: string, value: string) {
    const dt = document.createElement('b'), dd = document.createElement('span');
    dt.textContent = label;
    dd.textContent = value;
    details.append(dt, dd);
  }
  row('What ' + name + ' said', [place, companions.length ? 'with ' + companions.join(', ') : 'no companions named'].join(' · '));
  const spotted = witness && sectorName(witness.pos);
  const position = frame && sectorName(frame.pos);
  const together = spotted === position && position !== 'Corridor';
  row('What you saw', spotted ? 'You saw ' + name + ' in the ' + spotted + '.' +
    (!together && claim.claimedCompanions.some(c => contact(data.view, c)?.isPlayer) ? ' You were in the ' + position + '.' : '')
    : frame ? name + ' was out of sight.' : 'No sighting saved for this time.');
  if (conflict) row('Conflict on file', conflict.message);
  const lead = suggestLab(data);
  const restore = () => checkStory(desk, claim, back, named);
  const people = claim.claimedCompanions.filter(c => c !== id && !contact(data.view, c)?.isPlayer);
  desk.show({
    kind: 'account', title: name + '’s account', face: id,
    tag: 'Check the story', sub: 'About T' + pad(about) + ' · Told T' + pad(claim.turn),
    extra: details, alert: !!conflict, back,
    tip: conflict ? 'A conflict gives you something to investigate.' :
      'Even an imitation can remember a room.',
    choices: [
      lead && link('lab', 'Head to the Lab', () => desk.destination('lab'), 'Plan your walk', 'primary'),
      ...people.map(c => named(c, restore)),
      link('compare', 'All accounts', desk.leave(() => desk.compare(about)), 'Notebook'),
      link('map', 'Back to map', desk.close),
    ],
  });
}
