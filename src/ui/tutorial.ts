// Guided on-screen tour. Pure view layer: it only reads layout, never the simulation.

export const TUTORIAL_KEY = 'rose.tutorial.v1';

type View = 'map' | 'crew' | 'radio';
interface Step {
  title: string;
  text: string;
  /** CSS selector of the element to spotlight. Omit for a centered card. */
  target?: string;
  /** Narrow screens show one panel at a time: switch to the one holding the target. */
  view?: View;
}

export const STEPS: Step[] = [
  {
    title: 'Welcome to Outpost 31',
    text: 'You’re MacReady. Something is copying the crew. Find and eliminate the imitations before the station freezes. Try one action at a time with guidance, or take a tour of the terminal without spending a turn.',
  },
  {
    title: 'Orders',
    target: '#bulletin',
    text: 'The orders line suggests your next useful action, with its key in [brackets]. When you are unsure what to do, read this first.',
  },
  {
    title: 'Station map',
    target: '.map',
    view: 'map',
    text: 'You wear orange. Tap a crew member to open their file. Floor grates mark vents. Switch to CRT map to see all ten rooms. There, @ marks you, letters mark visible crew and + marks vents. A ! means an exposed Thing.',
  },
  {
    title: 'Room scan',
    target: '.scan',
    view: 'map',
    text: 'Choose a room to see visits, visible crew and vents. Map in a crew file or Traces marks a recorded tile. Last seen is a past sighting. An empty diamond is remembered evidence. Select ↩ You to return. Reading costs no turns.',
  },
  {
    title: 'Telemetry',
    target: '.readouts > section:first-child',
    view: 'map',
    text: 'The turn counter, station and local temperature, and generator power. Fuel, drums and radio show the last reading you took in person, with the turn it was read. Weather warns of blizzards and Rescue shows the helicopter ETA.',
  },
  {
    title: 'Paranoia and crew mood',
    target: '#crew-trust',
    view: 'map',
    text: 'Check the crew strip above the map. Watch their mood and the paranoia reading. An amber mutiny warning means the crew may soon tie you up.',
  },
  {
    title: 'Crew manifest',
    target: '.roster',
    view: 'crew',
    text: 'Everyone at the station. Evidence is a 0 to 100 score: higher means more cause for concern. Status shows blood test verdicts and restraints. Select a name to open their file, read evidence and keep private notes.',
  },
  {
    title: 'Blood test',
    target: '.readouts > section:last-child',
    view: 'map',
    text: 'The only sure test. Draw blood from a nearby crew member [B], heat the copper wire [H] until it reads READY, then apply it [A]. A clean result only clears someone for that moment.',
  },
  {
    title: 'Moving',
    target: '#controls > .row:nth-of-type(1)',
    view: 'map',
    text: 'Move with arrows or N, S, E, W. With a mouse, point at visible floor and click for one step. Use nearby door controls to unlock red locks. On a vent, choose an exit and jump [V]. Wait [.]. Each action costs one turn.',
  },
  {
    title: 'Investigating',
    target: '#controls > .row:nth-of-type(2)',
    view: 'map',
    text: 'Pick a nearby crew member in the target menu, then Observe [O], Question [I], Accuse [C] before witnesses, Release [L], Attack [X] or run the blood test. Buttons light up only when the action is possible.',
  },
  {
    title: 'Keeping the station alive',
    target: '#controls > .row:nth-of-type(3)',
    view: 'map',
    text: 'Fetch fuel [F] in Storage and refuel [U] at the Generator. Repair the generator [R] after a blackout. In the Radio Room repair the radio [P] or call rescue [K]. Calling is final: restrain every Thing before the helicopter lands.',
  },
  {
    title: 'Last result',
    target: '#receipt',
    text: 'Read the last result here. Ack files the bulletin without spending a turn. You can still find the transmission in the log.',
  },
  {
    title: 'Event log and timeline',
    target: '.radio',
    view: 'radio',
    text: 'Use Social for check-ins and accusations, Physical for traces and tests, or System for station events. Open Timeline [T] or View in timeline from a crew file to compare turns.',
  },
  {
    title: 'New game',
    target: 'main > form',
    text: 'New game [G] starts a fresh incident. To repeat a starting situation, open Advanced and enter the Incident ID from your log. Match the difficulty and Adaptive Things setting, too.',
  },
  {
    title: 'Terminal menu',
    target: 'header nav',
    text: 'Station [M] holds the briefing, save and load, display and audio, and the tutorial switch. Manual [?] opens the field manual. Notebook [J] compares records and notes. Amber changes the phosphor. Tutorial replays this tour.',
  },
  {
    title: 'How to play',
    text: 'Get close to crew, observe and question them, and compare their stories. Confirm suspicions with blood tests, then restrain or kill what you expose. Keep the generator fueled so the outpost doesn’t freeze. Change field guidance at any time in Station [M].',
  },
];

function storedPreference(): string | null {
  try {
    return localStorage.getItem(TUTORIAL_KEY);
  } catch {
    return null;
  }
}

