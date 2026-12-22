import { findPath } from '../sim/environment';
import type { ActionOption } from '../sim/gameloop';
import { tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { RoomId, VentNode } from '../sim/types';
import { station } from './station';

const vents = station.vents;
const nodes = new Map(vents.map(v => [v.id, v]));

// Trace printed connections on the public station plan. A line between two
// grates is not a prediction about success, elapsed turns or the exit room.
function trace(first: VentNode, room: RoomId) {
  const paths = [[first]];
  const marked = new Set([first.id]);
  for (const path of paths) {
    const end = path[path.length - 1]!;
    if (end.roomId === room) return path;
    for (const id of end.neighbors) {
      const next = nodes.get(id);
      if (!next || marked.has(id)) continue;
      paths.push([...path, next]);
      marked.add(id);
    }
  }
}

export function connections(view: PlayerView, options: readonly ActionOption[], room: RoomId) {
  if (view.ended || view.player.room === room || !vents.some(v => v.roomId === room)) return;
  const from = view.player.pos;
  // Use the entry with the shortest walking approach on the current
  // floor plan. Once at a grate a new chart begins at that same grate.
  let entrance: VentNode | undefined;
  let length = Infinity;
  for (const vent of vents) {
    if (tileIndex(vent.coord) === tileIndex(from)) {
      entrance = vent;
      length = 0;
      break;
    }
    const path = findPath(view.doors, from, vent.coord);
    if (path && path.length < length) {
      entrance = vent;
      length = path.length;
    }
  }
  if (!entrance) return;
  const line = trace(entrance, room);
  if (!line || line.length < 2) return;
  const links = line.length - 1;
  const distance = links + (links === 1 ? ' link' : ' links');
  // Offer only the immediate exit if the simulation actually lists it.
  const exit = length === 0 && options.some(({ action }) =>
    action.type === 'VENT_MOVE' && action.destVentId === line[1]!.id) ? line[1] : undefined;
  if (length === 0 && !exit) return;
  return { entrance, exit, distance, points: line.map(node => node.coord) };
}
