import { findPath, getDoorActions, stepBlocker } from '../sim/environment';
import type { ActionOption } from '../sim/gameloop';
import { directionToward, doorBetween, getRoomCenter, getRoomIdAt, getRoomNameAt, tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Coord, Direction, RoomId } from '../sim/types';
import { arrows, type MapReference } from './field';
import { position } from './watch';
import { connections } from './duct';

export type Goal = { room: RoomId; viaVent?: boolean } | MapReference;
export interface Bearing { dir: Direction; unlock?: string }

export function sectorOf(goal: Goal) {
  return 'room' in goal ? goal.room : getRoomIdAt(goal.pos);
}

function nextCommand(view: PlayerView, available: ActionOption[], to: Coord): Bearing | undefined {
  const from = view.player.pos;
  const dir = directionToward(from, to);
  if (!dir) return;
  const stop = stepBlocker(view.doors, from, dir);
  if (stop === 'LOCKED') {
    const unlock = doorBetween(from, to)?.id;
    if (unlock && getDoorActions(view).some(({ action }) => action.op === 'UNLOCK' && action.doorId === unlock)) {
      return { dir, unlock };
    }
  }
  if (!stop && available.some(({ action }) => action.type === 'MOVE' && action.dir === dir)) return { dir };
}

// This is a walking chart of known architecture. Only the first command
// is checked against live controls. Never equate steps with elapsed turns.
export function chart(view: PlayerView, available: ActionOption[], goal: Goal) {
  if (view.ended) return;
  const from = view.player.pos;
  const destination = 'room' in goal ? getRoomCenter(goal.room) : goal.pos;
  const name = 'room' in goal ? getRoomNameAt(destination) : 'Mark ' + position(destination);
  const arrived = 'room' in goal ? view.player.room === goal.room : tileIndex(from) === tileIndex(destination);
  const via = !arrived && 'room' in goal && goal.viaVent;
  const duct = via ? connections(view, available, goal.room) : undefined;
  if (via && !duct) return;
  const to = duct?.entrance.coord ?? destination;
  const path = arrived || duct?.exit ? [] : findPath(view.doors, from, to);
  if (!path) return;
  // Room actions are available by sector. A dated sighting, vent or
  // hatch instead keeps its exact address, even if the subject moves.
  if ('room' in goal && !arrived && !duct) {
    const entry = path.findIndex(p => getRoomIdAt(p) === goal.room);
    if (entry >= 0) path.length = entry + 1;
  }
  const doors = path.flatMap((p, i) => doorBetween(path[i - 1] ?? from, p) ?? []);
  const locks = doors.filter(d => view.doors[d.id] === 'LOCKED').length;
  const count = path.length + (path.length === 1 ? ' step' : ' steps');
  const distance = count + (locks ? ' · ' + locks + (locks === 1 ? ' lock' : ' locks') : '');
  const next = path[0] && nextCommand(view, available, path[0]);
  const cue = next ? (next.unlock ? 'Unlock ' : '') + arrows[next.dir] + ' ' + next.dir : 'Hold';
  const aim = duct ? 'Vent ' + position(to) : name;
  const text = arrived ? 'Reached · ' + name :
    duct?.exit ? name + ' / Exit ' + position(duct.exit.coord) + ' / ' + duct.distance :
      cue + ' / ' + aim + ' / ' + distance;
  return { goal, name, path, doors, distance, next, arrived, text, duct };
}
export type Walk = NonNullable<ReturnType<typeof chart>>;

export function createNavigator(set: (goal?: Goal) => void, selectExit: (id: string) => void) {
  const get = (id: string) => document.getElementById(id)!;
  const squares = get('grid').querySelectorAll(':scope > span');
  const clear = get('clear-route');
  const plot = get('plot-route');
  const label = get('bearing');
  const pick = get('vent-pick') as HTMLButtonElement;
  const selected = get('destination') as HTMLSelectElement;
  clear.onclick = () => set();

  function display(walk: Walk | undefined, preview: Walk | undefined, inspecting: boolean) {
    const active = inspecting ? undefined : walk;
    plot.hidden = !preview || preview.arrived;
    plot.title = preview ? 'Set walking route · ' + preview.name + ' / ' + preview.distance : '';
    plot.onclick = preview ? () => set(preview.goal) : null;
    label.hidden = clear.hidden = !active;
    const text = active?.text ?? '';
    if (label.textContent !== text) label.textContent = text;
    label.title = active && 'pos' in active.goal ? 'Fixed tile · ' + active.goal.label : '';
    label.classList.toggle('at-lock', !!active?.next?.unlock);
    for (const el of document.querySelectorAll('.route-command, .route-step')) {
      el.classList.remove('route-command', 'route-step');
      el.removeAttribute('aria-describedby');
    }
    const exit = active?.duct?.exit;
    pick.hidden = !exit || selected.value === exit.id;
    pick.onclick = exit ? () => selectExit(exit.id) : null;
    pick.textContent = exit ? 'Set\n' + position(exit.coord) : '';
    pick.title = exit ? 'Set exit ' + position(exit.coord) + ' · no turn' : '';
    if (exit) {
      // Only a matching live selection may light the jump command.
      const jump = document.querySelector<HTMLButtonElement>('#controls [data-key=v]')!;
      if (!jump.disabled && selected.value === exit.id) {
        jump.classList.add('route-command');
        jump.setAttribute('aria-describedby', 'bearing');
      }
      return;
    }
    const next = active?.next;
    if (!next) return;
    const command = next.unlock
      ? [...document.querySelectorAll<HTMLButtonElement>('#door-actions [data-op="UNLOCK"]')].find(b => b.dataset.door === next.unlock)
      : document.querySelector<HTMLButtonElement>('.directions [data-key="' + next.dir.toLowerCase() + '"]');
    if (command && !command.disabled) {
      command.classList.add('route-command');
      command.setAttribute('aria-describedby', 'bearing');
    }
    const square = squares[tileIndex(active.path[0]!)];
    if (!next.unlock && !square?.classList.contains('fog')) square?.classList.add('route-step');
  }
  return { display };
}
