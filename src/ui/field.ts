import { findPath, getDoorActions, stepBlocker, type DoorAction } from '../sim/environment';
import { directionToward, getRoomNameAt, tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Coord, Direction } from '../sim/types';
import { station } from './station';
import { quickFilters } from './channels';
import { pad, position, type Entry } from './watch';
import type { Field } from './traces';

export const arrows: Record<Direction, string> = { N: '↑', S: '↓', W: '←', E: '→' };
const obstacles = {
  WALL: 'Wall', FURNITURE: 'Furniture', LOCKED: 'Locked door', OUT_OF_BOUNDS: 'Exterior wall',
};

// findPath also serves NPCs that can deal with locks. Check every edge
// against the player's step helper, including the near face of a dark wall.
export function routeTo(field: Field, from: Coord, to: Coord) {
  if (field.ended || (from.x === to.x && from.y === to.y)) return;
  const blocked = (reason: string) => ({ to, reason, path: [], dir: null });
  const adjacent = Math.abs(from.x-to.x) + Math.abs(from.y-to.y) === 1;
  if (adjacent) {
    const stop = stepBlocker(field.doors, from, directionToward(from, to)!);
    if (stop) return blocked(obstacles[stop]);
  }
  if (!field.lit.has(tileIndex(to))) return;
  const path = findPath(field.doors, from, to);
  if (!path?.length) {
    return blocked(station.furniture.some(f => tileIndex(f) === tileIndex(to)) ? 'Furniture' : 'No route');
  }
  let prev = from;
  for (const next of path) {
    const stop = stepBlocker(field.doors, prev, directionToward(prev, next)!);
    if (stop) return blocked(obstacles[stop]);
    if (!field.lit.has(tileIndex(next))) return blocked('Route outside sight');
    prev = next;
  }
  return { to, reason: '', path, dir: directionToward(from, path[0]!) };
}

function node<K extends keyof HTMLElementTagNameMap>(tag: K, text = '') {
  const item = document.createElement(tag);
  item.textContent = text;
  return item;
}

type Discover = (id: number) => void;
function fieldReport(discover: Discover) {
  const button = document.querySelector<HTMLButtonElement>('#traces')!;
  const panel = document.querySelector<HTMLDialogElement>('#field-report')!;
  const body = panel.querySelector<HTMLElement>('.paper')!;
  const turn = panel.querySelector('#field-turn')!;
  panel.querySelector<HTMLButtonElement>('footer button')!.onclick = () => panel.close();
  panel.onclose = () => {
    if (panel.open) return;
    body.replaceChildren();
    turn.textContent = '';
  };

  let env: PlayerView;
  let lines: readonly Entry[];
  const sync = quickFilters(panel.querySelector('#trace-filters')!, body, {
    all: 'All', evidence: 'Evidence', unknown: 'Unknown tracks', mine: 'Your tracks',
  }, draw);
  function draw(filter: string) {
    sync(filter);
    body.replaceChildren();
    body.scrollTop = 0;
    if (filter === 'all' || filter === 'evidence') drawEvidence();
    if (filter !== 'evidence') drawTracks(filter);
    if (filter === 'all') drawKey();
  }
  function drawEvidence() {
    body.append(node('h3', 'Physical evidence'));
    if (!env.evidence.length) body.append(node('p', 'No physical evidence found.'));
    for (const item of env.evidence) {
      const row = node('p');
      const state = item.visibleNow ? 'In sight' : 'Remembered';
      const kind = item.kind.replaceAll('_', ' ').toLowerCase();
      row.append(node('b', kind + ' · ' + position(item)), node('span', state), node('br'), item.detail);
      const found = lines.find(line => line.event?.evidenceId === item.id);
      if (found) {
        const link = node('button', 'Timeline · T' + pad(found.turn));
        link.dataset.discovery = String(item.id);
        link.setAttribute('aria-haspopup', 'dialog');
        link.setAttribute('aria-controls', 'timeline');
        link.onclick = () => {
          panel.close();
          discover(item.id);
        };
        row.append(link);
      }
      body.append(row);
    }
  }
  function drawTracks(filter: string) {
    body.append(node('h3', filter === 'all' ? 'Visible tracks' : filter === 'mine' ? 'Your tracks' : 'Unknown tracks'));
    const tracks = env.tracks.filter(print => filter === 'all' || print.mine === (filter === 'mine'));
    if (!tracks.length) body.append(node('p', 'No prints in sight.'));
    for (const print of tracks.reverse()) {
      const age = print.age ? print.age + (print.age === 1 ? ' turn ago' : ' turns ago') : 'Just now';
      const row = node('div');
      row.className = 'tread';
      row.append(node('b', position(print) + ' ' + arrows[print.dir] + ' ' + print.tread),
        node('span', print.mine ? 'Yours' : 'Unknown'), node('span', getRoomNameAt(print)), node('span', age));
      body.append(row);
    }
  }
  function drawKey() {
    body.append(node('h3', 'Reading the floor'),
      node('p', 'A ring on the deck or an underlined arrow on the CRT marks your own prints. Prints point in the direction of travel and fade with age. A bright diamond marks evidence you can see. An empty diamond marks a location you remember.'),
      node('p', 'Amber stripes mark closed doors. Walk through one or open it to see beyond. Green lights mark an open door. Unlock a red padlock before crossing. A broken door stays open.'));
  }

  return (view: PlayerView, entries: readonly Entry[]) => {
    env = view;
    lines = entries;
    const count = env.tracks.length + env.evidence.length;
    button.textContent = count ? 'Traces · ' + count : 'Traces';
    button.onclick = () => {
      turn.textContent = 'Turn ' + pad(env.turn);
      draw('all');
      panel.showModal();
      panel.scrollTop = body.scrollTop = 0;
    };
    button.title = env.evidence.length + ' evidence markers / ' + env.tracks.length + ' visible prints';
  };
}

// This panel never synthesizes a command from a door's state. Each button
// dispatches the exact option the simulation supplied for this turn.
export function createFieldControls(controls: HTMLFieldSetElement, dispatch: (action: DoorAction, label: string) => void, discover: Discover) {
  const report = fieldReport(discover);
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
      button.onclick = () => dispatch(action, label);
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