export function createTutorial(startGuidance: () => void) {
  const panel = document.getElementById('tutorial') as HTMLDialogElement;
  const spot = panel.querySelector<HTMLElement>('.spot')!;
  const card = panel.querySelector<HTMLElement>('.coach')!;
  const title = document.getElementById('tutorial-title')!;
  const count = document.getElementById('tutorial-step')!;
  const text = document.getElementById('tutorial-text')!;
  const back = document.getElementById('tutorial-back') as HTMLButtonElement;
  const next = document.getElementById('tutorial-next') as HTMLButtonElement;
  const auto = document.getElementById('tutorial-auto') as HTMLInputElement;
  const pref = document.getElementById('tutorial-pref') as HTMLInputElement;
  const start = document.getElementById('guided-start')!;
  let preference = storedPreference();
  start.onclick = () => {
    panel.close();
    startGuidance();
  };
  let index = 0;
  let held: HTMLElement | null = null;

  function setEnabled(on: boolean) {
    preference = on ? 'on' : 'off';
    auto.checked = pref.checked = on;
    try {
      localStorage.setItem(TUTORIAL_KEY, on ? 'on' : 'off');
    } catch { /* storage blocked: the switch still works for this visit */ }
  }
  auto.onchange = () => setEnabled(auto.checked);
  pref.onchange = () => setEnabled(pref.checked);
  auto.checked = pref.checked = preference === 'on';

  function place() {
    const step = STEPS[index]!;
    const element = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    const rect = element?.getBoundingClientRect();
    const visible = rect && rect.width > 0 && rect.height > 0;
    panel.classList.toggle('centered', !visible);
    spot.hidden = !visible;
    card.style.top = card.style.bottom = card.style.left = card.style.translate = '';
    if (!visible) return;
    const margin = 4;
    spot.style.left = `${rect.left - margin}px`;
    spot.style.top = `${rect.top - margin}px`;
    spot.style.width = `${rect.width + margin * 2}px`;
    spot.style.height = `${rect.height + margin * 2}px`;
    // Keep the card clear of the spotlight: below it, above it, or beside a tall target.
    const gap = 24;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const below = innerHeight - rect.bottom;
    const fitsVertically = below >= height + gap || rect.top >= height + gap;
    const right = innerWidth - rect.right;
    if (!fitsVertically && Math.max(rect.left, right) >= width + gap) {
      const left = right >= width + gap ? rect.right + gap : rect.left - gap - width;
      const middle = rect.top + rect.height / 2 - height / 2;
      card.style.translate = 'none';
      card.style.left = `${left}px`;
      card.style.top = `${Math.max(8, Math.min(middle, innerHeight - height - 8))}px`;
    } else if (!fitsVertically) {
      // On short screens frame the visible part of the panel above the card.
      card.style.bottom = '8px';
      spot.style.height = Math.max(0, innerHeight - height - 22 - rect.top) + 'px';
    } else if (below >= height + gap) {
      card.style.top = `${Math.min(rect.bottom + 12, innerHeight - card.offsetHeight - 8)}px`;
    } else {
      card.style.bottom = `${Math.min(innerHeight - rect.top + 12, innerHeight - card.offsetHeight - 8)}px`;
    }
  }

  function go(to: number) {
    index = Math.max(0, Math.min(STEPS.length - 1, to));
    const step = STEPS[index]!;
    card.scrollTop = 0;
    held?.classList.remove('tutorial-target');
    if (step.view) document.querySelector<HTMLButtonElement>(`button[data-view="${step.view}"]`)?.click();
    held = step.target ? document.querySelector<HTMLElement>(step.target) : null;
    held?.classList.add('tutorial-target');

    panel.dataset.step = String(index + 1);
    title.textContent = step.title;
    text.textContent = step.text;
    count.textContent = `${index + 1} / ${STEPS.length}`;
    back.disabled = index === 0;
    start.hidden = index !== 0 && index !== STEPS.length - 1;
    next.textContent = index === 0 ? 'Full tour →' : index === STEPS.length - 1 ? 'Done' : 'Next →';
    held?.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (held && Math.max(held.getBoundingClientRect().left, innerWidth - held.getBoundingClientRect().right) < card.offsetWidth + 16) {
      // Leave room below the highlighted panel for the instructions.
      const rect = held.getBoundingClientRect();
      if (rect.bottom + card.offsetHeight + 20 > innerHeight && rect.top < card.offsetHeight + 20)
        scrollBy(0, rect.top - 8);
    }
    place();
    if (start.hidden && (document.activeElement === start || document.activeElement === document.body)) next.focus();
  }

  back.onclick = () => go(index - 1);
  next.onclick = () => (index === STEPS.length - 1 ? panel.close() : go(index + 1));
  document.getElementById('tutorial-skip')!.onclick = () => panel.close();
  panel.addEventListener('keydown', event => {
    if (event.target instanceof HTMLInputElement) return;
    if (event.key === 'ArrowRight') next.click();
    else if (event.key === 'ArrowLeft' && !back.disabled) back.click();
  });
  panel.addEventListener('close', () => {
    if (panel.open) return;
    held?.classList.remove('tutorial-target');
    held = null;
    document.querySelector<HTMLButtonElement>('button[data-view="map"]')?.click();
    scrollTo({ top: 0 });
  });
  addEventListener('resize', () => panel.open && place());
  addEventListener('scroll', () => panel.open && place(), { passive: true });

  function show() {
    for (const open of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) open.close();
    if (preference === null) setEnabled(false);
    panel.showModal();
    go(0);
    start.focus();
  }

  return { panel, show, enabled: () => preference === null || preference === 'on' };
}
