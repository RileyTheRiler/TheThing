import { getStationLayout, type DoorState, type DoorView } from '../sim/environment';
import type { WallSegment } from '../sim/map';
import type { RoomId } from '../sim/types';

export const station = getStationLayout();
export const tile = 96;
export const center = (v: number) => (v + .5) * tile;

type Brush = CanvasRenderingContext2D;

// Artwork measurements in a 512px atlas cell. The seam falls between objects,
// so a passage can split the illustration without cutting a bed or chair in half.
const artwork: Record<RoomId, { cell: number; depth: number; seam?: number }> = {
  infirmary: { cell: 0, depth: 222 },
  mess_hall: { cell: 1, depth: 190 },
  radio_room: { cell: 2, depth: 198 },
  storage: { cell: 3, depth: 184 },
  sleeping_quarters: { cell: 4, depth: 178, seam: 242 },
  rec_room: { cell: 5, depth: 192, seam: 231 },
  lab: { cell: 6, depth: 210 },
  kennel: { cell: 7, depth: 220 },
  hangar: { cell: 8, depth: 210 },
  generator: { cell: 9, depth: 162 },
};

function paintRooms(ctx: Brush, quarters: HTMLImageElement, plant: HTMLImageElement) {
  for (const room of station.rooms) {
    const { cell, depth, seam } = artwork[room.id];
    const atlas = cell < 6 ? quarters : plant;
    const sx = cell % 3 * 512, sy = Math.floor(cell % 6 / 3) * 512;
    const x = room.x1 * tile, y = room.y1 * tile;
    const width = (room.x2 - room.x1 + 1) * tile;
    const height = (room.y2 - room.y1 + 1) * tile;

    // Lay down clear floor first, cropping out the decorative corner grates.
    // Mirror at the join to keep the reflected lights continuous.
    ctx.save();
    ctx.translate(x, y);
    for (let half = 0; half < 2; half++) {
      ctx.drawImage(atlas, sx + 14, sy + depth, 484, 460 - depth, 0, 0, width, height/2);
      ctx.translate(0, height);
      ctx.scale(1, -1);
    }
    ctx.restore();

    const runs: { x: number; width: number }[] = [];
    for (const item of station.furniture.filter(f => f.roomId === room.id).sort((a,b) => a.x-b.x)) {
      const last = runs.at(-1);
      if (last && last.x + last.width === item.x) last.width++;
      else runs.push({ x: item.x, width: 1 });
    }
    // Fit each bank of props only to the blocked cells. Walkable gaps remain
    // clear from the sill all the way through to the room floor.
    runs.forEach((run, i) => {
      const cut = (j: number) => runs.length === 2 && j === 1 && seam ? seam : Math.round(512*j/runs.length);
      const start = cut(i), end = cut(i+1);
      const left = run.x * tile, w = run.width * tile;
      ctx.drawImage(atlas, sx + start, sy + 5, end-start, depth-5, left, y + 4, w, tile - 4);
      const shadow = ctx.createLinearGradient(0, y+tile, 0, y+tile+18);
      shadow.addColorStop(0, '#000916c9');
      shadow.addColorStop(1, '#00091600');
      ctx.fillStyle = shadow;
      ctx.fillRect(left, y + tile, w, 18);
    });
  }
}

// Both wall segments and moving leaves share the same local coordinate system.
// The origin is the midpoint of the edge between tile centres, never a room midpoint.
function alignEdge(ctx: Brush, { a, b, orientation }: WallSegment) {
  ctx.translate(center((a.x + b.x)/2), center((a.y + b.y)/2));
  if (orientation === 'EW') ctx.rotate(Math.PI/2);
}

function wall(ctx: Brush, length: number) {
  ctx.fillStyle = '#010911';
  ctx.fillRect(-length/2, -9, length, 18);
  ctx.fillStyle = '#36546a';
  ctx.fillRect(-length/2, -7, length, 11);
  ctx.fillStyle = '#7695a7';
  ctx.fillRect(-length/2, -7, length, 2);
  ctx.fillStyle = '#192e43';
  ctx.fillRect(-length/2, 1, length, 4);
  for (let x = -length/2; x < length/2; x += tile) {
    ctx.fillStyle = '#0c1b29';
    ctx.fillRect(x-4, -8, 9, 14);
    ctx.fillStyle = '#668598';
    ctx.fillRect(x-2, -5, 4, 4);
  }
}

