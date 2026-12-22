import { action, el } from './paper';
import type { Archive } from './replay';
import { pad, type WatchFix } from './watch';

type File = NonNullable<WatchFix['file']>;

// Use one account of the pre-command file in the two viewers and export.
// A test gets its own date even when a later statement has been filed.
export function fileLines(file: File) {
  const { name, turn, evidenceScore, exposed, restrained, bloodTest, latest } = file;
  const status = ['Before order · T' + pad(turn), name, 'Concern ' + evidenceScore + '/100'];
  if (exposed) status.push('Exposed');
  if (restrained) status.push('Restrained');
  if (bloodTest) status.push('Test ' + bloodTest.verdict + ' T' + pad(bloodTest.turn));
  const lines = [status.join(' · ')];
  if (!latest.length) lines.push('No receipts on file.');
  for (const item of latest) {
    if (item.kind === 'BLOOD_TEST_RESULT') continue;
    const about = item.about === undefined || item.about === item.turn ? '' : ' about T' + pad(item.about);
    lines.push('Filed T' + pad(item.turn) + ' · ' + item.kind.replaceAll('_', ' ') + about + ' · ' + item.text);
  }
  return lines;
}

export function beforeOrder(file: File) {
  const block = el('aside', '', 'before-order');
  block.dataset.before = String(file.turn);
  const [heading, ...lines] = fileLines(file);
  block.append(el('strong', heading), ...lines.map(text => el('span', text)));
  return block;
}

export function showCrewOrders(archive: Archive | null, open?: (id: File['id']) => void) {
  const panel = document.getElementById('crew-orders') as HTMLDetailsElement;
  panel.open = false;
  panel.hidden = true;
  panel.replaceChildren();
  if (!archive || !open) return;

  const orders = [...archive.readings.values()].flatMap(r => r.file ? [r.file] : []);
  if (!orders.length) return;
  const list = el('div');
  for (const member of archive.report.crew) {
    const count = orders.filter(file => file.id === member.id).length;
    if (!count) continue;
    const button = action(member.name + ' · ' + count, () => open(member.id), 'personnel');
    button.dataset.orders = member.id;
    button.setAttribute('aria-label', 'Review orders for ' + member.name + ' · ' + count);
    list.append(button);
  }
  panel.append(el('summary', 'Crew orders · ' + orders.length),
    el('p', 'Check what was on file before each order. Coverage starts when you begin or load a watch.'), list);
  panel.hidden = false;
}
