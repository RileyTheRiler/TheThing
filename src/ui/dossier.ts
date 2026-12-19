import { getRoomNameAt } from '../sim/map';
import type { CrewDossier, EvidenceReceiptKind } from '../sim/perception';
import { pad, position } from './watch';

const sources = {
  sight: 'Direct observation',
  field: 'Physical traces',
  account: 'Statements & contradictions',
  lab: 'Laboratory & custody',
};
type Source = keyof typeof sources;
export const sourceOf: Record<EvidenceReceiptKind, Source> = {
  TELL: 'sight', VAPOR_CLEAR: 'sight', TRACKS: 'field', PHYSICAL: 'field',
  CONTRADICTION: 'account', STATEMENT: 'account', BLOOD_TEST_RESULT: 'lab',
};

function summarize(member: CrewDossier): Record<Source, string[]> {
  const { lastSeen, inSight, inReach, bloodTest, vaporClears, tells, physicalClues } = member;
  const sight = [member.isPlayer ? 'MacReady' : inSight
    ? inReach ? 'In sight · In reach' : 'In sight · Out of reach'
    : lastSeen ? 'Out of sight' : 'Unseen'];
  if (lastSeen && !inSight) {
    sight.push(`T${pad(lastSeen.turn)} · ${getRoomNameAt(lastSeen.pos)} · ${position(lastSeen.pos)}`);
    if (lastSeen.searched) sight.push('Searched · Trail cold');
  }
  if (vaporClears.length) sight.push('Vapor seen · T' + pad(vaporClears.at(-1)!));
  if (tells.length) sight.push('Tells · ' + tells.length);
  const last = physicalClues.at(-1);
  const field = last ? [last.kind.replaceAll('_', ' ').toLowerCase() + ' · T' + pad(last.turn),
    physicalClues.length + ' on file'] : ['No linked traces'];
  const account = ['Statements · ' + member.statements.length, 'Conflicts · ' + member.contradictionCount];
  const lab = [bloodTest ? `Blood · ${bloodTest.verdict} T${pad(bloodTest.turn)}` : 'No blood result',
    !member.alive ? 'Deceased' : member.restrained ? 'Restrained' : 'Unrestrained'];
  return { sight, field, account, lab };
}

// Filter the single sim-ranked receipt in place. A channel change restores
// all sources and vice versa, so a summary can never lead to an empty list.
export function createSources(group: HTMLElement, records: HTMLElement, changed: () => void) {
  let selected: Source | undefined;
  function select(source?: Source) {
    selected = source;
    for (const b of group.querySelectorAll('button')) {
      b.setAttribute('aria-pressed', String(b.dataset.source === source));
    }
  }
  function populate(member: CrewDossier) {
    group.replaceChildren();
    const data = summarize(member);
    for (const key of Object.keys(sources) as Source[]) {
      const hasReceipt = records.querySelector(`[data-source="${key}"]`);
      const block = document.createElement(hasReceipt ? 'button' : 'div');
      block.dataset.source = key;
      const heading = document.createElement('strong');
      heading.textContent = sources[key];
      block.append(heading);
      for (const line of data[key]) {
        const detail = document.createElement('span');
        detail.textContent = line;
        block.append(detail);
      }
      if (block instanceof HTMLButtonElement) {
        block.type = 'button';
        block.setAttribute('aria-controls', records.id);
        block.title = 'Toggle receipt filter';
        block.onclick = () => {
          select(selected === key ? undefined : key);
          changed();
        };
      }
      group.append(block);
    }
    select();
  }
  return {
    populate, select,
    get value() { return selected; },
    get title() { return selected ? sources[selected] : 'Evidence receipt'; },
  };
}
