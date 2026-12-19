import type { Channel, Entry } from './watch';

export type Selection = 'ALL' | Channel;

const descriptions: Record<Selection, string> = {
  ALL: 'All categories',
  SOCIAL: 'Check-ins, observations, accusations and testimony',
  PHYSICAL: 'Physical clues, contradictions, tests and injuries',
  SYSTEM: 'Doors, travel, repairs and station alerts',
};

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
