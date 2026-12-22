import { getDoorActions } from '../sim/environment';
import { getRoomNameAt, VENT_BY_ID } from '../sim/map';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { Action } from '../sim/types';
import { action, el } from './paper';
import { gameKeys } from './keys';
import { pad, position, sectorName } from './watch';

interface Reference {
  view: PlayerView;
  selected?: CrewDossier;
  commands: ReadonlyMap<string, Action>;
}

// Read the binding for the selected exit and the actual subject of the
// sample. Neither a change of target nor a remote scan changes these.
function instrument({ view, selected, commands }: Reference, page: number) {
  const { pos } = view.player;
  const test = view.bloodTest;
  const supply = view.powerOn ? 'Power on' : 'Power off';
  switch (page) {
    case 0: return [sectorName(pos) + ' ' + position(pos), ...getDoorActions(view).map(item => item.label)].join(' · ');
    case 1: return (selected ? 'Target · ' + selected.name : 'No target in reach') + ' / Crew ' + view.crewMood;
    case 2: {
      const vent = commands.get('v');
      return vent?.type === 'VENT_MOVE'
        ? 'Selected exit · ' + getRoomNameAt(VENT_BY_ID[vent.destVentId]!.coord) : 'No vent jump available here';
    }
    case 3: {
      const subject = view.crew.find(m => m.id === test.targetId);
      return subject ? 'Sample · ' + subject.name + ' / ' + test.phase + ' · ' + test.wireTemp + '°C'
        : 'No active sample' + (selected ? ' / Target · ' + selected.name : '');
    }
    case 4: return [supply, view.stationTemp + '°C', view.station.stormActive ? 'Blizzard' : 'Clear',
      view.station.carryingFuel ? 'Carrying fuel' : '', view.station.rescueEta === null ? '' : 'ETA T' + pad(view.station.rescueEta)]
      .filter(Boolean).join(' · ');
    default: return 'Turn commands for this selection';
  }
}

export function createManual(current: () => Reference, inset: (svg: SVGSVGElement) => void) {
  const guide = document.querySelector<HTMLDialogElement>('#guide')!;
  const paper = guide.querySelector<HTMLElement>('#manual-paper')!;
  const index = guide.querySelector<HTMLElement>('#manual-contents')!;
  const select = guide.querySelector<HTMLSelectElement>('#manual-section')!;
  const now = guide.querySelector<HTMLElement>('#manual-now')!;
  const chart = guide.querySelector<SVGSVGElement>('#manual-position svg')!;
  const pages = [...paper.querySelectorAll('article')];
  // The same manual opens from both views. Keep the terminal's keycaps
  // intact and show the instructions for the controls the player has.
  const variants = [...paper.querySelectorAll<HTMLElement>('[data-field-help]')].map(node => ({
    node, terminal: [...node.childNodes], field: document.createTextNode(node.dataset.fieldHelp!),
  }));
  const back = guide.querySelector<HTMLButtonElement>('#back')!;
  const next = guide.querySelector<HTMLButtonElement>('#next')!;
  const count = guide.querySelector('#page')!;
  let page = 0;
  const tabs = pages.map((section, i) => {
    const key = String(i + 1);
    const label = section.dataset.chapter!;
    const button = action(label, () => show(i));
    button.prepend(el('kbd', key));
    button.dataset.section = key;
    button.setAttribute('aria-controls', paper.id);
    button.setAttribute('aria-keyshortcuts', key);
    index.append(button);
    select.add(new Option(pad(i + 1) + ' / ' + label, key));
    return button;
  });

  function show(i: number) {
    page = i;
    const section = pages[i]!;
    pages.forEach((a, j) => { a.hidden = j !== i; });
    tabs.forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
    select.selectedIndex = i;
    count.textContent = (i + 1) + ' / ' + pages.length;
    if (i === 0 && document.activeElement === back) next.focus({ preventScroll: true });
    if (index.contains(document.activeElement)) tabs[i]!.focus();
    back.disabled = i === 0;
    next.textContent = i === pages.length - 1 ? 'Done' : 'Next →';

    const desk = current();
    now.replaceChildren(el('b', 'T' + pad(desk.view.turn)));
    if (desk.view.ended) now.append('Watch closed');
    else {
      now.append(el('span', instrument(desk, i)));
      const keys = [...(section.dataset.keys ?? desk.commands.keys())].filter(k => desk.commands.has(k));
      if (!gameKeys()) now.append(el('span', 'Game shortcuts off · Station', 'manual-ready'));
      else if (keys.length) {
        const ready = el('span', 'Ready on return', 'manual-ready');
        for (const key of keys) ready.append(' ', el('kbd', key.toUpperCase()));
        now.append(ready);
      }
    }
    paper.scrollTop = 0;
  }

  document.getElementById('help')!.onclick = () => {
    const simple = document.body.classList.contains('in-field');
    for (const { node, terminal, field } of variants) node.replaceChildren(...(simple ? [field] : terminal));
    show(0);
    inset(chart);
    guide.showModal();
  };
  select.onchange = () => show(select.selectedIndex);
  back.onclick = () => show(page - 1);
  next.onclick = () => page === pages.length - 1 ? guide.close() : show(page + 1);
  guide.querySelector<HTMLButtonElement>('#close-guide')!.onclick = () => guide.close();
  guide.onclose = () => {
    if (guide.open) return;
    now.replaceChildren();
    chart.replaceChildren();
  };

  // The manual consumes game keys. Let a focused native menu handle
  // its own arrows, paging and type-ahead.
  return (event: KeyboardEvent) => {
    if (!guide.open) return false;
    const { key } = event;
    if (key === '?') {
      event.preventDefault();
      guide.close();
    } else if (event.target !== select) {
      if (key === 'PageUp' || key === 'PageDown') {
        event.preventDefault();
        paper.scrollBy(0, paper.clientHeight * (key === 'PageDown' ? .9 : -.9));
      } else if (key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault();
        (key === 'ArrowLeft' ? back : next).click();
      } else if (/^[1-6]$/.test(key)) show(Number(key) - 1);
    }
    return true;
  };
}
