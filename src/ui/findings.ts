import { getRoomNameAt } from '../sim/map';
import { buildEvidenceReceipt, type CrewDossier, type EvidenceReceiptItem, type PlayerView } from '../sim/perception';
import { evidenceLabel, locationRecord } from './dossier';
import type { MapReference } from './field';
import { labels, subjects } from './timeline';
import { pad, position, type Entry } from './watch';

export const sources = {
  talk: 'Conversations', conflict: 'Contradictions', field: 'Physical traces', lab: 'Blood results',
  sight: 'Observations', alert: 'Incidents', fix: 'Positions',
};
type Source = keyof typeof sources;
export interface Finding {
  turn: number;
  source: Source;
  tag: string;
  text: string;
  people: CrewDossier[];
  map?: MapReference;
  line?: Entry;
}

function sourceFor(line: Entry): Source | undefined {
  switch (line.type) {
    case 'INTERROGATE': return 'talk';
    case 'OBSERVE': return line.partnerId ? 'talk' : line.channel === 'PHYSICAL' ? 'field' : 'sight';
    case 'TELL': return 'sight';
    case 'CONTRADICTION': return 'conflict';
    case 'BLOOD_TEST_RESULT': return 'lab';
    case 'EVIDENCE_FOUND': return 'field';
    default: return line.category === 'Alerts' ? 'alert' : undefined;
  }
}

const kindOf: Record<EvidenceReceiptItem['kind'], Source> = {
  STATEMENT: 'talk', CONTRADICTION: 'conflict', TELL: 'sight', VAPOR_CLEAR: 'sight',
  TRACKS: 'field', PHYSICAL: 'field', BLOOD_TEST_RESULT: 'lab',
};

// A receipt and an entry in the radio log are often the same observation.
// Match the public record itself, never a nearby person or a time alone.
function onTape(row: Finding, item: EvidenceReceiptItem, m: CrewDossier) {
  if (!row.people.includes(m)) return false;
  const { type, message } = row.line ?? {};
  switch (item.kind) {
    case 'STATEMENT': return type === 'INTERROGATE' && message === m.name + ': ' + item.text;
    case 'BLOOD_TEST_RESULT': return type === 'BLOOD_TEST_RESULT';
    case 'VAPOR_CLEAR': return type === 'TELL' && message?.includes('breath fogs');
    case 'TELL': return type === 'TELL' && message?.endsWith(item.text);
    case 'CONTRADICTION': return type === 'CONTRADICTION' && item.text.endsWith(': ' + message);
    default: return type === 'OBSERVE' && item.text === message;
  }
}

// Construct only while the notebook is open, using public data from this
// watch. A resumed tape may have a receipt with no surviving transmission.
export function findings(view: PlayerView, lines: readonly Entry[]) {
  const list: Finding[] = [];
  const turns = new Map<number, Finding[]>();
  function add(row: Finding) {
    list.push(row);
    if (!turns.has(row.turn)) turns.set(row.turn, []);
    turns.get(row.turn)!.push(row);
  }
  for (const line of lines) {
    const source = sourceFor(line);
    if (!source || !line.type) continue;
    const people = subjects(line, view.crew);
    const row: Finding = {
      turn: line.turn, source, people, line, text: line.message,
      tag: line.partnerId ? 'Check-in' : labels[line.type],
    };
    if (line.event?.pos) {
      row.map = { pos: line.event.pos, label: 'Discovered T' + pad(line.turn) };
    }
    if (line.type === 'DEATH' && people[0]) row.map = locationRecord(view, people[0]);
    add(row);
  }
  for (const m of view.crew) {
    for (const item of buildEvidenceReceipt(m)) {
      const { kind, turn, text } = item;
      const at = turns.get(turn) ?? [];
      const conflict = kind === 'CONTRADICTION' && m.contradictions.find(
        c => c.turn === turn && text === c.kind + ': ' + c.message,
      );
      const tag = conflict ? conflict.kind + ' conflict · about T' + pad(conflict.aboutTurn) : evidenceLabel(m, item);
      const row = at.find(r => onTape(r, item, m));
      if (row) {
        row.tag = tag;
        continue;
      }
      const prior = conflict && at.find(r => r.source === 'conflict' && r.text === conflict.message);
      if (prior) {
        if (!prior.people.includes(m)) prior.people.push(m);
      } else {
        add({ turn, source: kindOf[kind], tag, people: [m], text: conflict ? conflict.message : text });
      }
    }
    // One latest fix per person. A search that came up empty stays cold.
    const point = locationRecord(view, m);
    if (m.isPlayer || !point || !m.alive) continue;
    add({
      turn: point.turn, source: 'fix', tag: point.label, people: [m],
      text: getRoomNameAt(point.pos) + ' · ' + position(point.pos),
      map: { pos: point.pos, label: m.name + ' · ' + point.label },
    });
  }
  return list;
}
