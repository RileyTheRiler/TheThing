import type { CrewDossier, PlayerView } from '../sim/perception';
import type { Contradiction, CrewId } from '../sim/types';
import { pad, recordLabel, type Entry } from './watch';
import { createChannels, type Selection } from './channels';

interface TimelineSource {
  view: Pick<PlayerView, 'crew' | 'turn'>;
  lines: readonly Entry[];
}

// A testimony dispute may be filed under two names, even though the public
// transmission has just one subject. Never guess a speaker from anonymous text.
function subjects(line: Entry, crew: CrewDossier[]) {
  return crew.filter(member => member.id === line.subjectId || member.id === line.partnerId ||
    line.conflict?.crewIds.includes(member.id));
}

const sources = {
  SELF: 'Changed account', WITNESS: 'Your sighting',
  TESTIMONY: 'Two accounts', PHYSICAL: 'Trace on file',
};

// Separate the time under dispute from the time of questioning. Only quote
// records already on file at that point. A later sighting cannot prove an alibi.
function comparison(conflict: Contradiction, people: CrewDossier[], quoted: Set<string>) {
  const notes = document.createElement('dl');
  notes.className = 'comparison';
  function cite(turn: number, name: string, text: string) {
    // Two disputes can arise from the same interview, e.g. a changed story
    // that also conflicts with a sighting. Quote it once in the turn group.
    const key = `${turn}/${name}/${text}`;
    if (quoted.has(key)) return;
    quoted.add(key);
    const stamp = document.createElement('dt');
    stamp.textContent = `T${pad(turn)} · ${name}`;
    const quote = document.createElement('dd');
    quote.textContent = text;
    notes.append(stamp, quote);
  }
  for (const person of people) {
    if (!conflict.crewIds.includes(person.id)) continue;
    const statements = person.statements.filter(s => s.aboutTurn === conflict.aboutTurn && s.turn <= conflict.turn);
    const relevant = conflict.kind === 'SELF' ? statements : statements.slice(-1);
    for (const s of relevant) cite(s.turn, person.name, s.text);
    if (conflict.kind !== 'PHYSICAL') continue;
    for (const c of person.physicalClues) {
      if (c.placedTurn === conflict.aboutTurn && c.turn <= conflict.turn) cite(c.turn, 'Seen', c.detail);
    }
  }
  return notes;
}

function matchesKind(line: Entry, kind: string) {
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

  function transmission(line: Entry, people: CrewDossier[], quoted?: Set<string>) {
    const item = document.createElement('div');
    item.className = 'transmission';
    item.dataset.channel = line.channel;
    const heading = document.createElement('div');
    const label = document.createElement('b');
    label.textContent = recordLabel(line);
    const statement = line.type === 'INTERROGATE' && people[0]?.statements.find(
      s => s.turn === line.turn && line.message.endsWith(s.text),
    );
    if (statement) label.textContent += ' · about T' + pad(statement.aboutTurn);
    heading.append(label);
    for (const person of people) {
      const link = document.createElement('button');
      link.textContent = person.name;
      link.setAttribute('aria-haspopup', 'dialog');
      link.setAttribute('aria-controls', 'file');
      link.onclick = () => openFile(person.id, channels.value);
      heading.append(link);
    }
    item.append(heading);
    if (line.conflict) {
      item.classList.add('dispute');
      const source = document.createElement('strong');
      source.textContent = `T${pad(line.conflict.aboutTurn)} / ${sources[line.conflict.kind]}`;
      item.append(source);
      // When isolating discrepancies, bring their sources out of the
      // collapsed context without counting them again as matching events.
      if (kind.value === 'CONTRADICTION' && quoted) {
        const notes = comparison(line.conflict, people, quoted);
        if (notes.childElementCount) item.append(notes);
      }
    }
    item.append(line.message);
    return item;
  }

  function draw() {
    const { view, lines } = current();
    const turns = new Map<number, Entry[]>();
    for (const line of lines) {
      if (!turns.has(line.turn)) turns.set(line.turn, []);
      turns.get(line.turn)!.push(line);
    }
    const fragment = document.createDocumentFragment();
    let matches = 0;
    for (const [turn, entries] of [...turns].sort(([a], [b]) => b - a)) {
      const rows = entries.map(line => {
        const people = subjects(line, view.crew);
        const hit = channels.matches(line) && matchesKind(line, kind.value)
          && (!crew.value || people.some(p => p.id === crew.value));
        return { line, people, hit };
      });
      if (!rows.some(row => row.hit)) continue;
      const group = document.createElement('div');
      group.className = 'timeline-turn';
      const title = document.createElement('h3');
      title.textContent = 'T' + String(turn).padStart(2, '0');
      const events = document.createElement('div');
      const quoted = new Set<string>();
      const context = document.createElement('details');
      const summary = document.createElement('summary');
      context.append(summary);
      let others = 0;
      for (const { line, people, hit } of rows) {
        if (hit) {
          matches++;
          events.append(transmission(line, people, quoted));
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
    if (!matches) {
      const empty = document.createElement('p');
      empty.textContent = 'No matching transmissions. Try another crew file or reset the filters.';
      fragment.append(empty);
    }
    records.replaceChildren(fragment);
    records.scrollTop = 0;
  }

  function show(id?: CrewId, category: Selection = 'ALL', recordType = '') {
    channels.select(category);
    const { view } = current();
    crew.replaceChildren(new Option('All crew', ''), ...view.crew.map(m => new Option(m.name, m.id)));
    crew.value = id ?? '';
    kind.value = recordType;
    stamp.textContent = `Turn ${String(view.turn).padStart(2, '0')}`;
    draw();
    panel.showModal();
    panel.scrollTop = 0;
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