export function buildFloor(quarters: HTMLImageElement, plant: HTMLImageElement) {
  const floor = document.createElement('canvas');
  floor.width = station.width * tile;
  floor.height = station.height * tile;
  const ctx = floor.getContext('2d')!;
  for (let y = 0; y < floor.height; y += 4 * tile) {
    for (let x = 0; x < floor.width; x += 4 * tile) {
      ctx.drawImage(plant, 1040, 528, 480, 480, x, y, tile*4, tile*4);
    }
  }
  paintRooms(ctx, quarters, plant);
  for (const segment of station.walls) {
    ctx.save();
    alignEdge(ctx, segment);
    wall(ctx, tile);
    ctx.restore();
  }
  // The exterior has no openings.
  for (const y of [0, floor.height]) {
    ctx.save();
    ctx.translate(floor.width/2, y);
    wall(ctx, floor.width);
    ctx.restore();
  }
  for (const x of [0, floor.width]) {
    ctx.save();
    ctx.translate(x, floor.height/2);
    ctx.rotate(Math.PI/2);
    wall(ctx, floor.height);
    ctx.restore();
  }
  for (const { coord } of station.vents) {
    const x = center(coord.x), y = center(coord.y);
    ctx.fillStyle = '#05111c';
    ctx.fillRect(x-30,y-18,60,36);
    ctx.strokeStyle = '#81c3ce';
    ctx.lineWidth = 3;
    ctx.strokeRect(x-30,y-18,60,36);
    ctx.fillStyle = '#497282';
    for (let i=-23;i<28;i+=8) ctx.fillRect(x+i,y-15,3,30);
    ctx.fillStyle = '#a1ffef';
    ctx.fillRect(x+14,y+10,11,4);
  }
  return floor;
}

const lights: Record<DoorState, string> = {
  OPEN: '#63ffd2', CLOSED: '#ffbd55', LOCKED: '#ff524a', BROKEN: '#cfdae2',
};

export function paintDoor(ctx: Brush, door: DoorView) {
  ctx.save();
  alignEdge(ctx, door);
  const color = lights[door.state];
  const broken = door.state === 'BROKEN';
  const locked = door.state === 'LOCKED';
  ctx.fillStyle = '#08101aa8';
  ctx.fillRect(-48,-12,96,24);
  for (const sign of [-1,1]) {
    ctx.save();
    ctx.scale(sign,1);
    ctx.fillStyle = '#030c16';
    ctx.fillRect(34,-16,14,32);
    ctx.fillStyle = '#4f6577';
    ctx.fillRect(38,-14,8,28);
    ctx.fillStyle = color;
    ctx.shadowColor = color;
    ctx.shadowBlur = broken ? 0 : 9;
    ctx.fillRect(36,-9,7,18);
    ctx.restore();
  }
  if (door.state === 'CLOSED' || locked) {
    ctx.fillStyle = '#040d17';
    ctx.fillRect(-34,-11,68,22);
    ctx.fillStyle = locked ? '#842f37' : '#856032';
    ctx.fillRect(-33,-8,66,16);
    ctx.fillStyle = color;
    for (let x = -32; x <= 16; x += 16) {
      ctx.beginPath();
      ctx.moveTo(x,7); ctx.lineTo(x+7,-7);
      ctx.lineTo(x+15,-7); ctx.lineTo(x+8,7);
      ctx.fill();
    }
    ctx.fillStyle = '#0a131f';
    ctx.fillRect(-2,-10,4,20);
    if (locked) {
      if (door.orientation === 'EW') ctx.rotate(-Math.PI/2);
      ctx.fillRect(-15,-16,30,32);
      ctx.strokeStyle = '#ffe9db';
      ctx.lineWidth = 4;
      ctx.strokeRect(-6,-10,12,12);
      ctx.fillStyle = '#ffded5';
      ctx.fillRect(-10,-2,20,14);
      ctx.fillStyle = '#771218';
      ctx.fillRect(-2,1,4,7);
    }
  } else if (broken) {
    ctx.strokeStyle = '#b6bfc9';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-34,-6); ctx.lineTo(-13,12); ctx.lineTo(-17,0);
    ctx.moveTo(34,5); ctx.lineTo(20,-13); ctx.lineTo(16,-4);
    ctx.stroke();
  } else {
    // Keep the walkable centre clear. Lit jambs stay legible in the beam.
    ctx.fillStyle = '#071523';
    ctx.fillRect(-34,-6,16,12);
    ctx.fillRect(18,-6,16,12);
    ctx.fillStyle = color;
    ctx.fillRect(-34,-3,13,6);
    ctx.fillRect(21,-3,13,6);
  }
  ctx.restore();
}
