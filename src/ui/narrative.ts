import type { PlayerAction } from '../sim/environment';
import type { CrewDossier, DeathReport, PlayerView } from '../sim/perception';
import { pad, recordLabel, type Entry } from './watch';

export interface Dispatch {
  heading: string;
  body: string;
  source?: Entry;
  urgent?: boolean;
}

const conflictNames = {
  SELF: 'Alibi changed', WITNESS: 'Sighting disputed',
  TESTIMONY: 'Accounts diverge', PHYSICAL: 'Trace disputes alibi',
};

// Discovery is public. Who killed someone is a separate, witnessed fact.
export function deathNotice(view: PlayerView, death: DeathReport) {
  const who = view.crew.find(m => m.id === death.victimId)!;
  const caller = view.crew.find(m => m.id === death.discovererId);
  const room = death.location.roomName;
  const place = room.startsWith('a ') ? room : 'the ' + room;
  switch (death.method) {
    case 'INTERCOM': return `${caller?.name ?? 'A voice'} on the intercom. ${who.name} was found dead in ${place}.`;
    case 'RUNNER': return `${caller?.name ?? 'A runner'} brings word in person. ${who.name} is dead in ${place}.`;
    case 'ROLL_CALL': return `No answer from ${who.name} at roll call. Body found in ${place}.`;
    case 'WITNESSED':
      if (death.cause === `${who.name} was killed by MacReady.`) return `You killed ${who.name} in ${place}.`;
      if (death.cause === `${who.name} was killed by MacReady's counterattack.`)
        return `You struck back in ${place}. ${who.name} died.`;
      return death.cause ?? (who.isPlayer ? `MacReady died in ${place}.` : `You saw ${who.name} die in ${place}.`);
  }
}

function bloodResult(member: CrewDossier, source: Entry): Dispatch {
  if (member.bloodTest?.turn !== source.turn) return { heading: 'Blood test', body: source.message, source };
  return member.bloodTest.verdict === 'THING'
    ? { heading: 'POSITIVE', body: `${member.name}’s blood screamed at the touch of the wire. It jumped clear of the dish.`, source, urgent: true }
    : { heading: 'NEGATIVE', body: `Just a hiss. ${member.name} tested human at T${pad(source.turn)}. Keep the date with the result.`, source };
}

// A single lead for the live strip. The log retains every original transmission
// and its order, including simultaneous attacks and inconclusive reports.
export function readTurn(before: PlayerView, view: PlayerView, action: PlayerAction, recent: readonly Entry[]): Dispatch {
  const find = (type: Entry['type']) => recent.find(e => e.type === type);
  const result = find('BLOOD_TEST_RESULT');
  const tested = result && view.crew.find(m => m.id === result.subjectId);
  if (result && tested) return bloodResult(tested, result);

  const conflict = find('CONTRADICTION');
  if (conflict) {
    const first = !before.log.some(line => line.type === 'CONTRADICTION');
    const heading = first ? 'First contradiction' : conflict.conflict ? conflictNames[conflict.conflict.kind] : 'Contradiction';
    return { heading, body: conflict.message, source: conflict, urgent: true };
  }
  const tell = find('TELL');
  if (tell) return { heading: 'Tell', body: tell.message, source: tell, urgent: true };

  const death = view.deathReports.find(d => d.turn === view.turn);
  if (death) {
    const source = recent.find(e => e.type === 'DEATH' && e.subjectId === death.victimId);
    return { heading: death.method.replace('_', ' '), body: deathNotice(view, death), source, urgent: true };
  }

  const mutiny = find('MUTINY');
  if (mutiny) return { heading: 'Crew / ' + view.mutiny, body: mutiny.message, source: mutiny, urgent: true };
  if (before.powerOn && !view.powerOn) {
    return {
      heading: view.station.stormActive ? 'Blackout / Blizzard' : 'Blackout',
      body: view.station.stormActive ? `The lights go out. You can hear the wind through every seam. Station ${view.stationTemp}°C.`
        : `The lights go out. Station ${view.stationTemp}°C. Check the generator.`,
      source: find('SABOTAGE') ?? find('THERMAL'), urgent: true,
    };
  }
  const eta = view.station.rescueEta;
  if (eta !== null && before.station.rescueEta === null) {
    return { heading: 'McMurdo', body: `They have our position. Helicopter due T${pad(eta)} if the weather holds. No recall.`,
      source: find('REPAIR'), urgent: true };
  }
  const { phase, targetId, wireTemp } = view.bloodTest;
  const heat = find('BLOOD_TEST_HEAT');
  if (targetId && heat) {
    const name = view.crew.find(m => m.id === targetId)!.name;
    return phase === 'READY'
      ? { heading: 'Wire READY', body: `Cherry red. ${wireTemp}°C. The name on the dish is ${name}.`, source: heat, urgent: true }
      : { heading: 'Heating', body: `${name}’s sample. Copper wire at ${wireTemp}°C.`, source: heat };
  }
  if (before.bloodTest.targetId && phase === 'IDLE' && !result) {
    const name = before.crew.find(m => m.id === before.bloodTest.targetId)!.name;
    return { heading: 'Test interrupted', body: `The test on ${name} ended without a reading.` };
  }
  if (before.bloodTest.phase === 'READY' && phase === 'HEATING') {
    return { heading: 'Wire cooled', body: `The wire went dark. ${wireTemp}°C.` };
  }
  if (eta !== null && before.station.rescueEta !== eta) {
    return { heading: 'McMurdo', body: `Revised arrival T${pad(eta)}. The helicopter is still out.` };
  }

  // Where several people spoke, keep the answer to the player's own
  // question in view. HP and the full radio record still show any fight.
  const answer = action.type === 'OBSERVE' || action.type === 'INTERROGATE'
    ? recent.find(e => e.subjectId === action.targetId && e.type === action.type && !e.partnerId) : undefined;
  const door = action.type === 'DOOR' ? recent.find(e => e.event?.doorId === action.doorId) : undefined;
  const source = find('RESTRAIN') ?? find('BLOOD_TEST_START') ?? find('ACCUSE')
    ?? find('ASSIMILATION') ?? answer ?? door ?? find('ATTACK') ?? find('REPAIR') ?? find('SABOTAGE')
    ?? find('INTERROGATE') ?? find('DOOR') ?? find('THERMAL') ?? find('OBSERVE')
    ?? find('EVIDENCE_FOUND') ?? find('VENT') ?? find('MOVE');
  if (source) {
    const heading = action.type === 'RELEASE' && source.type === 'RESTRAIN' ? 'Release' : recordLabel(source);
    return { heading, body: source.message, source };
  }
  if (view.ended) return { heading: 'Watch closed', body: 'Incident report filed. The transmission log is open for review.' };
  if (action.type === 'OBSERVE') {
    const name = before.crew.find(m => m.id === action.targetId)!.name;
    return { heading: 'Observation', body: `You watched ${name}. Nothing you could put in a report.` };
  }
  const sound = view.station.stormActive ? 'Wind against the walls.' : view.powerOn ? 'Steady generator hum.' : 'The generator is silent.';
  const reading = before.stationTemp === view.stationTemp ? `${view.stationTemp}°C` : `${before.stationTemp} → ${view.stationTemp}°C`;
  return { heading: 'No new traffic', body: `${sound} Station ${reading}.` };
}

