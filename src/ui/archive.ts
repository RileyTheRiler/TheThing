import { getRoomIdAt } from '../sim/map';
import { hiveNote, indexArchive, type Archive } from './replay';
import { pad, position } from './watch';
import { action, el } from './paper';
import { fileLines } from './orderfile';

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

// Build this index only from an ended watch. A resumed ETA is a reading,
// never a claim that the call went out on the resume turn.
export function showFlight(data: Archive | null, go: (turn: number) => void) {
  const panel = document.getElementById('flight-record') as HTMLDetailsElement;
  panel.open = false;
  panel.hidden = true;
  panel.replaceChildren();
  if (!data) return;
  const rows = new Map<number, string>();
  for (const [turn, { rescue, kind }] of data.readings) {
    if (!rescue) continue;
    const label = rescue.revised ? '' : kind === 'CALL_RESCUE' ? 'Call · ' : 'On tape · ';
    rows.set(turn, label + rescue.text);
  }
  if (!rows.size) return;
  const { turns, endDetail } = data.report;
  const last = endDetail ? 'Landing' : 'Watch closed';
  rows.set(turns, [rows.get(turns), last].filter(Boolean).join(' · '));
  panel.append(el('summary', 'Rescue log · ' + last + ' T' + pad(turns)));
  const links = el('div');
  for (const [turn, text] of rows) {
    const button = action('T' + pad(turn) + ' / ' + text, () => go(turn), 'reconstruction');
    button.dataset.flightTurn = String(turn);
    links.append(button);
  }
  panel.append(links);
  panel.hidden = false;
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
      if (reading.file) text.push(...fileLines(reading.file).map(line => '  ' + line));
      if (!reading.command && reading.rescue) text.push('  On tape · Rescue ' + reading.rescue.text);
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
