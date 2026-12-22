import type { DoorState } from '../sim/environment';
import { tileIndex } from '../sim/map';
import type { Coord, RoomId } from '../sim/types';
import { codes } from './passage';
import { station } from './station';

interface Diagram {
  player: Coord;
  contacts: readonly Coord[];
  past?: readonly Coord[];
  traces?: readonly Coord[];
  visible?: readonly Coord[];
  visits?: Partial<Record<RoomId, number>>;
  doors?: Readonly<Record<string, DoorState>>;
  nearby?: Set<string>;
  exits?: readonly Coord[];
  path?: readonly Coord[];
  duct?: readonly Coord[];
  course?: { trail: Coord[][]; stops: Coord[] };
}

const ns = 'http://www.w3.org/2000/svg';
function shape(tag: string, cls: string, attrs: Record<string, string | number>) {
  const node = document.createElementNS(ns, tag);
  node.setAttribute('class', cls);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  return node;
}
const unique = (points: readonly Coord[]) => new Map(points.map(p => [tileIndex(p), p])).values();
const center = (c: Coord) => (c.x + .5) + ' ' + (c.y + .5);
const wall = (edge: typeof station.walls[number]) => {
  const { x, y } = edge.b;
  return 'M' + x + ' ' + y + (edge.orientation === 'NS' ? 'h1' : 'v1');
};

// Coordinates are station tiles. Walls and sills come from the same layout
// as the overhead. A missing snapshot is blank, never filled from another turn.
export function floor(svg: SVGSVGElement, data: Diagram) {
  const { width, height, rooms, walls, vents } = station;
  svg.setAttribute('viewBox', '0 0 ' + width + ' ' + height);
  const out = document.createDocumentFragment();
  for (const room of rooms) {
    const visited = data.visits?.[room.id] !== undefined;
    out.append(shape('rect', 'room-shell' + (visited ? ' visited' : ''), {
      'data-zone': room.id, x: room.x1, y: room.y1, width: room.x2-room.x1+1, height: room.y2-room.y1+1,
    }));
  }
  if (data.visible?.length) {
    out.append(shape('path', 'sight', { d: data.visible.map(p => 'M' + p.x + ' ' + p.y + 'h1v1h-1z').join('') }));
  }
  if (data.path?.length) {
    const target = data.path[data.path.length - 1]!;
    const d = 'M' + center(data.player) + 'L' + data.path.map(center).join(' ');
    out.append(shape('path', 'walk-base', { d }), shape('path', 'walk-line', { d }));
    out.append(shape('rect', 'walk-end', { x: target.x+.06, y: target.y+.06, width: .88, height: .88 }));
  }
  if (data.course) {
    const { trail, stops } = data.course;
    if (trail.length) {
      const d = trail.map(leg => 'M' + leg.map(center).join('L')).join('');
      out.append(shape('path', 'walk-base', { d }), shape('path', 'course-line', { d }));
    }
    for (const p of unique(stops)) {
      out.append(shape('rect', 'course-start', { x: p.x+.28, y: p.y+.28, width: .44, height: .44 }));
    }
  }
  out.append(shape('path', 'bulkhead', { d: walls.map(wall).join('') }));
  for (const door of station.doors) {
    const state = data.doors?.[door.id];
    if (!state) continue;
    const near = data.nearby?.has(door.id);
    const d = wall(door);
    if (near) out.append(shape('path', 'nearby', { d }));
    out.append(shape('path', 'sill-' + state, { d, 'data-hatch': door.id }));
    if (state === 'LOCKED') {
      const x = (door.a.x + door.b.x + 1)/2, y = (door.a.y + door.b.y + 1)/2;
      out.append(shape('path', 'lock', { d: 'M' + x + ' ' + y + 'm-.3 -.3l.6 .6m0 -.6l-.6 .6' }));
    }
  }
  if (data.exits?.length) {
    for (const dest of data.exits) {
      out.append(shape('path', 'duct-link', { d: 'M' + center(data.player) + 'L' + center(dest) }));
      out.append(shape('circle', 'duct-exit', { cx: dest.x+.5, cy: dest.y+.5, r: .53 }));
    }
  }
  if (data.duct?.length) {
    const d = 'M' + data.duct.map(center).join('L');
    out.append(shape('path', 'walk-base', { d }), shape('path', 'duct-course', { d }));
    for (const point of data.duct) {
      out.append(shape('circle', 'duct-stop', { cx: point.x+.5, cy: point.y+.5, r: .5 }));
    }
  }
  for (const v of vents) {
    out.append(shape('path', 'duct', { d: 'M' + center(v.coord) + 'm-.24 0h.48m-.24 -.24v.48' }));
  }
  for (const p of unique(data.past ?? [])) {
    out.append(shape('circle', 'last-fix', { cx: p.x+.5, cy: p.y+.5, r: .35 }));
  }
  for (const p of unique(data.contacts)) {
    out.append(shape('circle', 'contact', { cx: p.x+.5, cy: p.y+.5, r: .31 }));
  }
  svg.replaceChildren(out);
  if (data.course) {
    const { trail, stops } = data.course;
    labelRooms(svg, rooms.map(r => r.id), [data.player, ...data.contacts, ...stops,
      ...trail.flat(), ...(data.traces ?? [])], 'course-label');
  }
}

// Place diamonds last so the player does not cover a discovery on the same tile.
export function markTraces(svg: SVGSVGElement, traces: readonly Coord[]) {
  for (const p of unique(traces)) {
    svg.append(shape('path', 'trace', { d: 'M' + center(p) + 'm.39 -.62l.23 .23-.23 .23-.23-.23z' }));
  }
}

export function plot(svg: SVGSVGElement, data: Diagram) {
  floor(svg, data);
  const { x, y } = data.player;
  if (data.contacts.some(p => p.x === x && p.y === y)) {
    svg.append(shape('circle', 'shared', { cx: x+.5, cy: y+.5, r: .62 }));
  }
  svg.append(shape('rect', 'own-fix', { x: x+.13, y: y+.13, width: .74, height: .74 }));
  markTraces(svg, data.traces ?? []);
}

// Keep labels off any row already occupied by a recorded person,
// path, field marker or intake. Never place a person from a room name.
function labelRooms(svg: SVGSVGElement, ids: RoomId[], points: Coord[], cls: string) {
  const occupied = [...points, ...station.vents.map(v => v.coord)];
  for (const r of station.rooms) {
    if (!ids.includes(r.id)) continue;
    for (let y = r.y1; y <= r.y2; y++) {
      if (occupied.some(p => p.y === y && p.x >= r.x1 && p.x <= r.x2)) continue;
      const label = shape('text', cls, {
        x: (r.x1+r.x2+1)/2, y: y+.73, 'text-anchor': 'middle',
      });
      label.textContent = codes[r.id].toUpperCase();
      svg.append(label);
      break;
    }
  }
}

export function markClaims(svg: SVGSVGElement, ids: RoomId[], points: Coord[]) {
  for (const id of ids) svg.querySelector('[data-zone="' + id + '"]')?.classList.add('claimed-room');
  labelRooms(svg, ids, points, 'claimed-label');
}
