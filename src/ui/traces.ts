import type { EnvironmentView, EvidenceKind, EvidenceView, FootprintView } from '../sim/environment';
import { tileIndex } from '../sim/map';
import type { Coord, Direction } from '../sim/types';
import { center, paintDoor, station, tile } from './station';

type Brush = CanvasRenderingContext2D;
type Tread = FootprintView['tread'];
const heading: Record<Direction, number> = { N: 0, E: Math.PI/2, S: Math.PI, W: -Math.PI/2 };
const ink: Record<Tread, string> = { BOOT: '#d4b589', SNOW: '#e0fbff', BLOOD: '#ff5e55' };
const stamps = new Map<Tread, HTMLCanvasElement>();

// Compose each pair of soles once. Apply freshness to the finished impression
// in a single draw so the tread and outline fade at exactly the same rate.
function stamp(tread: Tread) {
  const cached = stamps.get(tread);
  if (cached) return cached;
  const image = document.createElement('canvas');
  image.width = image.height = 48;
  const ctx = image.getContext('2d')!;
  for (const side of [-1, 1]) {
    const x = 24 + side*10, y = 24 + side*9;
    ctx.fillStyle = '#020a11';
    ctx.fillRect(x-7,y-10,14,22);
    ctx.fillRect(x-4,y-13,8,3);
    ctx.fillStyle = ink[tread];
    ctx.fillRect(x-3,y-11,6,3);
    ctx.fillRect(x-5,y-8,10,9);
    ctx.fillRect(x-4,y+4,8,6);
    ctx.fillStyle = '#060b14';
    ctx.fillRect(x-5,y-5,10,2);
  }
  stamps.set(tread, image);
  return image;
}

function prints(ctx: Brush, marks: FootprintView[]) {
  const columns = Math.ceil(Math.sqrt(marks.length));
  const rows = Math.ceil(marks.length / columns);
  const gap = tile / columns;
  const size = Math.min(48, gap);
  marks.forEach((mark, i) => {
    ctx.save();
    ctx.translate(center(mark.x) + (i%columns - (columns-1)/2)*gap,
      center(mark.y) + (Math.floor(i/columns) - (rows-1)/2)*gap);
    ctx.rotate(heading[mark.dir]);
    ctx.globalAlpha = mark.freshness;
    ctx.drawImage(stamp(mark.tread), -size/2, -size/2, size, size);
    ctx.restore();
  });
}

const marks: Record<EvidenceKind, string> = {
  BLOOD: '#ff6559', BODY: '#ffaf8f', VENT_DISTURBED: '#7ee9ff',
  TAMPERING: '#ffe090', BROKEN_DOOR: '#cbd5e0',
};

// One corner tag per location. Even a stack of clues stays within its tile.
// Outside the current view, only the remembered outline remains.
function tag(ctx: Brush, items: EvidenceView[]) {
  const item = items[0]!;
  const color = marks[item.kind];
  ctx.save();
  ctx.translate(center(item.x)+28, center(item.y)-28);
  ctx.rotate(Math.PI/4);
  ctx.fillStyle = '#07121d';
  ctx.fillRect(-13,-13,26,26);
  ctx.lineWidth = 3;
  ctx.strokeStyle = item.visibleNow ? color : '#8196a5';
  ctx.strokeRect(-11,-11,22,22);
  ctx.rotate(-Math.PI/4);
  if (item.visibleNow) {
    ctx.fillStyle = color;
    if (items.length > 1) {
      ctx.font = 'bold 17px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(String(items.length), 0, 6, 17);
    } else {
      switch (item.kind) {
        case 'BLOOD':
          ctx.fillRect(-2,-8,4,5); ctx.fillRect(-4,-3,8,3);
          ctx.fillRect(-6,0,12,5); ctx.fillRect(-4,5,8,2);
          break;
        case 'BODY':
          ctx.fillRect(-2,-8,4,16); ctx.fillRect(-6,-4,12,4);
          break;
        case 'VENT_DISTURBED':
          for (let x=-6; x<=4; x+=5) ctx.fillRect(x,-5,3,10);
          break;
        case 'BROKEN_DOOR':
          ctx.fillRect(-6,-6,4,12); ctx.fillRect(1,-2,4,9);
          break;
        case 'TAMPERING':
          ctx.fillRect(-1,-8,5,5); ctx.fillRect(-4,-3,8,5); ctx.fillRect(-1,2,4,6);
          break;
      }
    }
  }
  ctx.restore();
}

function byTile<T extends Coord>(items: T[]) {
  const groups = new Map<number, T[]>();
  for (const item of items) {
    const key = tileIndex(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

// Project just the public snapshot. Build masks on turn changes, not per animation frame.
export function projectField(view: EnvironmentView) {
  const lit = new Set(view.visibleTiles.map(tileIndex));
  const vision = new Path2D();
  for (const { x, y } of view.visibleTiles) vision.rect(x * tile, y * tile, tile, tile);
  const fog = new Path2D(vision);
  fog.rect(0, 0, station.width*tile, station.height*tile);
  const clues = byTile(view.evidence);
  const tracks = byTile(view.footprints);

  function draw(ctx: Brush) {
    ctx.save();
    ctx.fillStyle = '#010916c7';
    ctx.fill(fog, 'evenodd');
    for (const door of view.doors) {
      ctx.globalAlpha = lit.has(tileIndex(door.a)) || lit.has(tileIndex(door.b)) ? 1 : .38;
      paintDoor(ctx, door);
    }
    ctx.globalAlpha = 1;
    for (const group of tracks.values()) prints(ctx, group);
    for (const items of clues.values()) tag(ctx, items);
    ctx.restore();
  }
  return { view, vision, lit, clues, tracks, draw };
}

export type Field = ReturnType<typeof projectField>;
