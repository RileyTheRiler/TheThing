import { buildEvidenceReceipt, type CrewDossier } from '../sim/perception';
import { receiptDetail, sourceOf } from './dossier';
import { action, el } from './paper';
import { pad } from './watch';

interface Links {
  alibi(turn: number): void;
  log?: (turn: number) => void;
  logged: Set<number>;
  quote(name: string, stamp: string, text: string): HTMLButtonElement;
}

// Present the same receipt in either order. A report's filing date can
// differ from the date described in an alibi or on a physical trace.
export function showReceipts(member: CrewDossier, list: HTMLElement, order: HTMLSelectElement, links: Links) {
  const ranked = buildEvidenceReceipt(member).map(evidence => {
    const { label, conflict, about } = receiptDetail(member, evidence);
    const item = el('li');
    item.dataset.filed = String(evidence.turn);
    item.dataset.kind = evidence.kind;
    item.dataset.source = sourceOf[evidence.kind];
    const physical = conflict?.kind === 'PHYSICAL';
    item.dataset.channel = physical || evidence.kind === 'PHYSICAL' || evidence.kind === 'TRACKS'
      || evidence.kind === 'BLOOD_TEST_RESULT' ? 'PHYSICAL' : 'SOCIAL';
    const weight = evidence.weight > 0 ? '+' + evidence.weight : String(evidence.weight);
    const filed = 'T' + pad(evidence.turn);
    item.append(el('b', [filed, weight, physical ? 'PHYSICAL CONTRADICTION' : label].join(' · ')));
    if (conflict) {
      const badge = el('span', conflict.kind + ' / T' + pad(conflict.aboutTurn));
      badge.dataset.conflict = conflict.kind;
      item.append(badge);
    }

    const message = conflict ? conflict.message : evidence.text;
    item.append(el('br'), message);
    const test = member.bloodTest;
    if (test && evidence.kind !== 'BLOOD_TEST_RESULT') {
      const when = evidence.turn === test.turn ? 'on' : evidence.turn < test.turn ? 'before' : 'after';
      const date = el('small', 'Filed ' + when + ' test turn T' + pad(test.turn));
      date.dataset.timing = when;
      item.append(date);
    }

    const tools = el('div', '', 'receipt-tools');
    const { log } = links;
    if (log && links.logged.has(evidence.turn)) {
      const link = action('Timeline ' + filed, () => log(evidence.turn), 'timeline');
      link.dataset.logTurn = String(evidence.turn);
      link.setAttribute('aria-label', 'Timeline ' + filed + ' · view filing turn');
      tools.append(link);
    }
    if (about !== undefined) {
      const check = action('Alibis T' + pad(about), () => links.alibi(about), 'notebook');
      check.setAttribute('aria-label', 'Alibis T' + pad(about) + ' · check the turn described');
      check.dataset.about = String(about);
      tools.append(check);
    }
    const source = conflict ? conflict.kind + ' / T' + pad(conflict.aboutTurn) + ' · Conflict' : label;
    tools.append(links.quote(member.name, filed + ' · ' + source, message));
    item.append(tools);
    return { turn: evidence.turn, item };
  });

  function draw() {
    const rows = order.value === 'time' ? [...ranked].sort((a, b) => b.turn - a.turn) : ranked;
    list.replaceChildren(...rows.map(row => row.item));
  }
  order.value = 'rank';
  order.hidden = new Set(ranked.map(row => row.turn)).size < 2;
  order.onchange = draw;
  draw();
}
