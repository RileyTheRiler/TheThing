import type { Coord } from '../sim/types';
import type { Actor, positionCast } from './cast';
import { center, rim, tile } from './station';

export interface Extent { width: number; height: number }
export type Camera = Coord & Extent;

// Use the public sight list only. A short viewport sometimes needs a
// wider shot to fit two reachable contacts at opposite ends of a room.
// Keep that shot stable when changing targets. Never zoom for a memory.
export const minRows = 3.9;
export function rowsFor(crew: Actor[]) {
  const me = crew.find(a => a.isPlayer);
  if (!me) return minRows;
  const nearby = crew.filter(a => a.inReach || (Math.abs(a.x-me.x) <= 1 && Math.abs(a.y-me.y) <= 1));
  // Allow space above a hood and below a parka. Widen only for
  // compact groups straddling the player, never for a distant sighting.
  const span = (group: Actor[]) => {
    const rows = group.map(a => a.y);
    return Math.max(...rows) - Math.min(...rows);
  };
  const required = Math.max(minRows, span(nearby) + 2);
  const spanAll = span(crew);
  return spanAll <= 5 && crew.some(a => a.y < me.y) && crew.some(a => a.y > me.y)
    ? Math.max(required, spanAll + 1.5) : required;
}

type Moving = ReturnType<typeof positionCast>[number];
function frameContact(moving: Moving[], me: Moving, target: string, w: number, h: number) {
  const selected = moving.find(s => s.actor.id === target);
  const focus = selected?.actor.exposed ? selected
    : moving.find(s => s.actor.exposed && s.actor.inReach) ?? selected;
  const close = moving.filter(s => Math.abs(s.cx-me.cx) <= tile && Math.abs(s.cy-me.cy) <= tile);
  const group = moving.filter(s => s.actor.inReach || close.includes(s));
  const priority = focus ? [...close, focus] : close;
  function fit(center: number, span: number, key: 'x' | 'y', head: number, foot: number) {
    // During a stride or resize a whole group may briefly span more
    // than the shot. Keep the player, neighbours and priority contact.
    for (const cast of [moving, group, priority]) {
      // The back row on a crowded tile sits higher but wears smaller
      // coats. Frame its tile centre so a whole room still fits.
      const points = cast.map(s => key === 'x' ? s.x : Math.max(s.cy, s.y));
      const low = Math.max(center+tile, Math.max(...points)+foot) - span/2;
      const high = Math.min(center-tile, Math.min(...points)-head) + span/2;
      if (low > high) continue;
      const shift = Math.min(high, Math.max(low, center));
      // Limit panning for a distant sighting. Preserve a step on the other side.
      if (cast !== moving || Math.abs(shift-center) <= tile*1.5) return shift;
    }
    return center;
  }
  return { x: fit(me.cx, w, 'x', 46, 46), y: fit(me.cy, h, 'y', 84, 48) };
}

// At a world edge the coat can overhang its own tile. Let just that
// part of the camera cross the boundary, never the pointer or a route.
function cameraOrigin(center: number, span: number, length: number, points: number[], start: number, end: number) {
  const low = Math.min(0, Math.min(...points) - tile/2 - start);
  const high = Math.max(length, Math.max(...points) + tile/2 + end) - span;
  return Math.round(Math.min(high, Math.max(low, center - span/2)));
}

// Use the settled cast while walking. A departing coat then leaves the
// group without snapping the camera back in the middle of a stride.
export function frameCast(cast: Moving[], player: Coord, target: string, pin: Coord | undefined,
  { width, height }: Extent, floor: Extent): Camera {
  const me = !pin && cast.find(s => s.actor.isPlayer);
  const focus = me ? frameContact(cast, me, target, width, height) : undefined;
  const cx = focus?.x ?? center((pin ?? player).x);
  const cy = focus?.y ?? center((pin ?? player).y);
  return {
    x: cameraOrigin(cx, width, floor.width, cast.map(s => s.cx), rim.side, rim.side),
    y: cameraOrigin(cy, height, floor.height, cast.map(s => s.cy), rim.top, rim.bottom),
    width, height,
  };
}

// A single world-to-screen transform for scenery, characters, callouts
// and hit testing. Keep the canvas backing store fixed during the pan.
export function pan(from: Camera, to: Camera, t: number): Camera {
  if (Math.abs(from.width/from.height - to.width/to.height) > .02) return to;
  const lerp = (a: number, b: number) => a + (b-a)*t;
  const height = lerp(from.height, to.height);
  const width = to.width * height/to.height;
  return {
    x: lerp(from.x + from.width/2, to.x + to.width/2) - width/2,
    y: lerp(from.y, to.y), width, height,
  };
}
