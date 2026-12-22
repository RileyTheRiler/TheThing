import { getDoorActions, stepBlocker, type DoorAction } from '../sim/environment';
import { directionToward, getRoomNameAt, tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { CrewId, Direction } from '../sim/types';
import { station } from './station';
import { pad, position, type Entry } from './watch';
import type { Field } from './traces';

export const arrows: Record<Direction, string> = { N: '↑', S: '↓', W: '←', E: '→' };
const obstacles = {
  WALL: 'Wall', FURNITURE: 'Furniture', LOCKED: 'Locked door', OUT_OF_BOUNDS: 'Exterior wall',
};

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

function fieldReport(openFile: (id: CrewId) => void) {
  const button = document.querySelector<HTMLButtonElement>('#traces')!;
  const panel = document.querySelector<HTMLDialogElement>('#field-report')!;
  const body = panel.querySelector<HTMLElement>('.paper')!;
  const turn = panel.querySelector('#field-turn')!;
  panel.querySelector('footer button')!.addEventListener('click', () => panel.close());

  function show(env: PlayerView, lines: readonly Entry[]) {
    turn.textContent = 'Turn ' + pad(env.turn);
    body.replaceChildren(node('h3', 'Physical evidence'));
    if (!env.evidence.length) body.append(node('p', 'No physical evidence found.'));
    // A trace can be refreshed outside the player's sight. Date the public
    // discovery, never a later change to the tile. Missing dates stay blank.
    const logged = new Map<number, number>();
    for (const { event, turn } of lines) {
      if (event?.kind === 'EVIDENCE_FOUND' && event.evidenceId != null) logged.set(event.evidenceId, turn);
    }
    const evidence = [...env.evidence].sort((a, b) => Number(b.visibleNow) - Number(a.visibleNow)
      || (logged.get(b.id) ?? -1) - (logged.get(a.id) ?? -1));
    for (const item of evidence) {
      const row = node('p');
      const state = item.visibleNow ? 'In sight' : 'Remembered';
      const kind = item.kind.replaceAll('_', ' ').toLowerCase();
      const stamp = logged.get(item.id);
      const label = stamp === undefined ? state : state + ' / Logged T' + pad(stamp);
      row.append(node('b', kind + ' · ' + position(item)), node('span', label), node('br'), item.detail);
      // Link only a named public clue with this exact evidence ID. A person
      // sharing a tile or a boot tread is never grounds for attribution.
      for (const m of env.crew) {
        const clue = m.physicalClues.find(c => c.evidenceId === item.id);
        if (!clue) continue;
        const link = node('button', `T${pad(clue.turn)} · ${m.name} file`);
        link.setAttribute('aria-haspopup', 'dialog');
        link.setAttribute('aria-controls', 'file');
        link.onclick = () => openFile(m.id);
        row.append(link);
      }
      body.append(row);
    }
    body.append(node('h3', 'Visible tracks'));
    if (!env.tracks.length) body.append(node('p', 'No prints in sight.'));
    for (const print of [...env.tracks].reverse()) {
      const age = print.age ? print.age + (print.age === 1 ? ' turn ago' : ' turns ago') : 'Just now';
      const row = node('div');
      row.className = 'tread';
      row.append(node('b', position(print) + ' ' + arrows[print.dir] + ' ' + print.tread),
        node('span', print.mine ? 'Yours' : 'Unknown'), node('span', getRoomNameAt(print)), node('span', age));
      body.append(row);
    }
    body.append(node('h3', 'Reading the floor'),
      node('p', 'A ring on the deck or an underlined arrow on the CRT marks your own prints. Prints point in the direction of travel and fade with age. A bright diamond marks evidence you can see. An empty diamond marks a location you remember.'),
      node('p', 'Amber stripes mark closed doors. Walk through one or open it to see beyond. Green lights mark an open door. Unlock a red padlock before crossing. A broken door stays open.'));
    panel.showModal();
    panel.scrollTop = body.scrollTop = 0;
  }

  return (env: PlayerView, lines: readonly Entry[]) => {
    const count = env.tracks.length + env.evidence.length;
    button.textContent = count ? 'Traces · ' + count : 'Traces';
    button.onclick = () => show(env, lines);
    button.title = env.evidence.length + ' evidence markers / ' + env.tracks.length + ' visible prints';
  };
}

// This panel never synthesizes a command from a door's state. Each button
// dispatches the exact option the simulation supplied for this turn.
export function createFieldControls(controls: HTMLFieldSetElement, dispatch: (action: DoorAction) => void,
  openFile: (id: CrewId) => void) {
  const report = fieldReport(openFile);
  const doors = controls.querySelector<HTMLElement>('#door-actions')!;
  const movement = controls.querySelectorAll<HTMLButtonElement>('.directions button');

  return (view: PlayerView, lines: readonly Entry[]) => {
    report(view, lines);
    const active = document.activeElement;
    const focused = active instanceof HTMLButtonElement && doors.contains(active) ? active.dataset.door : undefined;
    doors.replaceChildren();
    const groups = new Map<string, HTMLElement>();
    for (const { action, label } of getDoorActions(view)) {
      const id = action.doorId;
      let group = groups.get(id);
      if (!group) {
        const door = station.doors.find(d => d.id === id)!;
        const from = view.player.pos;
        const dir = directionToward(from, door.a) ?? directionToward(from, door.b)!;
        group = node('div');
        group.dataset.state = view.doors[id];
        group.append(node('b', arrows[dir] + ' ' + door.name.replace(/ door$/, '')), node('span', view.doors[id]));
        groups.set(id, group);
        doors.append(group);
      }
      const button = node('button', action.op);
      button.dataset.door = id;
      button.dataset.op = action.op;
      button.setAttribute('aria-label', label);
      button.onclick = () => dispatch(action);
      group.append(button);
    }
    doors.hidden = !groups.size;
    if (focused) groups.get(focused)?.querySelector('button')?.focus({ preventScroll: true });
    for (const button of movement) {
      const dir = button.dataset.key!.toUpperCase() as Direction;
      const obstruction = stepBlocker(view.doors, view.player.pos, dir);
      button.title = obstruction ? obstacles[obstruction] : '';
      button.classList.toggle('locked', obstruction === 'LOCKED');
    }
  };
}

// The CRT remains usable even if the graphical atlas cannot load.
export function createSchematic(grid: HTMLElement) {
  const markers = new Map<string, HTMLElement>();
  for (const door of station.doors) {
    const marker = node('i');
    marker.className = 'sill ' + door.orientation;
    marker.style.gridArea = `${door.a.y+1} / ${door.a.x+1} / span 1 / span 1`;
    marker.setAttribute('aria-hidden', 'true');
    grid.append(marker);
    markers.set(door.id, marker);
  }
  return (field: Field) => {
    for (const door of field.view.doors) {
      const marker = markers.get(door.id)!;
      marker.dataset.state = door.state;
      marker.classList.toggle('fog', !field.lit.has(tileIndex(door.a)) && !field.lit.has(tileIndex(door.b)));
    }
  };
}
