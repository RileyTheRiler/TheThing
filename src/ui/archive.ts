import { getRoomIdAt } from '../sim/map';
import { hiveNote, indexArchive, type Archive } from './replay';
import { pad, position } from './watch';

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
        ' · ' + reading.hp + '/' + reading.maxHp + ' HP');
      if (reading.changes.length) text.push('  Same turn · ' + reading.changes.join(' · '));
      text.push(reading.contacts.length ? '  In sight' : '  No other crew in sight');
      for (const { name, pos } of reading.contacts) text.push('  ' + position(pos) + '  |  ' + name);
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
