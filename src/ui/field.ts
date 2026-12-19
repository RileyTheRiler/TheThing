import { getDoorActions, stepBlocker, type DoorAction, type EnvironmentView } from '../sim/environment';
import { directionToward, getRoomNameAt, tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Direction } from '../sim/types';
import { station } from './station';
import { pad, position } from './watch';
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

function fieldReport(scan: HTMLElement) {
  const button = node('button', 'Traces');
  button.id = 'traces';
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'field-report');
  scan.append(button);
  const panel = node('dialog');
  panel.id = 'field-report';
  panel.setAttribute('aria-labelledby', 'field-heading');
  const head = node('h2', 'Field report');
  head.id = 'field-heading';
  const turn = node('span');
  head.append(turn);
  const body = node('div');
  body.className = 'paper';
  const close = node('button', 'Back to map');
  close.onclick = () => panel.close();
  const footer = node('footer');
  footer.append(close);
  panel.append(head, body, footer);
  document.body.append(panel);

  function show(env: EnvironmentView) {
    turn.textContent = 'Turn ' + pad(env.turn);
    body.replaceChildren(node('h3', 'Physical evidence'));
    if (!env.evidence.length) body.append(node('p', 'No physical evidence found.'));
    for (const item of env.evidence) {
      const row = node('p');
      const state = item.visibleNow ? 'In sight' : 'Remembered';
      row.append(node('b', state + ' · ' + position(item)), node('br'), item.detail);
      body.append(row);
    }
    body.append(node('h3', 'Visible tracks'));
    if (!env.footprints.length) body.append(node('p', 'No prints in sight.'));
    for (const print of [...env.footprints].reverse()) {
      const age = print.age ? print.age + (print.age === 1 ? ' turn ago' : ' turns ago') : 'Just now';
      const row = node('div');
      row.className = 'tread';
      row.append(node('b', position(print) + ' ' + arrows[print.dir] + ' ' + print.tread),
        node('span', getRoomNameAt(print)), node('span', age));
      body.append(row);
    }
    body.append(node('h3', 'Reading the floor'),
      node('p', 'Prints fade with age. A bright diamond marks evidence you can see. An empty diamond marks a location you remember.'),
      node('p', 'Amber stripes mark closed doors. Walk through one or open it to see beyond. Green lights mark an open door. Unlock a red padlock before crossing. A broken door stays open.'));
    panel.showModal();
    panel.scrollTop = body.scrollTop = 0;
  }

  return (env: EnvironmentView) => {
    const count = env.footprints.length + env.evidence.length;
    button.textContent = count ? 'Traces · ' + count : 'Traces';
    button.onclick = () => show(env);
  };
}

// This panel never synthesizes a command from a door's state. Each button
// dispatches the exact option the simulation supplied for this turn.
export function createFieldControls(controls: HTMLFieldSetElement, dispatch: (action: DoorAction) => void) {
  const report = fieldReport(document.querySelector<HTMLElement>('.map .scan')!);
  const doors = node('aside');
  doors.id = 'door-actions';
  doors.setAttribute('aria-label', 'Nearby doors');
  // Keep movement controls in the same place when arriving at a doorway.
  controls.querySelector('.row')!.after(doors);
  const movement = controls.querySelectorAll<HTMLButtonElement>('.directions button');

  return (view: PlayerView, env: EnvironmentView) => {
    report(env);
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
