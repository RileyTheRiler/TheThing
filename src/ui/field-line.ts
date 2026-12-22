import type { PlayerAction } from '../sim/environment';
import type { PlayerView } from '../sim/perception';
import type { CrewId, RoomId } from '../sim/types';
import { chapter, contact, introText, persons, seenCrew, type FieldReading } from './field-data';
import { visibleThreat, type Accent } from './pursuit';
import type { SampleChange } from './sample';
import { pad, position, sectorName, type Entry } from './watch';
import { bulletinText, incoming, reportText, urgentReport } from './encounter';
import { firstStop, suggestLab } from './account';
import { instrument } from './equipment';
import { arrows, bearings } from './field';
import { contacts, trackLabel } from './notice';

export type Pace = { moving: boolean; routed?: boolean; reason: string; recorded: boolean; warning?: string };
export type Caption = {
  source: string;
  text: string;
  kind: 'guide' | 'talk' | 'fight' | 'wire' | 'travel' | 'here' | 'vent' | 'record' | 'station' | 'finish' | 'destination' | 'equipment';
  print?: PlayerView['tracks'][number];
  sample?: SampleChange;
  face?: CrewId;
  group?: CrewId[];
  entry?: Entry;
  related?: Entry;
  room?: RoomId;
};

const headlines: Record<Accent, string> = {
  arrival: 'Arrived', sighting: 'In sight', overheard: 'Overheard',
  withdraw: 'Contact', question: 'Statement', look: 'Observation', online: 'Radio online',
  danger: 'Danger', alarm: 'Alert', dark: 'Power lost', power: 'Power restored',
  evidence: 'Evidence', conflict: 'New lead', sample: 'Sample taken', ready: 'Wire ready',
  clear: 'Negative test', radio: 'Rescue', loss: 'Watch closed', return: 'Watch closed',
};

function event(data: FieldReading, entry: Entry, cue?: Accent): Caption {
  const who = contact(data.view, entry.subjectId);
  const subject = who && !who.isPlayer ? who : undefined;
  const source = entry.partnerId ? 'Overheard' : entry.type === 'DEATH' ? 'Death reported' :
    entry.type === 'OBSERVE' && entry.channel === 'PHYSICAL' ? 'Witnessed' : cue ? headlines[cue] :
    entry.type === 'DOOR' ? 'Door' : entry.category;
  const reply = entry.type === 'INTERROGATE' && subject;
  const text = reply ? reportText(entry).replace(reply.name + ': ', '') : bulletinText(data.view, entry);
  return { source: reply ? reply.name : source, entry,
    text,
    face: subject?.id, kind: 'record' };
}

