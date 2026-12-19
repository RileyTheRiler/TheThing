import type { StationLayout } from '../sim/environment';
import { getRoomIdAt, tileIndex } from '../sim/map';
import type { Coord, RoomId } from '../sim/types';

type Brush = CanvasRenderingContext2D;

export const codes: Record<RoomId, string> = {
  infirmary: 'Med', mess_hall: 'Mess', radio_room: 'Radio', storage: 'Store',
  sleeping_quarters: 'Bunks', rec_room: 'Rec', lab: 'Lab', kennel: 'Kennel',
  hangar: 'Hangar', generator: 'Gen',
};

// Work from the corridor face of each actual bulkhead. Leave the centre
// of the plate bare for boots. A pipe can never bridge a door or a vent.
function corridor({ a, b }: { a: Coord; b: Coord }) {
  const ra = getRoomIdAt(a), rb = getRoomIdAt(b);
  if ((!ra && !rb) || (ra && rb)) return [];
  const p = ra ? b : a, inside = ra ? a : b;
  return [{ p, dx: inside.x-p.x, dy: inside.y-p.y, room: (ra ?? rb)! }];
}

function conduit(ctx: Brush, width: number, lamp: boolean) {
  const x = -width/2;
  // A condensate line and narrow copper return under steel straps.
  ctx.fillStyle = '#020b16aa';
  ctx.fillRect(x, 6, width, 22);
  ctx.fillStyle = '#06121e';
  ctx.fillRect(x, 8, width, 17);
  ctx.fillStyle = '#315568';
  ctx.fillRect(x, 9, width, 8);
  ctx.fillStyle = '#78b0c1';
  ctx.fillRect(x, 11, width, 2);
  ctx.fillStyle = '#17313e';
  ctx.fillRect(x, 15, width, 2);
  ctx.fillStyle = '#874827';
  ctx.fillRect(x, 19, width, 4);
  ctx.fillStyle = '#dc9c67';
  ctx.fillRect(x, 19, width, 1);
  for (const col of [x+7, -x-15]) {
    ctx.fillStyle = '#020b17';
    ctx.fillRect(col-1, 7, 10, 19);
    ctx.fillStyle = '#64788a';
    ctx.fillRect(col, 9, 7, 15);
    ctx.fillStyle = '#b9ccd5';
    ctx.fillRect(col+1, 9, 4, 3);
    ctx.fillStyle = '#233749';
    ctx.fillRect(col, 18, 7, 4);
    ctx.fillStyle = '#93a5ae';
    ctx.fillRect(col+2, 19, 3, 2);
  }
  if (lamp) {
    ctx.fillStyle = '#040f1d';
    ctx.fillRect(-22, 6, 44, 23);
    ctx.fillStyle = '#546974';
    ctx.fillRect(-20, 8, 40, 18);
    ctx.fillStyle = '#0d212e';
    ctx.fillRect(-17, 10, 34, 14);
    ctx.fillStyle = '#647f89';
    ctx.fillRect(-15, 12, 30, 10);
  }
}

function stencil(ctx: Brush, text: string, dx: number, dy: number) {
  // Paired exits can face each other across the same corridor square.
  // Offset left and right destinations onto opposite rows.
  ctx.save();
  ctx.translate(0, (dy || dx)*24);
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillStyle = '#071520bd';
  ctx.fillRect(-36, -11, 72, 22);
  ctx.fillStyle = '#d4e2d2ca';
  ctx.fillText(text, -dx*5, 6, 56);
  ctx.fillStyle = '#ffc678';
  for (const s of [-1, 1]) ctx.fillRect(s*35-1, -10, 2, 20);
  if (dx) {
    ctx.scale(dx, 1);
    ctx.beginPath();
    ctx.moveTo(31, 0); ctx.lineTo(23, -6); ctx.lineTo(23, 6);
    ctx.fill();
  }
  ctx.restore();
}

// Recess the paint within one intake tile. Keep both neighbouring floor
// plates clear, even when the grille is hidden beneath the player's coat.
function intake(ctx: Brush, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    ctx.fillStyle = '#7fbbc997';
    ctx.fillRect(40, -16, 4, 32);
    for (const end of [-1, 1]) {
      ctx.fillStyle = '#061625cf';
      ctx.fillRect(16, end*27, 28, end*13);
      ctx.fillStyle = '#9bd4d9bd';
      for (const u of [17, 29]) {
        ctx.beginPath();
        ctx.moveTo(u, end*38); ctx.lineTo(u+8, end*28);
        ctx.lineTo(u+14, end*28); ctx.lineTo(u+6, end*38);
        ctx.fill();
      }
    }
    ctx.restore();
  }
  ctx.restore();
}

export function serviceDeck(layout: StationLayout, tile: number) {
  const rails = layout.walls.flatMap(corridor).map(({ p, dx, dy }) => ({
    p, dx, dy,
    x: (p.x + .5 + dx/2)*tile, y: (p.y + .5 + dy/2)*tile,
  }));
  const signs = layout.doors.flatMap(corridor).map(({ p, dx, dy, room }) => ({
    p, dx, dy, code: codes[room].toUpperCase(), x: (p.x+.5)*tile, y: (p.y+.5)*tile,
  }));
  const intakes = layout.vents.filter(v => !getRoomIdAt(v.coord));
  // Space housings along each run. Reserve corner plates for one fitting
  // only and leave the door legends free.
  const occupied = new Set(signs.map(s => tileIndex(s.p)));
  const fixtures = rails.filter(({ p, dx }) => {
    if (occupied.has(tileIndex(p)) || (dx ? p.y : p.x) % 3 !== (dx ? 2 : 1)) return false;
    occupied.add(tileIndex(p));
    return true;
  });
  function base(ctx: Brush) {
    for (const rail of rails) {
      const { dx, dy, x, y } = rail;
      ctx.save();
      ctx.transform(-dy, dx, -dx, -dy, x, y);
      conduit(ctx, tile, fixtures.includes(rail));
      ctx.restore();
    }
    backlight(ctx);
  }
  function backlight(ctx: Brush, lit?: ReadonlySet<number>) {
    for (const { p, dx, dy, x, y, code } of signs) {
      if (lit && !lit.has(tileIndex(p))) continue;
      ctx.save();
      if (lit) ctx.globalAlpha = .85;
      ctx.translate(x, y);
      stencil(ctx, code, dx, dy);
      ctx.restore();
    }
    for (const { coord: p } of intakes) {
      if (lit && !lit.has(tileIndex(p))) continue;
      ctx.save();
      if (lit) ctx.globalAlpha = .63;
      intake(ctx, (p.x+.5)*tile, (p.y+.5)*tile);
      ctx.restore();
    }
  }
  return { base, backlight, fixtures };
}
