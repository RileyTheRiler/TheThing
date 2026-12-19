import { getRoomIdAt } from '../sim/map';
import type { Coord, CrewId, SimEvent } from '../sim/types';
import { labels } from './timeline';
import { pad, position, type Entry, type WatchFix, type start } from './watch';

export type Archive = NonNullable<ReturnType<typeof start>['reconstruction']>;
export type RecordLine = {
  label: string;
  text: string;
  key: boolean;
  change?: string;
  prior?: { turn: number; label: string }[];
  summary?: boolean;
};
type Frame = { known: RecordLine[]; truth: RecordLine[]; markers: Coord[] };

const turningPoints = new Set<Entry['type']>([
  'VENT', 'BLOOD_TEST_START', 'BLOOD_TEST_RESULT', 'CONTRADICTION', 'TELL',
  'ACCUSE', 'RESTRAIN', 'MUTINY', 'ASSIMILATION', 'ATTACK', 'SABOTAGE',
  'REPAIR', 'DEATH', 'EVIDENCE_FOUND', 'GAME_END',
]);

// Index only recorded turns. A quiet turn needs no entry, even on a long
// imported tape. Keep engine order within each layer.
export function indexArchive({ report, lines, events }: Archive) {
  const frames = new Map<number, Frame>();
  const keys = new Set([0, report.turns]);
  function add(turn: number, side: 'known' | 'truth', label: string, text: string, key: boolean,
    info: Pick<RecordLine, 'change' | 'summary' | 'prior'> = {}) {
    if (turn < 0 || turn > report.turns) return;
    if (key) keys.add(turn);
    if (!frames.has(turn)) frames.set(turn, { known: [], truth: [], markers: [] });
    frames.get(turn)![side].push({ label, text, key, ...info });
  }
  for (const line of lines) {
    const label = line.partnerId ? 'Check-in' : line.type ? labels[line.type] : line.category;
    add(line.turn, 'known', label, line.message, turningPoints.has(line.type)
      || line.event?.kind === 'DOOR_BROKEN' || line.event?.kind === 'DOOR_BLOCKED');
    if (line.event?.pos) frames.get(line.turn)?.markers.push(line.event.pos);
  }
  // A pack can make several attempts against one target on the same turn.
  // Match the final report to just the last such event in engine order.
  // Earlier contacts remain ambushes, regardless of the attacker's name.
  const conversions = new Map<CrewId, SimEvent>();
  for (const event of events) {
    const { targetId, turn } = event;
    if (event.type !== 'ASSIMILATION' || !targetId) continue;
    const confirmed = targetId === 'macready'
      ? report.endReason === 'MACREADY_ASSIMILATED' && turn === report.turns
      : report.crew.some(m => m.id === targetId && m.wasThing && m.infectedOnTurn === turn);
    if (confirmed) conversions.set(targetId, event);
  }
  for (const member of report.crew) {
    if (!member.wasThing || member.infectedOnTurn === null) continue;
    if (member.infectedOnTurn === 0) {
      add(0, 'truth', 'Initial identity', member.name + ' · Thing', true);
    } else if (!conversions.has(member.id)) {
      add(member.infectedOnTurn, 'truth', 'Identity change', member.name + ' · Thing', true, { change: member.name });
    }
  }
  const history = new Map<CrewId, { turn: number; label: string }[]>();
  for (const event of events) {
    const { type, turn, actorId, targetId, message } = event;
    const actor = actorId === 'macready' ? 'MacReady' : report.crew.find(m => m.id === actorId)?.name;
    const converted = targetId && conversions.get(targetId) === event;
    const label = converted ? 'Assimilation' : type === 'SABOTAGE' ? 'Sabotage' : labels[type];
    const change = converted ? targetId === 'macready' ? 'MacReady'
      : report.crew.find(m => m.id === targetId)?.name : undefined;
    // A case can point back to documented attempts and tests. No inferred
    // locations, no future entries, no same-turn attribution to a second attack.
    const prior = change && targetId ? history.get(targetId)?.filter(e => e.turn < turn) : undefined;
    add(turn, 'truth', actor ? label + ' / ' + actor : label, message, turningPoints.has(type), { change, prior });
    if (targetId && (type === 'ASSIMILATION' || type === 'BLOOD_TEST_RESULT')) {
      const records = history.get(targetId) ?? [];
      if (!records.some(entry => entry.turn === turn && entry.label === label)) records.push({ turn, label });
      history.set(targetId, records);
    }
  }
  // Environment entries are on a separate public tape, not in SimEvent[].
  for (const line of lines) {
    if (line.event && line.type) {
      add(line.turn, 'truth', labels[line.type], line.message, line.event.kind === 'DOOR_BROKEN');
    }
  }
  const { stats } = report;
  add(report.turns, 'truth', report.outcome + ' · Score ' + report.score,
    `${stats.bloodTests} tests · ${stats.thingsExposed} exposed · ${stats.humansCleared} cleared · ` +
    `${stats.accusationsOnThings}/${stats.accusations} accusations on Things · ${stats.contradictionsFound} contradictions`, true, { summary: true });
  for (const member of report.crew) {
    const since = member.infectedOnTurn === null ? '' : ' T' + pad(member.infectedOnTurn);
    add(report.turns, 'truth', member.name, [
      member.wasThing ? 'Thing' + since : 'Human',
      member.alive ? 'Alive' : 'Dead', ...(member.restrained ? ['Bound'] : []),
    ].join(' · '), false, { summary: true });
  }
  return { frames, keys: [...keys].sort((a, b) => a - b) };
}