// One headline from the latest public changes. Full concurrent reports
// live in Timeline and are never inferred from where people used to be.
export function heard(data: FieldReading, before: PlayerView, action: PlayerAction, cue?: Accent,
    sample?: SampleChange): Caption | undefined {
  const { view, recent } = data;
  if (view.ended) return;
  const list = recent.filter(e => e.turn === view.turn);
  const attacks = incoming(list, view);
  const direct = attacks[0];
  if (cue === 'withdraw') {
    const former = visibleThreat(before);
    const death = list.find(e => e.type === 'DEATH' && e.subjectId === former?.id);
    if (death) {
      const reading = event(data, death);
      const note = view.deathReports.find(d => d.turn === death.turn && d.victimId === former?.id);
      // One exchange can end a fight and cost HP. Never infer the
      // source of the injury from the names in a different report.
      if (before.player.hp !== view.player.hp) {
        reading.source = 'Your HP ' + before.player.hp + ' → ' + view.player.hp;
        if (note?.witnessed && note.cause) reading.text = note.cause;
        if (direct) {
          reading.related = direct;
          reading.text = reportText(direct) + ' ' + reading.text;
        }
      }
      return reading;
    }
    if (former && !contact(view, former.id)?.inSight) return {
      source: 'Out of sight', face: former.id, text: 'You lost sight of ' + former.name + '.', kind: 'record',
    };
  }
  const alert = direct || urgentReport(list);
  // A negative gets its own result sheet. Keep simultaneous news visible
  // on the map after the sheet closes. A positive still leads the fight.
  const cleared = sample?.verdict === 'HUMAN' && contact(view, sample.subject);
  const result = list.find(e => e.type === 'BLOOD_TEST_RESULT');
  const priority = (cleared ? undefined : result) ?? alert
    ?? list.find(e => e.type === 'CONTRADICTION' || e.type === 'TELL')
    ?? list.find(e => e.type === 'OBSERVE' && e.channel === 'PHYSICAL')
    ?? list.find(e => e.partnerId)
    ?? list.find(e => e.type === 'EVIDENCE_FOUND')
    ?? list.find(e => e !== result && e.category === 'Evidence');
  if (priority?.type === 'INTERROGATE' && suggestLab(data)) return;
  if (priority) {
    const traded = action.type === 'ATTACK' && before.player.hp > view.player.hp;
    if (priority === direct && (attacks.length > 1 || traded)) {
      const source = traded ? 'Your HP ' + before.player.hp + ' → ' + view.player.hp + ' overall'
        : 'Danger · ' + attacks.length + ' attacks';
      return { kind: 'record', source,
        text: attacks.map(reportText).join(' '), entry: priority };
    }
    return event(data, priority, cleared && cue === 'clear' ? undefined : cue);
  }
  if (cleared) {
    const nearby = persons(data).filter(m => m !== cleared);
    const next = nearby.length === 1 ? nearby[0]!.name + ' is in reach.' : 'Check other sightings.';
    return { source: cleared.name + ' · T' + pad(view.turn), text: 'Negative test. ' + next,
      face: cleared.id, kind: 'wire', sample };
  }
  if (view.powerOn !== before.powerOn) return {
    source: 'Station', text: view.powerOn ? 'Power restored.' : 'The power is out. Check the station readings.', kind: 'station',
  };
  if (view.player.hp !== before.player.hp) return { source: 'Health', kind: 'station',
    text: 'HP ' + before.player.hp + ' → ' + view.player.hp + '. Check your condition.' };
  const { seen, exposed, close } = contacts(before, view, data.passing);
  if (!exposed && seen.length > 1) {
    return { source: 'New in sight · ' + seen.length, text: seen.map(m => m.name).join(' · '),
      kind: 'talk', group: seen.map(m => m.id), face: seen[0]!.id };
  }
  const fresh = exposed ?? seen[0] ?? close;
  if (fresh) {
    if (fresh.exposed) return {
      source: 'Danger', face: fresh.id, kind: 'fight',
      text: fresh.name + (fresh.inReach ? ' exposed and in reach.' : ' exposed. Out of reach.'),
    };
    const alone = fresh.inReach && seenCrew(view).length === 1;
    return {
      source: fresh.name, face: fresh.id, kind: 'talk',
      text: alone ? 'In reach. No one else in sight.' : fresh.inReach ? 'Close enough to talk.' : 'In sight. Move closer to talk.',
    };
  }
  if (action.type !== 'MOVE') {
    const report = list.find(e => e.event) ?? list[0];
    if (report) return event(data, report, cue);
  }
  if (action.type === 'WAIT') return { source: 'On watch', text: 'You waited. No new reports.', kind: 'record' };
}

// A mark discovered while approaching a speaker can interrupt the
// approach at the very moment they come into reach.
export function interruption(view: PlayerView, reason: string): Caption {
  const label = reason.replace(/^Here · /, '');
  if (label === 'Cold strike next' || label === 'Lethal cold' || label === 'Hypothermia') {
    return { source: 'Exposure', text: label + '. Check station readings.', kind: 'station' };
  }
  const print = view.tracks.find(t => !t.mine && t.tread !== 'BOOT' && trackLabel(t) === label);
  if (print) {
    const name = print.tread === 'BLOOD' ? 'Blood' : 'Snow';
    return { source: 'Tracks', text: name + ' prints heading ' + bearings[print.dir] +
      ' at ' + position(print) + '.', kind: 'record', print };
  }
  return { source: 'Walk paused', text: reason, kind: 'record' };
}

