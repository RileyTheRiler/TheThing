import type { Channel, Entry } from './watch';

export type Selection = 'ALL' | Channel;

const descriptions: Record<Selection, string> = {
  ALL: 'All categories',
  SOCIAL: 'Check-ins, observations, accusations and testimony',
  PHYSICAL: 'Physical clues, contradictions, tests and injuries',
  SYSTEM: 'Doors, travel, repairs and station alerts',
};

// Keep the native select as the source of truth wherever one is present.
export function quickFilters(group: HTMLElement, records: HTMLElement,
  labels: Record<string, string>, choose: (value: string) => void) {
  const buttons = Object.entries(labels).map(([value, label]) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.dataset.filter = value;
    button.textContent = label;
    button.setAttribute('aria-controls', records.id);
    button.onclick = () => choose(value);
    group.append(button);
    return button;
  });
  return (value: string) => {
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.filter === value));
  };
}

// Each log keeps its own selection. Selecting a category never dispatches a turn.
export function createChannels(group: HTMLElement, records: HTMLElement, refresh: () => void) {
  let selected: Selection = 'ALL';
  const buttons = (Object.keys(descriptions) as Selection[]).map(channel => {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = channel;
    button.dataset.channel = channel;
    button.title = descriptions[channel];
    button.setAttribute('aria-controls', records.id);
    button.onclick = () => {
      select(channel);
      refresh();
    };
    group.append(button);
    return button;
  });
  function select(value: Selection) {
    selected = value;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.channel === selected));
  }
  select('ALL');
  return {
    select,
    get value() { return selected; },
    matches: (entry: Entry) => selected === 'ALL' || entry.channel === selected,
  };
}
