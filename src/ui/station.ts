import type { Camera } from './camera';
import { getStationLayout, type DoorState, type DoorView } from '../sim/environment';
import type { WallSegment } from '../sim/map';
import { serviceDeck } from './passage';
import type { RoomId } from '../sim/types';

export const station = getStationLayout();
export const tile = 96;
export const passage = serviceDeck(station, tile);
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

// Keep every lamp, window and moving part registered to its slice of the
// atlas, even when a doorway cuts the north bench into two separate runs.
export const banks = station.rooms.flatMap(room => {
  const { depth, seam } = artwork[room.id];
  const runs: { x: number; width: number }[] = [];
  for (const item of station.furniture.filter(f => f.roomId === room.id).sort((a, b) => a.x-b.x)) {
    const last = runs.at(-1);
    if (last && last.x + last.width === item.x) last.width++;
    else runs.push({ x: item.x, width: 1 });
  }
  const cut = (j: number) => runs.length === 2 && j === 1 && seam ? seam : Math.round(512*j/runs.length);
  return runs.map((run, i) => ({
    room, start: cut(i), end: cut(i+1), depth,
    left: run.x * tile, top: room.y1 * tile, width: run.width * tile,
  }));
});

function paintRooms(ctx: Brush, quarters: HTMLImageElement, plant: HTMLImageElement) {
  for (const room of station.rooms) {
    const { cell, depth } = artwork[room.id];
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

    // A painted bay designation lies flat on the deck below the first bench.
    const label = room.id === 'sleeping_quarters' ? 'QUARTERS' : room.name.toUpperCase();
    ctx.save();
    ctx.translate(x+19, y+tile+42);
    ctx.scale(1, .82);
    ctx.font = 'bold 26px monospace';
    ctx.fillStyle = '#04101dd9';
    ctx.fillText(label, 1, 2);
    ctx.fillStyle = '#bfd5d991';
    ctx.fillText(label, 0, 0);
    ctx.fillRect(0, 6, 28, 3);
    ctx.fillRect(32, 6, 8, 3);
    ctx.restore();

    for (const { start, end, left, width: w } of banks.filter(bank => bank.room === room)) {
      ctx.drawImage(atlas, sx + start, sy + 5, end-start, depth-5, left, y + 4, w, tile - 4);
      const shadow = ctx.createLinearGradient(0, y+tile, 0, y+tile+18);
      shadow.addColorStop(0, '#000916e0');
      shadow.addColorStop(1, '#00091600');
      ctx.fillStyle = shadow;
      ctx.fillRect(left, y + tile, w, 18);
      // A foot rail ends exactly where walkable floor begins.
      ctx.fillStyle = '#172532';
      ctx.fillRect(left, y+tile-4, w, 6);
      ctx.fillStyle = '#7d92a1';
      ctx.fillRect(left, y+tile-4, w, 1);
      for (const side of [left+4, left+w-17]) {
        ctx.fillStyle = '#edb363';
        ctx.fillRect(side, y+tile-5, 13, 4);
      }
    }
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
    ctx.fillStyle = '#061423';
    ctx.fillRect(x+5, -4, tile-10, 4);
    ctx.fillStyle = '#44748a';
    ctx.fillRect(x+5, -3, tile-10, 1);
    ctx.fillStyle = '#90a4b1';
    for (const i of [14, tile-17]) ctx.fillRect(x+i, -6, 3, 7);
  }
}

