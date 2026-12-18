import type { CrewId } from '../sim/types';
import type { start } from './watch';

type Watch = ReturnType<typeof start>;

// Build the index exclusively from the same public records used by the radio.
export function timeline(current: () => Watch, openFile: (id: CrewId) => void) {
  const panel = document.querySelector<HTMLDialogElement>('#timeline')!;
  const subject = panel.querySelector<HTMLSelectElement>('#subject')!;
  const kind = panel.querySelector<HTMLSelectElement>('#kind')!;
  const records = panel.querySelector<HTMLElement>('#records')!;

  function draw() {
    const { lines, state } = current();
    const matches = lines.filter(line =>
      (!subject.value || subject.value === line.subject) &&
      (!kind.value || (kind.value === 'Blood tests' ? line.sample : kind.value === line.category)));
    const selected = new Set(matches);
    const turns = new Map<number, typeof lines>();
    for (const line of lines) {
      if (!turns.has(line.turn)) turns.set(line.turn, []);
      turns.get(line.turn)!.push(line);
    }
    panel.querySelector('#matches')!.textContent = matches.length
      ? `${matches.length} records / Newest turn first · Select a name for notes.`
      : 'No matching records. Try another crew member or clear the filters.';
    records.replaceChildren();
    for (const [turn, entries] of [...turns].reverse()) {
      const hits = entries.filter(entry => selected.has(entry));
      if (!hits.length) continue;
      const heading = document.createElement('h3');
      heading.textContent = 'Turn ' + String(turn).padStart(2, '0');
      records.append(heading);
      const context = document.createElement('details');
      const label = document.createElement('summary');
      label.textContent = `Other transmissions this turn (${entries.length - hits.length})`;
      context.append(label);
      for (const entry of entries) {
        const row = document.createElement('div');
        row.className = entry.category;
        const id = entry.subject;
        if (id) {
          const link = document.createElement('button');
          link.textContent = state.crew[id].name;
          link.setAttribute('aria-haspopup', 'dialog');
          link.onclick = () => openFile(id);
          row.append(link, ' ');
        }
        row.append(entry.message);
        (selected.has(entry) ? records : context).append(row);
      }
      if (entries.length > hits.length) records.append(context);
    }
    records.scrollTop = 0;
  }

  function show(id?: CrewId) {
    const { state } = current();
    subject.replaceChildren(new Option('All crew', ''));
    for (const key of state.crewOrder) subject.add(new Option(state.crew[key].name, key));
    subject.value = id ?? '';
    kind.value = '';
    draw();
    if (!panel.open) panel.showModal();
    subject.focus();
  }
  subject.onchange = kind.onchange = draw;
  panel.querySelector<HTMLButtonElement>('#clear-ledger')!.onclick = () => show();
  return { show, panel };
}
