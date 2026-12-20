import type { PlayerView } from '../sim/perception';
import { guardCommandPress } from './keys';
import { el } from './paper';
import { codes } from './passage';
import { station } from './station';
import { pad, type Entry, type Injury } from './watch';

// The selected parka can change during a turn. Always use the actual speaker,
// the words they spoke and the date they described. A failed question has
// no new alibi, even when that speaker has an earlier statement on file.
export function createExchange(compare: (turn: number) => void, hear: (turn: number) => void) {
  const button = document.querySelector<HTMLButtonElement>('#exchange')!;
  guardCommandPress(button, () => button.onclick);
  function clear() {
    button.hidden = true;
    button.classList.remove('loss');
    button.onclick = null;
    button.replaceChildren();
    button.removeAttribute('aria-label');
    button.removeAttribute('aria-controls');
    button.removeAttribute('title');
  }
  function showLoss(turn: number, injuries: readonly Injury[]) {
    const stamp = 'T' + pad(turn);
    const notes = injuries.map(m => m.name + ' HP ' + m.from + ' → ' + m.to);
    const short = el('span', '', 'exchange-short');
    for (const m of injuries.slice(0, 2)) {
      short.append(el('strong', (m.isPlayer ? 'You' : m.name) + ' ' + m.from + '→' + m.to + ' HP'));
    }
    if (injuries.length === 1) short.append(el('span', stamp + ' ↗'));
    const link = 'Review ' + stamp + ' in Timeline';
    button.classList.add('loss');
    button.append(short, el('span', notes.join(' · '), 'exchange-line'), el('strong', link + ' ↗', 'exchange-link'));
    button.title = [...notes, link, 'No turn'].join(' · ');
    button.setAttribute('aria-label', button.title);
    button.setAttribute('aria-controls', 'timeline');
    button.onclick = () => hear(turn);
    button.hidden = false;
  }
  function show(view: PlayerView, lines: readonly Entry[], injuries: readonly Injury[], headline?: Entry) {
    clear();
    if (view.ended) return;
    const line = lines.find(e => e.type === 'INTERROGATE') ?? lines.find(e => e.partnerId);
    if (!line && injuries.length) return showLoss(view.turn, injuries);
    if (!line || line.turn !== view.turn || !line.subjectId) return;
    const speaker = view.crew.find(m => m.id === line.subjectId);
    if (!speaker) return;
    const response = line.type === 'INTERROGATE' && speaker.statements.find(s =>
      s.turn === line.turn && s.speakerId === speaker.id && line.message.endsWith(s.text));
    const spoken = 'T' + pad(line.turn);
    let summary: string, detail: string, hint: string;
    if (response) {
      const room = response.claimedRoom;
      const place = station.rooms.find(r => r.id === room)?.name ?? 'Corridor';
      const about = 'T' + pad(response.aboutTurn);
      const short = room ? codes[room] : 'Corridor';
      summary = speaker.name + ' claims';
      detail = short + ' · ' + about;
      hint = 'Compare ' + about + ' in Alibis';
      button.setAttribute('aria-controls', 'notebook');
      button.onclick = () => compare(response.aboutTurn);
      const company = response.claimedCompanions.map(id => view.crew.find(m => m.id === id)?.name).filter(Boolean);
      const claim = place + ' · ' + about + (company.length ? ' with ' + company.join(', ') : '');
      button.append(el('span', line === headline ? summary + ' ' + claim : line.message, 'exchange-line'));
    } else {
      const partner = view.crew.find(m => m.id === line.partnerId);
      summary = partner ? 'Check-in' : speaker.name + ' · Reply';
      detail = spoken;
      hint = 'Read ' + spoken + ' in Timeline';
      button.setAttribute('aria-controls', 'timeline');
      button.onclick = () => hear(line.turn);
      button.append(el('span', line === headline ? (partner ? speaker.name + ' and ' + partner.name : summary)
        : line.message, 'exchange-line'));
    }
    const compact = el('span', '', 'exchange-short');
    compact.append(el('strong', summary), el('span', detail + ' ↗'));
    button.append(compact, el('strong', hint + ' ↗', 'exchange-link'));
    button.title = [spoken, line.message, hint, 'No turn'].join(' · ');
    button.setAttribute('aria-label', button.title);
    button.hidden = false;
  }
  return { show, clear };
}
