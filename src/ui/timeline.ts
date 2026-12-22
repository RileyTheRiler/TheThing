import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { position, sectorName, type Entry, type start } from './watch';
import { action, el } from './paper';
import { createChannels, quickFilters, type Selection } from './channels';

interface TimelineSource {
  view: Pick<PlayerView, 'crew' | 'turn'>;
  lines: readonly Entry[];
  commandLog: ReturnType<typeof start>['commandLog'];
}

// Event codes also cover failed attempts. A survivor who fights off an
// ambush gets an ASSIMILATION event in the public log.
export const labels: Record<NonNullable<Entry['type']>, string> = {
  MOVE: 'Movement', VENT: 'Vent', OBSERVE: 'Observation', INTERROGATE: 'Questioning',
  BLOOD_TEST_START: 'Blood sample', BLOOD_TEST_HEAT: 'Wire heat', BLOOD_TEST_RESULT: 'Blood result',
  ATTACK: 'Combat', ASSIMILATION: 'Ambush', DEATH: 'Death', SABOTAGE: 'Station alert',
  REPAIR: 'Station report', THERMAL: 'Temperature', GAME_END: 'End of watch',
  CONTRADICTION: 'Contradiction', TELL: 'Tell', ACCUSE: 'Accusation', RESTRAIN: 'Restraint',
  MUTINY: 'Crew unrest', DOOR: 'Door', EVIDENCE_FOUND: 'Field evidence',
};

// A testimony dispute may be filed under two names, even though the public
// transmission has just one subject. Never guess a speaker from anonymous text.
export function subjects(line: Entry, crew: CrewDossier[]) {
  return crew.filter(member => member.id === line.subjectId || member.id === line.partnerId ||
    (line.type === 'CONTRADICTION' && member.contradictions.some(
      c => c.turn === line.turn && c.message === line.message,
    )));
}

function matchesKind(line: Entry, kind: string) {
  if (kind === 'social-alerts') return line.channel === 'SOCIAL' || line.category === 'Alerts';
  if (kind === 'physical-doors') return line.channel === 'PHYSICAL' || line.type === 'DOOR';
  if (kind === 'blood') return line.type?.startsWith('BLOOD_TEST_');
  if (kind === 'Station') return !line.type || ['REPAIR', 'SABOTAGE', 'THERMAL', 'DOOR'].includes(line.type);
  return !kind || kind === line.category || kind === line.type;
}

