import { getRoomIdAt, tileIndex } from '../sim/map';
import type { Coord, CrewId } from '../sim/types';
import { center, paintDoor, station, tile } from './station';
import { pad, position, type Archive } from './watch';

type Reading = Archive['readings'] extends Map<number, infer R> ? R : never;
interface Contact {
  id: CrewId;
  name: string;
  pos: Coord;
  kind: 'player' | 'contact' | 'human' | 'thing';
  dead?: boolean;
  since?: number;
}

const codes: Record<CrewId, string> = {
  macready: '@', childs: 'Ch', copper: 'Co', garry: 'G', palmer: 'P', fuchs: 'F', blair: 'B', norris: 'N',
};
export function location(pos: Coord) {
  const room = station.rooms.find(r => r.id === getRoomIdAt(pos));
  return (room?.name ?? 'Corridor') + ' · ' + position(pos);
}

// The public lens draws only end-of-turn sightings. In particular, no
// declassified name, trail, or future identity is carried across a lens change.
function contacts(archive: Archive, turn: number, declassified: boolean): Contact[] {
  if (declassified) {
    const frame = archive.station?.frames.get(turn);
    if (!frame) return [];
    return frame.crew.map(({ id, name, pos, alive }) => {
      const fate = archive.report.crew.find(m => m.id === id);
      const converted = id === 'macready' && archive.report.endReason === 'MACREADY_ASSIMILATED'
        ? archive.report.turns : fate?.wasThing ? fate.infectedOnTurn : null;
      const since = converted !== null && converted <= turn ? converted : undefined;
      return { id, name, pos, dead: !alive, since,
        kind: since !== undefined ? 'thing' : id === 'macready' ? 'player' : 'human' };
    });
  }
  const reading = archive.readings.get(turn);
  if (!reading) return [];
  const visible: Contact[] = [{ id: 'macready', name: 'MacReady', pos: reading.pos, kind: 'player' }];
  for (const { id, name, pos, exposed } of reading.contacts) {
    visible.push({ id, name, pos, kind: exposed ? 'thing' : 'contact' });
  }
  return visible;
}

// Reuse the empty deck, never the live canvas. Door states and illumination
// are the actual readings on this turn, including during a power failure.
function background(canvas: HTMLCanvasElement, artwork: HTMLCanvasElement | undefined, reading: Reading) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = station.width * tile, h = station.height * tile;
  if (canvas.width !== w/2) {
    canvas.width = w/2;
    canvas.height = h/2;
  }
  ctx.setTransform(.5, 0, 0, .5, 0, 0);
  ctx.fillStyle = '#06151d';
  ctx.fillRect(0, 0, w, h);
  if (artwork) ctx.drawImage(artwork, 0, 0);
  ctx.fillStyle = reading.powerOn ? '#03121bad' : '#010719da';
  ctx.fillRect(0, 0, w, h);
  for (const p of reading.visibleTiles) {
    const x = p.x*tile, y = p.y*tile;
    if (artwork) ctx.drawImage(artwork, x, y, tile, tile, x, y, tile, tile);
    ctx.fillStyle = reading.powerOn ? '#99ffde23' : '#2923615e';
    ctx.fillRect(x, y, tile, tile);
  }
  for (const room of station.rooms) {
    const x = room.x1*tile, y = room.y1*tile, width = (room.x2-room.x1+1)*tile;
    ctx.strokeStyle = '#789dab';
    ctx.lineWidth = 5;
    ctx.strokeRect(x+2, y+2, width-4, (room.y2-room.y1+1)*tile-4);
    const label = room.id === 'sleeping_quarters' ? 'BUNKS' : room.id === 'radio_room' ? 'RADIO' : room.name.toUpperCase();
    ctx.font = 'bold 55px Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillStyle = '#021016df';
    const length = ctx.measureText(label).width + 30;
    ctx.fillRect(x+(width-length)/2, y+12, length, 72);
    ctx.fillStyle = '#c4e2e8';
    ctx.fillText(label, x+width/2, y+66);
  }
  for (const { coord } of station.vents) {
    ctx.fillStyle = '#07131e';
    ctx.fillRect(center(coord.x)-23, center(coord.y)-14, 46, 28);
    ctx.fillStyle = '#7bb4c4';
    for (const n of [-1, 0, 1]) ctx.fillRect(center(coord.x)+n*14-4, center(coord.y)-10, 8, 20);
  }
  for (const door of reading.doors) paintDoor(ctx, door);
}

function glyph(tag: string, attributes: Record<string, string | number>) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value));
  return node;
}

