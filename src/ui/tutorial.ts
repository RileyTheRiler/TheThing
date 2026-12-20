// Guided on-screen tour. Pure view layer: it only reads layout, never the simulation.

import { gameKeys, keyHints } from './keys';

export const TUTORIAL_KEY = 'rose.tutorial.v1';

type View = 'map' | 'crew' | 'radio';
interface Step {
  title: string;
  text: string;
  buttonsOnly?: string;
  /** CSS selector of the element to spotlight. Omit for a centered card. */
  target?: string;
  /** Narrow screens show one panel at a time: switch to the one holding the target. */
  view?: View;
}

export const STEPS: Step[] = [
  {
    title: 'Welcome to Outpost 31',
    view: 'map',
    text: 'You’re MacReady, in orange. Something is copying the crew. Use blood tests to identify the imitations. Eliminate them before the outpost freezes.',
  },
  {
    title: 'Orders',
    buttonsOnly: 'Orders list useful commands. Game shortcuts are off. Use the buttons or turn shortcuts on in Station. Reading takes no time.',
    target: '#bulletin',
    text: 'Orders list useful commands for the current situation. The letters in brackets are keyboard shortcuts. Reading takes no time.',
  },
  {
    title: 'Station map',
    target: '.map',
    view: 'map',
    text: 'You wear orange. Tap crew to see files. Plan [Z] lists rooms and sightings. On CRT, @ marks you, letters mark visible crew, + marks vents, and ! marks an exposed Thing.',
  },
  {
    title: 'Room scan',
    target: '.scan',
    view: 'map',
    text: 'Inspect a room or follow a recorded tile from a crew file or Traces. An empty diamond marks remembered evidence. Select ↩ You to return. Scanning costs no turns.',
  },
  {
    title: 'Telemetry',
    target: '.readouts > section:first-child',
    view: 'map',
    text: 'Check the turn, heat and power. Fuel, drums and radio readings carry the turn you visited. Check Weather for blizzards and Rescue for the helicopter ETA.',
  },
  {
    title: 'Paranoia and crew mood',
    target: '#crew-trust',
    view: 'map',
    text: 'Check crew mood and paranoia here. A mutiny warning means the crew may soon tie you up.',
  },
  {
    title: 'Crew manifest',
    target: '.roster',
    view: 'crew',
    text: 'Check last sightings, test results and restraints. A higher evidence score means more cause for concern. Select a name to read the file or add a private note.',
  },
  {
    title: 'Blood test',
    target: '.readouts > section:last-child',
    view: 'map',
    text: 'Draw blood [B] from nearby crew. Heat the wire [H] until READY, then apply it [A]. Check the sample name. A clean result only clears someone for that moment.',
  },
  {
    title: 'Moving',
    buttonsOnly: 'Use the compass buttons. Click visible floor for one step. Unlock red locks with the nearby door controls. On a vent, choose an exit and jump. Each action costs one turn.',
    target: '#controls > .row:nth-of-type(1)',
    view: 'map',
    text: 'Use arrows or N, S, E, W. Click visible floor for one step. Unlock red locks with the nearby door controls. On a vent, choose an exit and jump [V]. Wait [.]. Each action costs one turn.',
  },
  {
    title: 'Investigating',
    target: '#controls > .row:nth-of-type(2)',
    view: 'map',
    text: 'Choose nearby crew, then Observe [O], Question [I], Accuse [C], Release [L], Attack [X] or draw blood [B]. Only available actions light up.',
  },
  {
    title: 'Keeping the station alive',
    target: '#controls > .row:nth-of-type(3)',
    view: 'map',
    text: 'Fetch fuel [F] in Storage. Refuel [U] or restart [R] at the Generator. In the Radio Room repair [P] or call rescue [K]. If you call, restrain all Things before landing.',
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
    text: 'Filter exchanges, traces or station events. Timeline [T] shows the full turn. Notebook [J] compares two crew files side by side. Reading costs no turns.',
  },
  {
    title: 'New game',
    target: 'main > form',
    text: 'New game [G] starts a fresh incident. To repeat a starting situation, open Advanced and enter the Incident ID from your log. Match the difficulty and Adaptive Things setting, too.',
  },
  {
    title: 'Terminal menu',
    target: 'header nav',
    text: 'Station [M] holds the briefing, save and load, sound and guidance. Manual [?] lists commands. Amber changes the phosphor. Tutorial repeats this tour.',
  },
  {
    title: 'How to play',
    text: 'Start with someone nearby. Observe, question and compare accounts before you draw blood. Check Orders after each action. You can change guidance in Station [M].',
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

    if (index === 0 && document.activeElement === back) next.focus({ preventScroll: true });
    panel.dataset.step = String(index + 1);
    panel.style.setProperty('--progress', (index + 1) / STEPS.length * 100 + '%');
    title.textContent = step.title;
    text.textContent = !gameKeys() && step.buttonsOnly ? step.buttonsOnly : keyHints(step.text);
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
    if (event.target instanceof HTMLInputElement || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') event.preventDefault();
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
    scrollTo(0, 0);
    go(0);
    start.focus();
  }

  return { panel, show, enabled: () => preference === null || preference === 'on' };
}