export function fileNote(m: CrewDossier, view: PlayerView, lines: readonly Entry[]) {
  if (m.isPlayer) return '';
  const checkIn = lines.filter(e => e.partnerId && (e.partnerId === m.id || e.subjectId === m.id)).at(-1);
  const otherId = checkIn?.subjectId === m.id ? checkIn.partnerId : checkIn?.subjectId;
  const other = view.crew.find(c => c.id === otherId);
  if (!m.alive) {
    const report = view.deathReports.find(d => d.victimId === m.id);
    if (other && checkIn && report && checkIn.turn < report.turn)
      return `Last check-in on tape / T${pad(checkIn.turn)} with ${other.name}.`;
    return '';
  }
  const conflict = m.contradictions.at(-1);
  if (conflict) return `${conflictNames[conflict.kind]} at T${pad(conflict.turn)}. Check the record for T${pad(conflict.aboutTurn)}.`;
  if (m.exposed && m.bloodTest?.verdict === 'THING') return `${m.name}’s sample tested positive at T${pad(m.bloodTest.turn)}.`;
  if (m.exposed) return m.statements.length ? 'Exposed. The original statements are still on file.' : '';
  if (m.restrained) return `${m.name} is bound. The ropes settle nothing about the blood.`;
  if (m.bloodTest?.verdict === 'HUMAN') return `The wire cleared the sample at T${pad(m.bloodTest.turn)}. Check the dates on later reports.`;
  if (!m.inSight && m.lastSeen?.searched) return 'You checked that position again. The trail went cold.';
  const clue = m.physicalClues.at(-1);
  if (checkIn && other && clue && clue.turn < checkIn.turn)
    return `Trace logged at T${pad(clue.turn)}. You saw ${m.name} speak with ${other.name} at T${pad(checkIn.turn)}.`;
  if (view.ended) return '';
  if (m.inSight && !m.inReach) return 'In sight. Close the distance to question them.';
  if (m.physicalClues.length && !m.statements.length) return 'You have a trace on file. No statement yet.';
  if (m.inReach && !m.statements.length) return 'No statement on tape. Ask where they were while they’re still here.';
  return '';
}

export interface Milestone {
  turn: number;
  heading: string;
  body: string;
}