export function buildFloor(quarters: HTMLImageElement, plant: HTMLImageElement) {
  const floor = document.createElement('canvas');
  floor.width = station.width * tile;
  floor.height = station.height * tile;
  const ctx = floor.getContext('2d')!;
  for (let y = 0; y < floor.height; y += 4 * tile) {
    for (let x = 0; x < floor.width; x += 4 * tile) {
      // Use the plain steel cell in the concourse. Repeating a snow bank
      // there reads as a line of footprints, particularly in a blackout.
      ctx.drawImage(plant, 528, 528, 480, 480, x, y, tile*4, tile*4);
    }
  }
  // Bolted service panels distinguish the corridors from room flooring.
  for (let y = 0; y < floor.height; y += tile) {
    for (let x = 0; x < floor.width; x += tile) {
      ctx.strokeStyle = '#04182ac4';
      ctx.lineWidth = 2;
      ctx.strokeRect(x+1, y+1, tile-2, tile-2);
      ctx.strokeStyle = '#7096a951';
      ctx.strokeRect(x+3, y+3, tile-6, tile-6);
      ctx.fillStyle = '#8eb5bb95';
      for (const dx of [8,tile-11]) {
        for (const dy of [8,tile-11]) ctx.fillRect(x+dx, y+dy, 3, 3);
      }
    }
  }
  paintRooms(ctx, quarters, plant);
  passage.base(ctx);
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
    ctx.save();
    ctx.translate(x, y);
    // Recessed flange and captive bolts. Keep the original teal louvres
    // distinct from door sills and from the diamond-shaped trace markers.
    ctx.fillStyle = '#020a16c9';
    ctx.fillRect(-38, -24, 76, 53);
    ctx.fillStyle = '#456370';
    ctx.fillRect(-36, -24, 72, 48);
    ctx.fillStyle = '#88b0b9';
    ctx.fillRect(-36, -24, 72, 2);
    ctx.fillStyle = '#213b48';
    ctx.fillRect(-36, 21, 72, 3);
    ctx.fillStyle = '#071826';
    ctx.fillRect(-33, -21, 66, 42);
    ctx.strokeStyle = '#81c3ce';
    ctx.lineWidth = 3;
    ctx.strokeRect(-30, -18, 60, 36);
    for (let i = -23; i < 28; i += 8) {
      ctx.fillStyle = '#2b495b';
      ctx.fillRect(i, -16, 4, 32);
      ctx.fillStyle = '#729ba5';
      ctx.fillRect(i, -16, 2, 32);
    }
    for (const side of [-1, 1]) {
      ctx.fillStyle = '#a1ffef';
      ctx.fillRect(side*27-1, -15, 3, 3);
      ctx.fillRect(side*27-1, 12, 3, 3);
      ctx.fillStyle = '#142f37';
      ctx.fillRect(side*33-1, -22, 3, 3);
      ctx.fillRect(side*33-1, 19, 3, 3);
      ctx.fillStyle = '#192735';
      ctx.fillRect(side*21-5, 19, 10, 6);
      ctx.fillStyle = '#acbec3';
      ctx.fillRect(side*21-4, 19, 7, 3);
    }
    ctx.fillStyle = '#a1ffef';
    ctx.fillRect(14, 10, 11, 4);
    ctx.restore();
  }
  return floor;
}

const lights: Record<DoorState, string> = {
  OPEN: '#63ffd2', CLOSED: '#ffbd55', LOCKED: '#ff524a', BROKEN: '#cfdae2',
};

function barrier(ctx: Brush, color: string, locked: boolean) {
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
}

// Both leaves move on their own hinge. Keep the amber jamb lights on
// throughout a crossing. They still describe a closed, sight-blocking door.
function pushThrough(ctx: Brush, angle: number) {
  for (const side of [-1, 1]) {
    const hinge = side*34;
    ctx.save();
    ctx.translate(hinge, 0);
    ctx.rotate(-side*angle);
    ctx.translate(-hinge, 0);
    ctx.beginPath();
    ctx.rect(Math.min(hinge, 0), -11, 34, 22);
    ctx.clip();
    barrier(ctx, lights.CLOSED, false);
    ctx.restore();
  }
}

export function paintDoor(ctx: Brush, door: DoorView, angle = 0) {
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
  if (door.state === 'CLOSED' && angle) {
    pushThrough(ctx, angle);
  } else if (door.state === 'CLOSED' || locked) {
    barrier(ctx, color, locked);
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
    ctx.fillStyle = '#63ffd299';
    ctx.fillRect(-31,-2,10,4);
    ctx.fillRect(21,-2,10,4);
  }
  ctx.restore();
}

// A narrow section of the outer wall above the walkable deck keeps coats
// legible at a boundary. It has no tile, sight, marker or movement data.
export const rim = { top: 50, side: 26, bottom: 22 };

export function drawRim(ctx: Brush, { x: ox, y: oy, width, height }: Camera, w: number, h: number) {
  const right = ox + width, bottom = oy + height;
  if (ox >= 0 && oy >= 0 && right <= w && bottom <= h) return;
  ctx.save();
  ctx.fillStyle = '#020812';
  ctx.fillRect(ox, oy, width, height);

  // In local coordinates the rail follows the x axis, with the deck below.
  function rail(x: number, y: number, angle: number, length: number) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = '#071523';
    ctx.fillRect(0, -36, length, 36);
    ctx.fillStyle = '#172f41';
    ctx.fillRect(0, -13, length, 10);
    ctx.fillStyle = '#4d6874';
    ctx.fillRect(0, -14, length, 2);
    ctx.fillStyle = '#081321';
    ctx.fillRect(0, -4, length, 4);
    for (let j = 0; j < length; j += tile) {
      ctx.fillStyle = '#102436';
      ctx.fillRect(j+2, -33, tile-4, 14);
      ctx.fillStyle = '#245066';
      ctx.fillRect(j+3, -33, tile-6, 2);
      ctx.fillStyle = '#132432';
      ctx.fillRect(j+13, -16, 18, 13);
      ctx.fillStyle = '#78939a';
      ctx.fillRect(j+20, -12, 4, 4);
      ctx.fillStyle = '#28495b';
      for (let k = 0; k < 3; k++) ctx.fillRect(j+58+k*7, -29, 4, 7);
    }
    ctx.restore();
  }
  if (oy < 0) rail(0, 0, 0, w);
  if (right > w) rail(w, 0, Math.PI/2, h);
  if (bottom > h) rail(w, h, Math.PI, w);
  if (ox < 0) rail(0, h, -Math.PI/2, h);
  ctx.restore();
}