export function course({ readings, report }: Archive) {
  const turns = [...readings.keys()];
  const last = readings.get(report.turns)!;
  const rooms = new Set([...readings.values()].map(r => getRoomIdAt(r.pos)).filter(Boolean));
  const count = turns.length - 1;
  return [
    'Recorded from T' + pad(turns[0]!),
    count + (count === 1 ? ' command' : ' commands'),
    rooms.size + (rooms.size === 1 ? ' room' : ' rooms'),
    'Final HP ' + last.hp + '/' + last.maxHp,
  ].join(' · ');
}

export function hiveNote(hive: NonNullable<Archive['lessons']>) {
  return 'Blood tests witnessed · ' + hive.testsSeen + ' / Vapor learned · ' + (hive.vaporLearned ? 'Yes' : 'No') +
    ' / Alibi discipline · ' + hive.alibiDiscipline;
}

export function contactLine({ pos, contacts }: WatchFix) {
  const names = contacts.map(m => m.name + ' ' + position(m.pos) +
    (m.pos.x === pos.x && m.pos.y === pos.y ? ' (with you)' : ''));
  return names.length ? 'In sight · ' + names.join(' / ') : 'No other crew in sight';
}

// Plain text, from the same declassified rows as the viewer. No state
// serialization, analyst notes, browser storage or server request.
export function saveTranscript(data: Archive) {
  const { report, seed, readings, lessons } = data;
  const { frames } = indexArchive(data);
  const text = [
    'THE SICK ROSE   /   U.S. OUTPOST 31   /   WINTER 1982',
    'DECLASSIFIED    /   INCIDENT ' + seed + '   /   ' + data.preset.toUpperCase() + '   /   ' + data.mode.toUpperCase(),
    report.headline, report.outcome + ' · ' + report.turns + ' turns · Score ' + report.score,
    course(data), '',
    'Station fixes cover recorded turns only. Crew positions are sightings at the end of each turn.',
    'An ambush is an attempt. Assimilation and identity changes require confirmation in the final report.',
  ];
  // Imported tapes can be sparse. Do not enumerate or invent missing fixes.
  const turns = new Set([0, ...frames.keys(), ...readings.keys(), report.turns]);
  let previous = -1;
  for (const turn of [...turns].sort((a, b) => a - b)) {
    if (turn > previous + 1) {
      text.push('', 'T' + pad(previous + 1) + '–T' + pad(turn - 1) + ' · No entries or positions recorded.');
    }
    previous = turn;
    const frame = frames.get(turn);
    const reading = readings.get(turn);
    text.push('', '--- T' + pad(turn) + ' ---');
    if (reading) {
      text.push(reading.stamp, (reading.command ?? (turn === 0 ? 'Watch opened' : 'Tape resumed')) +
        ' · ' + reading.hp + '/' + reading.maxHp + ' HP', contactLine(reading));
    } else text.push('Position not recorded on this tape');
    for (const side of ['known', 'truth'] as const) {
      text.push(side === 'known' ? 'WHAT YOU KNEW' : 'WHAT ACTUALLY HAPPENED');
      const rows = frame?.[side] ?? [];
      if (!rows.length) text.push('  No entries recorded this turn.');
      for (const row of rows) text.push('  ' + row.label + '  |  ' + row.text);
    }
  }
  if (lessons) text.push('', 'ADAPTIVE HIVE LESSONS', hiveNote(lessons));
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([text.join('\n') + '\n'], { type: 'text/plain;charset=utf-8' }));
  link.href = url;
  link.download = 'outpost-31-incident-' + seed + '.txt';
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