// Rebuild from the same public tape after load. The declassified manifest
// stays separate: a final identity is never evidence of what you knew earlier.
export function reconstruct(view: PlayerView, lines: readonly Entry[]): Milestone[] {
  if (!view.ended) return [];
  const notes: Milestone[] = [];
  function record(heading: string, entry?: Entry, body = entry?.message) {
    if (entry && body) notes.push({ turn: entry.turn, heading, body });
  }
  const first = (type: Entry['type']) => lines.find(e => e.type === type);
  const dispute = first('CONTRADICTION');
  record('First contradiction', dispute);
  const call = lines.find(e => e.type === 'REPAIR' && e.message.startsWith('MacReady raises McMurdo.'));
  record('Radio room', call, 'You got through to McMurdo. They sent a helicopter.');

  const end = view.deathReports.find(d => d.victimId === 'macready' && d.witnessed);
  if (end) notes.push({ turn: end.turn, heading: 'End of watch', body: deathNotice(view, end) });
  if (view.endReason === 'FROZEN_OUTPOST') {
    notes.push({ turn: view.turn, heading: 'Last reading', body: `Station ${view.stationTemp}°C. No heat left in the walls.` });
  }
  const unrest = lines.filter(e => e.type === 'MUTINY');
  const mutiny = unrest.at(-1);
  if (view.endReason === 'MACREADY_RESTRAINED') {
    const charges = lines.filter(e => e.type === 'ACCUSE');
    const target = view.crew.find(m => m.id === charges.at(-1)?.subjectId);
    if (charges.length && target) {
      const count = charges.length === 1 ? 'One accusation' : charges.length + ' accusations';
      record('Last accusation', charges.at(-1), `${count} on tape. The last name you gave them was ${target.name}.`);
    }
    record('Crew takes command', mutiny);
  }
  if (unrest.length > 1 || view.endReason !== 'MACREADY_RESTRAINED') record('Crew warning', unrest[0]);

  // Give a deliberate killing precedence over a counterattack. A prior
  // negative test says what the wire showed then, never who died human.
  const victims = view.deathReports.filter(d => d.victimId !== 'macready');
  const victim = victims.find(d => d.witnessed && d.cause?.endsWith('killed by MacReady.'))
    ?? victims.find(d => d.witnessed && d.cause?.endsWith("killed by MacReady's counterattack."))
    ?? victims[0];
  if (victim) {
    const who = view.crew.find(m => m.id === victim.victimId)!;
    const earlier = lines.filter(e => e.turn < victim.turn && e.partnerId &&
      (e.partnerId === who.id || e.subjectId === who.id)).at(-1);
    record('Last check-in / ' + who.name, earlier);
    const body = deathNotice(view, victim);
    const sample = who.bloodTest;
    const history = sample?.verdict === 'HUMAN' && sample.turn < victim.turn
      ? ` At T${pad(sample.turn)} you had tested ${who.name}’s blood. It was human then.` : '';
    notes.push({ turn: victim.turn, heading: `${who.name} / ${who.role}`, body: body + history });
  }

  const tests = lines.filter(e => e.type === 'BLOOD_TEST_RESULT');
  const positive = tests.find(e => view.crew.some(m => m.id === e.subjectId &&
    m.bloodTest?.turn === e.turn && m.bloodTest.verdict === 'THING'));
  record('Blood test', positive ?? tests.find(e => e.subjectId !== victim?.victimId));

  const restraint = first('RESTRAIN');
  if (restraint) {
    const appeal = lines.find(e => e.type === 'ACCUSE' && e.turn === restraint.turn && e.subjectId === restraint.subjectId);
    const support = appeal ? appeal.message.replace(/ \([^()]+\)\.$/, '.') + ' ' : '';
    record('Restraint', restraint, support + restraint.message);
    const release = lines.find(e => e.type === 'RESTRAIN' && e.turn > restraint.turn
      && e.subjectId === restraint.subjectId && e.message.includes('cuts') && e.message.includes('loose'));
    record('Release', release);
  }
  const repair = lines.find(e => e.type === 'REPAIR' && /restores power|power is restored|radio working again/i.test(e.message));
  record('Back in service', repair, repair?.message.replace(/ \(roll \d+\)\.$/, '.'));
  const failures = lines.filter(e => e.type === 'SABOTAGE');
  record('Station fault', failures[0]);
  if (failures.length > 1) record('Station fault', failures.at(-1));
  const report = victims.find(d => d !== victim && !d.witnessed);
  if (report) notes.push({ turn: report.turn, heading: report.method.replace('_', ' '), body: deathNotice(view, report) });
  record('First tell', first('TELL'));
  record('Ambush', first('ASSIMILATION'));
  if (!victim) record('Last check-in', lines.filter(e => e.partnerId).at(-1));
  if (!notes.length) record('Last contact', lines.filter(e => e.subjectId && e.type !== 'GAME_END').at(-1));
  return notes.slice(0, 6).sort((a,b) => a.turn - b.turn);
}