export function createTimeline(current: () => TimelineSource, openFile: (id: CrewId, category: Selection) => void) {
  const panel = document.querySelector<HTMLDialogElement>('#timeline')!;
  const crew = panel.querySelector<HTMLSelectElement>('#timeline-crew')!;
  const kind = panel.querySelector<HTMLSelectElement>('#timeline-kind')!;
  const records = panel.querySelector<HTMLElement>('#timeline-records')!;
  const count = panel.querySelector<HTMLElement>('#timeline-count')!;
  const stamp = panel.querySelector<HTMLElement>('#timeline-turn')!;
  const reset = panel.querySelector<HTMLButtonElement>('#timeline-reset')!;
  const channels = createChannels(panel.querySelector('#timeline-channels')!, records, draw);

  const syncKind = quickFilters(panel.querySelector('#timeline-kinds')!, records, {
    '': 'All', Evidence: 'Evidence', 'social-alerts': 'Social / Alerts',
    'physical-doors': 'Physical / Doors', blood: 'Blood test',
  }, value => {
    kind.value = value;
    draw();
  });

  function transmission(line: Entry, people: CrewDossier[]) {
    const item = document.createElement('div');
    item.className = 'transmission';
    item.dataset.channel = line.channel;
    if (line.event?.evidenceId !== undefined) item.dataset.discovery = String(line.event.evidenceId);
    const heading = document.createElement('div');
    const label = document.createElement('b');
    label.textContent = line.type ? labels[line.type] : line.category;
    if (line.type === 'THERMAL' && line.subjectId) label.textContent = 'Hypothermia warning';
    if (line.partnerId) label.textContent = 'Check-in';
    if (line.channel === 'PHYSICAL' && line.type === 'OBSERVE') label.textContent = 'Physical clue';
    if (line.channel === 'PHYSICAL' && line.type === 'CONTRADICTION') label.textContent = 'Physical contradiction';
    heading.append(label);
    for (const person of people) {
      const link = document.createElement('button');
      link.textContent = person.name;
      link.setAttribute('aria-haspopup', 'dialog');
      link.setAttribute('aria-controls', 'file');
      link.onclick = () => openFile(person.id, channels.value);
      heading.append(link);
    }
    item.append(heading, line.message);
    return item;
  }

  function draw() {
    syncKind(kind.value);
    const { view, lines, commandLog } = current();
    // Include quiet orders only on the unfiltered sheet. Never turn a
    // command into a transmission or a match for a crew or source query.
    const orders = !kind.value && !crew.value && channels.value === 'ALL' ? commandLog() : undefined;
    const turns = new Map<number, Entry[]>();
    for (const line of lines) {
      if (!turns.has(line.turn)) turns.set(line.turn, []);
      turns.get(line.turn)!.push(line);
    }
    for (const turn of orders?.keys() ?? []) if (!turns.has(turn)) turns.set(turn, []);
    const fragment = document.createDocumentFragment();
    let matches = 0;
    for (const [turn, entries] of [...turns].sort(([a], [b]) => b - a)) {
      const rows = entries.map(line => {
        const people = subjects(line, view.crew);
        const hit = channels.matches(line) && matchesKind(line, kind.value)
          && (!crew.value || people.some(p => p.id === crew.value));
        return { line, people, hit };
      });
      const order = orders?.get(turn);
      if (!order && !rows.some(row => row.hit)) continue;
      const group = document.createElement('div');
      group.className = 'timeline-turn';
      group.dataset.turn = String(turn);
      const title = document.createElement('h3');
      title.textContent = 'T' + String(turn).padStart(2, '0');
      const events = document.createElement('div');
      if (order) {
        const strip = el('div', '', 'turn-order');
        strip.append(el('strong', 'Command / ' + order.command),
          el('span', 'End / ' + sectorName(order.pos) + ' · ' + position(order.pos)));
        if (order.changes.length) strip.append(el('span', order.changes.join(' · '), 'turn-changes'));
        // Sightings are readings beside the command. Do not count them as
        // transmissions, assign them a channel or use them as filter hits.
        const seen = order.contacts.filter(m => m.change);
        if (seen.length) {
          const links = el('div', '', 'turn-sightings');
          for (const { id, name, pos, change } of seen) {
            const text = name + ' ' + change + ' · ' + position(pos);
            const link = action(text, () => openFile(id, 'ALL'), 'file');
            link.title = 'Open current file · no turn';
            link.setAttribute('aria-label', text + ' · ' + title.textContent + ' · ' + link.title);
            links.append(link);
          }
          strip.append(links);
        }
        if (!rows.length) strip.append(el('span', 'No transmissions.', 'turn-quiet'));
        events.append(strip);
      }
      const context = document.createElement('details');
      const summary = document.createElement('summary');
      context.append(summary);
      let others = 0;
      for (const { line, people, hit } of rows) {
        if (hit) {
          matches++;
          events.append(transmission(line, people));
        } else {
          others++;
          context.append(transmission(line, people));
        }
      }
      if (others) {
        summary.textContent = `Other transmissions this turn (${others})`;
        events.append(context);
      }
      group.append(title, events);
      fragment.append(group);
    }
    count.textContent = `${matches} record${matches === 1 ? '' : 's'}`;
    if (!fragment.childElementCount) {
      const empty = document.createElement('p');
      empty.textContent = 'No matching transmissions. Try another crew file or reset the filters.';
      fragment.append(empty);
    }
    records.replaceChildren(fragment);
    records.scrollTop = 0;
  }

  function show(id?: CrewId, category: Selection = 'ALL', link?: number | 'latest' | { turn: number }) {
    channels.select(category);
    const { view } = current();
    crew.replaceChildren(new Option('All crew', ''), ...view.crew.map(m => new Option(m.name, m.id)));
    crew.value = id ?? '';
    kind.value = typeof link === 'number' ? 'EVIDENCE_FOUND' : '';
    stamp.textContent = `Turn ${String(view.turn).padStart(2, '0')}`;
    draw();
    panel.showModal();
    panel.scrollTop = 0;
    if (link !== undefined) {
      const row = records.querySelector<HTMLElement>(link === 'latest'
        ? '.timeline-turn h3' : typeof link === 'number'
          ? `[data-discovery="${link}"]` : `.timeline-turn[data-turn="${link.turn}"] h3`);
      if (row) {
        row.tabIndex = -1;
        row.focus();
        row.scrollIntoView({ block: 'nearest' });
      }
    }
  }
  crew.onchange = kind.onchange = draw;
  reset.onclick = () => {
    crew.value = kind.value = '';
    channels.select('ALL');
    draw();
    crew.focus();
  };
  panel.onclose = () => {
    // A queued close event can arrive after a quick Escape, T sequence.
    if (panel.open) return;
    records.replaceChildren();
    crew.replaceChildren();
    stamp.textContent = count.textContent = '';
  };
  return { show, panel };
}
