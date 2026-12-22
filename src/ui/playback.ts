import type { PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { type Archive, indexArchive } from './replay';
import { reportText } from './encounter';
import { sectorName, type Entry } from './watch';

// The Field screen gets a few lines of text, never an archive or a way
// to ask about a live identity. A receipt can predate an identity change.
export interface Moment {
  title: string;
  face?: CrewId;
  then: number;
  known: string;
  turn: number;
  truth: string;
}

export function playback(view: PlayerView, archive: Archive | null): Moment[] {
  if (!view.ended || !archive) return [];
  const { lines, report, readings, events } = archive;
  const { frames } = indexArchive(archive);
  const end = report.turns;
  const name = (id?: CrewId) => view.crew.find(m => m.id === id)?.name;
  const known = (t: number) => {
    const fix = readings.get(t);
    if (!fix) return 'No position saved for this time.';
    const location = sectorName(fix.pos);
    const health = fix.changes.find(text => text.startsWith('HP ')) ?? fix.hp + '/' + fix.maxHp + ' HP';
    return [fix.command, location, health.replaceAll(' ', '\u00a0')].filter(Boolean).join(' · ');
  };
  function conversion(id: CrewId, turn: number) {
    // Match the same single confirmed event as the full reconstruction.
    // Attempts by other crew on the same turn stay separate.
    const who = name(id);
    const line = frames.get(turn)?.truth.find(e => e.change === who && e.people?.includes(id));
    if (!who || !line) return;
    const source = line.people?.find(p => p !== id);
    return { source, text: source && name(source)
      ? name(source) + ' assimilated ' + who + '.' : line.text };
  }
  const moments: Moment[] = [];
  const add = (moment: Moment) => {
    if (moments.length >= 2 || moment.turn >= end || moments.some(m => m.face === moment.face || m.turn === moment.turn)) return;
    moments.push(moment);
  };

  // Prefer a test or a recorded statement the player actually obtained
  // before the change. A refusal never becomes a statement.
  function account(line: Entry) {
    if (line.type !== 'INTERROGATE') return;
    return view.crew.find(c => c.id === line.subjectId)?.statements.find(
      s => s.turn === line.turn && line.message.endsWith(s.text));
  }
  const changes = report.crew.flatMap(m => {
    const at = m.infectedOnTurn;
    if (!m.wasThing || at === null || at === 0 || at >= end) return [];
    const record = conversion(m.id, at);
    if (!record) return [];
    const prior = lines.filter(e => e.turn < at && e.subjectId === m.id).reverse();
    const result = prior.find(e => e.type === 'BLOOD_TEST_RESULT');
    const words = prior.find(account);
    const proof = result ?? words;
    return [{ m, at, record, proof, result }];
  }).sort((a, b) => a.at - b.at);
  for (const { m, at, record, proof, result } of changes) {
    if (!proof) continue;
    add({ title: m.name + (result ? '’s test' : '’s story'), face: m.id,
      then: proof.turn, known: account(proof)?.text ?? reportText(proof),
      turn: at, truth: record.text });
  }

  // A station bulletin can be anonymous even when the final tape has
  // a named operator. Match the event by type and turn, not by proximity.
  for (const e of events) {
    if (moments.length >= 2) break;
    if (e.type !== 'SABOTAGE' || !e.actorId || !name(e.actorId)) continue;
    const same = events.filter(o => o.type === e.type && o.turn === e.turn);
    const bulletin = lines.find(o => o.turn === e.turn && o.type === e.type);
    if (same.length !== 1 || !bulletin) continue;
    add({ title: 'Sabotage', face: e.actorId, then: e.turn, known: bulletin.message,
      turn: e.turn, truth: 'The incident record names ' + name(e.actorId) + ' as the saboteur.' });
    break;
  }
  // Prefer a crew member who was actually in view before the change.
  const trail = [...readings].reverse();
  const priorSightings = changes.map(change => ({ ...change,
    sighting: trail.find(([t, fix]) => t < change.at && fix.contacts.some(c => c.id === change.m.id)),
  })).sort((a, b) => Number(!!b.sighting) - Number(!!a.sighting));
  for (const { m, at, record, sighting } of priorSightings) {
    if (moments.length >= 2) break;
    const then = sighting?.[0] ?? at;
    const seen = sighting?.[1].contacts.find(c => c.id === m.id);
    add({ title: m.name, face: m.id, then,
      known: seen ? 'You saw ' + m.name + ' in the ' + sectorName(seen.pos) + '.' : known(at),
      turn: at, truth: record.text });
  }
  for (const line of lines) {
    if (moments.length >= 2) break;
    if (line.type !== 'ASSIMILATION' || !line.subjectId) continue;
    const loss = events.find(e => e.type === 'DEATH' && e.targetId === line.subjectId && e.turn > line.turn);
    if (loss) add({ title: 'The encounter', face: line.subjectId, then: line.turn, known: line.message,
      turn: loss.turn, truth: loss.message });
  }

  // A landing can be compared to an actual call, never a guessed
  // departure time calculated from a resumed ETA.
  const call = report.endDetail && [...readings].find(([, fix]) => fix.kind === 'CALL_RESCUE' && fix.rescue);
  const last = readings.get(end);
  const hit = conversion('macready', end);
  const death = events.find(e => e.type === 'DEATH' && e.turn === end && e.targetId === 'macready');
  const loose = report.crew.filter(m => m.wasThing && m.alive && !m.restrained).map(m => m.name);
  const killed = events.find(e => e.type === 'DEATH' && e.turn === end && e.targetId &&
    report.crew.some(m => m.id === e.targetId && m.wasThing));
  const truth = hit?.text ?? death?.message ??
    (report.endDetail === 'RESCUE_CONTAMINATED' && loose.length ? 'Loose at landing · ' + loose.join(', ')
      : report.outcome === 'VICTORY' && killed ? killed.message : report.headline);
  const final: Moment = {
    title: 'Last moment', face: hit?.source ?? 'macready',
    then: end, known: known(end), turn: end, truth,
  };
  const changesAtEnd = last?.changes.filter(text => !text.startsWith('HP '));
  if (changesAtEnd?.length) final.known += '\n' + changesAtEnd.join(' · ');
  if (call?.[1].rescue) {
    final.title = 'The landing';
    final.then = call[0];
    final.known = 'McMurdo answered. ' + call[1].rescue.text + '.';
  }
  return [...moments.slice(0, 2).sort((a, b) => a.turn - b.turn), final];
}