export function caption(data: FieldReading, pace: Pace, last?: Caption, overhead = true): Caption {
  const { view, walk } = data;
  const threat = visibleThreat(view);
  if (view.ended) return { source: 'Watch closed', text: 'Review the incident or start another watch.', kind: 'finish' };
  if (data.inspecting) return { source: 'Map reference', text: 'Back to me returns the map to your position.', kind: 'travel' };
  if (pace.moving) return { source: walk?.name ?? sectorName(view.player.pos), kind: 'travel',
    text: walk ? walk.distance + ' remaining. Tap to stop.' : 'Release to stop walking.' };
  if (last) return last;
  if (threat) return { source: 'Danger', text: threat.name + ' is exposed.', face: threat.id, kind: 'fight' };
  if (view.bloodTest.targetId) return { source: 'Sample', text: 'Check the wire before you move away.',
    kind: 'wire', face: view.bloodTest.targetId };
  if (pace.reason && pace.recorded) return interruption(view, pace.reason);
  if (walk?.duct?.exit) return { source: walk.name, text: 'At the grate. Check the vent exits.', kind: 'vent' };
  if (walk?.next?.unlock) return { source: walk.name, text: 'Locked door. Look around to unlock it.', kind: 'here' };
  if (pace.reason || pace.warning) return { source: walk?.name ?? 'Paused',
    text: pace.reason || pace.warning!, kind: 'here' };
  if (walk?.arrived && instrument(view)) return { source: 'Arrived', text: 'You reached ' + walk.name + '. Check the equipment.', kind: 'equipment' };
  if (walk?.arrived) return { source: 'Arrived', text: 'You reached ' + walk.name + '. Look around.', kind: 'here' };
  if (walk?.next) return { source: walk.name, text: arrows[walk.next.dir] + '  ' + walk.distance +
    (data.walking ? ' · Choose Walk to continue.' : ' · Follow the arrow.'), kind: 'travel' };
  if (!view.powerOn || view.hypothermia.active) return { source: 'Station', text: 'Check the temperature and power.', kind: 'station' };
  const near = persons(data)[0];
  if (near?.bloodTest?.verdict === 'HUMAN') return {
    source: near.name, face: near.id, text: 'Negative at T' + pad(near.bloodTest.turn) + '. Talk again?', kind: 'talk' };
  if (near && data.questioned && view.player.room === 'lab') return {
    source: near.name, face: near.id, text: 'Observe, ask a question or test a sample.', kind: 'talk' };
  const first = chapter(data) === 0;
  if (first && !data.questioned && near) {
    const move = !data.walking ? 'Tap an arrow to step.' : overhead ? 'Drag your coat to walk.' : 'Drag the pad to walk.';
    const start = overhead ? 'Tap ' + near.name + ' to talk.' : 'Choose Talk.';
    return { source: near.name, face: near.id, kind: 'talk',
      text: data.observed ? 'Ask where they were. Then check their story.' : start + ' ' + move };
  }
  const goal = firstStop(data);
  if (goal) return {
    source: 'Next stop', text: first ? 'Head to the Lab. Listen for a conversation.' : introText(data),
    room: goal, kind: 'destination',
  };
  if (!view.turn && !first) return { source: 'On watch', text: introText(data), kind: 'guide' };
  if (near) return { source: near.name, face: near.id, text: 'Close enough to talk or test a sample.', kind: 'talk' };
  return { source: 'Explore', text: data.walking ? 'Hold an arrow or choose a room to walk to.' : 'Use the arrows to walk.', kind: 'travel' };
}
