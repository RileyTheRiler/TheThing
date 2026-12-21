import { buildEvidenceReceipt, type EvidenceReceiptKind } from '../sim/perception';
import type { CrewId, CrewStatement } from '../sim/types';
import { type FieldDesk, contact, persons } from './field-data';
import { locationRecord } from './dossier';
import { link } from './sheet';
import { pad, receiptOrigin, sectorName } from './watch';

const headings: Record<EvidenceReceiptKind, string> = {
  CONTRADICTION: 'Conflict', PHYSICAL: 'Witnessed', TRACKS: 'Tracks',
  TELL: 'Observation', BLOOD_TEST_RESULT: 'Test', VAPOR_CLEAR: 'Breath', STATEMENT: 'Statement',
};

type Links = {
  talk(): void;
  sighting(): void;
  story(claim: CrewStatement, back: () => void): void;
};

// Read one dated item at a time from the public receipt. Ties are
// preserved. A private note never supplies a headline or a lead.
export function pocketFile(desk: FieldDesk, id: CrewId, links: Links, back?: () => void) {
  const data = desk.read();
  const { view } = data;
  const m = contact(view, id);
  if (!m || m.isPlayer || view.ended) return;
  const receipt = buildEvidenceReceipt(m).sort((a, b) => b.turn - a.turn);
  const near = persons(data).includes(m);
  const fix = locationRecord(view, m);
  const death = view.deathReports.find(d => d.victimId === id);
  const test = m.bloodTest;
  const status = [
    m.role, !m.alive ? 'Dead' : m.exposed ? 'Exposed' : m.restrained ? 'Restrained' : '',
    near ? 'In reach' : m.inSight ? 'In sight' : '',
  ].filter(Boolean).join(' · ');
  const place = !fix ? 'No sighting on file' :
    (m.inSight ? '' : fix.label + ' · ') + sectorName(fix.pos);
  const full = link('full', 'Full file & notes', desk.leave(() => desk.file(id)));
  const lead = m.alive && (near ? link('talk', 'Talk to ' + m.name, links.talk)
    : !!fix && link('sighting', m.inSight ? 'In sight' : 'Last sighting', links.sighting));

  const page = (index?: number): void => {
    const history = index !== undefined;
    const item = receipt[index ?? 0];
    const details = document.createElement('div');
    details.className = 'story';
    function row(label: string, value: string) {
      const dt = document.createElement('b'), dd = document.createElement('span');
      dt.textContent = label;
      dd.textContent = value;
      details.append(dt, dd);
    }
    if (!history) {
      if (death) row('Death reported · T' + pad(death.turn), death.message);
      else row('Location', place);
      if (test && item?.kind !== 'BLOOD_TEST_RESULT') {
        row('Blood test · T' + pad(test.turn), test.verdict === 'THING' ? 'Positive' : 'Negative at the time');
      }
    }
    const claim = item?.kind === 'STATEMENT' &&
      m.statements.find(s => s.turn === item.turn && s.text === item.text);
    if (item) {
      const { about, conflict } = receiptOrigin(m, item);
      const when = about !== undefined && about !== item.turn ? ' · About T' + pad(about) : '';
      row(headings[item.kind] + ' · T' + pad(item.turn) + when, conflict?.message ?? item.text);
    }
    const compare = claim && link('compare', 'Check this story', () => links.story(claim, () => page(index)));
    desk.show({
      kind: history ? 'receipt' : 'profile', title: m.name, face: id,
      tag: history ? 'Record ' + (index + 1) + ' of ' + receipt.length : 'Crew file',
      sub: status, extra: details, alert: m.exposed && m.alive,
      back: history ? () => page() : back,
      choices: history ? [
        index + 1 < receipt.length && link('older', 'Earlier', () => page(index + 1)),
        index > 0 && link('newer', 'Later', () => page(index - 1)),
        compare, item && link('record', 'Timeline', desk.leave(() => desk.review(item.turn)), 'T' + pad(item.turn)),
      ] : [
        lead, compare,
        receipt.length > 1 && link('history', 'Earlier clues', () => page(1), receipt.length + ' on file'),
        full,
      ],
      tip: item?.kind === 'BLOOD_TEST_RESULT' && test?.verdict === 'HUMAN'
        ? 'A negative result only clears someone at the time of the test.' : '',
    });
  };
  page();
}