function pin(plot: SVGElement, group: Contact[], focus: string) {
  const member = group.find(m => m.id === focus) ?? group.find(m => m.id === 'macready') ?? group[0]!;
  const { id, pos, kind, dead } = member;
  const marker = glyph('g', {
    transform: 'translate(' + center(pos.x) + ' ' + center(pos.y) + ')',
    'data-marker': id, 'data-kind': kind,
  });
  // Keep a shared coordinate exact, with a second outline and the crew
  // count. Selecting a name brings that person's mark to the front.
  if (group.length > 1 || id === focus) {
    marker.append(glyph('circle', { r: 59, class: 'locator' }));
  }
  const shape = kind === 'thing'
    ? glyph('path', { d: 'M0 -55 L55 0 L0 55 L-55 0 Z' })
    : kind === 'player' ? glyph('rect', { x: -41, y: -41, width: 82, height: 82 })
    : glyph('circle', { r: 43 });
  const text = glyph('text', { y: 21, 'font-size': codes[id].length > 1 ? 54 : 62 });
  text.textContent = dead ? '×' : group.length > 1 && id !== focus ? String(group.length) : codes[id];
  marker.append(shape, text);
  plot.append(marker);
}

function trails(plot: SVGElement, archive: Archive, turn: number, truth: boolean, focus: string, people: Contact[]) {
  let current = people.filter(m => !focus || m.id === focus);
  for (let age = 0; age < (focus ? 8 : 1) && current.length; age++) {
    const past = contacts(archive, turn-age-1, truth);
    const earlier: Contact[] = [];
    for (const member of current) {
      const before = past.find(m => m.id === member.id && !m.dead);
      if (!before) continue;
      earlier.push(before);
      if (tileIndex(before.pos) === tileIndex(member.pos)) continue;
      const hop = truth && archive.station?.hops.some(h => h.id === member.id && h.turn === turn-age);
      const start = before.pos, end = member.pos;
      // In the public lens a gap in sightings ends the trail. Do not
      // interpolate unobserved movement or identify a crew vent transit.
      if (!hop && Math.abs(end.x-start.x) + Math.abs(end.y-start.y) !== 1) continue;
      const segment = glyph('g', { class: hop ? 'vent-hop' : 'step', opacity: 1-age*.1 });
      segment.append(glyph('line', { x1: center(start.x), y1: center(start.y), x2: center(end.x), y2: center(end.y) }),
        glyph('circle', { cx: center(start.x), cy: center(start.y), r: 12 }));
      plot.prepend(segment);
    }
    current = earlier;
  }
}

export function createPlot(figure: HTMLElement, roster: HTMLElement, floor: () => HTMLCanvasElement | undefined) {
  const canvas = figure.querySelector('canvas')!;
  const plot = figure.querySelector('svg')!;
  const caption = figure.querySelector('figcaption')!;
  plot.setAttribute('viewBox', '0 0 ' + station.width*tile + ' ' + station.height*tile);

  function clear() {
    figure.hidden = roster.hidden = true;
    plot.replaceChildren();
    roster.replaceChildren();
    caption.replaceChildren();
    canvas.width = 0;
  }

  function draw(archive: Archive, turn: number, truth: boolean, focus: string) {
    const reading = archive.readings.get(turn);
    if (!reading || (truth && !archive.station?.frames.has(turn))) return clear();
    const people = contacts(archive, turn, truth);
    figure.hidden = roster.hidden = false;
    background(canvas, floor(), reading);
    plot.replaceChildren();
    trails(plot, archive, turn, truth, focus, people);
    const groups = new Map<number, Contact[]>();
    for (const member of people) {
      const key = tileIndex(member.pos);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(member);
    }
    for (const group of groups.values()) pin(plot, group, focus);
    const active = people.find(m => m.id === focus);
    const info = document.createElement('b');
    info.textContent = focus ? active ? active.name + ' / ' + location(active.pos) : 'Out of sight'
      : truth ? 'Declassified · All positions' : 'Recorded sightings';
    const key = document.createElement('span');
    key.textContent = (truth ? '■ You   ● Human   ◆ Thing' : '■ You   ● Contact   ◆ Exposed')
      + (people.some(m => m.dead) ? '   × Dead' : '')
      + (groups.size < people.length ? '   ◎ Shared tile' : '');
    caption.replaceChildren(info, key);
    const title = document.createElement('h3');
    title.textContent = truth ? 'Crew positions / T' + pad(turn) : 'In sight / T' + pad(turn);
    const list = document.createElement('ul');
    for (const member of people) {
      const { id, name, pos, kind, since, dead } = member;
      const row = document.createElement('li');
      row.dataset.kind = kind;
      row.dataset.crew = id;
      row.classList.toggle('tracked', id === focus);
      const label = document.createElement('b');
      label.textContent = codes[id] + ' ' + name;
      const status = document.createElement('span');
      status.textContent = (kind === 'thing' ? since === undefined ? 'Exposed' : 'Thing T' + pad(since)
        : kind === 'player' ? 'You' : kind === 'human' ? 'Human' : 'In sight') + (dead ? ' / Dead' : '');
      const where = document.createElement('span');
      where.textContent = location(pos);
      row.append(label, status, where);
      list.append(row);
    }
    roster.replaceChildren(title, list);
  }
  return { clear, draw };
}
