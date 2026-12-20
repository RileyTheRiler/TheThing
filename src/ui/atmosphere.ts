import type { Camera, Extent } from './camera';
import type { Coord, RoomId } from '../sim/types';
import { tileIndex } from '../sim/map';
import { banks, center, passage, station, tile } from './station';
import type { Field } from './traces';

type Brush = CanvasRenderingContext2D;
type Bank = typeof banks[number];
type Fixture = { lamp: [number, number, string]; panes?: [number, number, number, number][] };

// Coordinates are pixels in the supplied 512 px room art. No probe of a
// distant room or an unread gauge can switch a piece of equipment on.
const fixtures: Record<RoomId, Fixture> = {
  infirmary: { lamp: [437, 36, '#5cefff'], panes: [[123, 24, 102, 32], [272, 24, 94, 32]] },
  mess_hall: { lamp: [256, 54, '#ffad4e'] },
  radio_room: { lamp: [316, 54, '#66ffa5'] },
  storage: { lamp: [265, 30, '#70dcff'] },
  sleeping_quarters: { lamp: [438, 70, '#ffb84f'], panes: [[96, 26, 70, 24], [350, 26, 66, 24]] },
  rec_room: { lamp: [355, 50, '#ffac48'], panes: [[130, 26, 156, 33]] },
  lab: { lamp: [285, 80, '#31f5ff'], panes: [[96, 23, 102, 34], [231, 23, 104, 34], [368, 23, 104, 34]] },
  kennel: { lamp: [257, 35, '#65d5ff'], panes: [[84, 25, 106, 36], [330, 25, 102, 36]] },
  hangar: { lamp: [162, 50, '#ffb344'] },
  generator: { lamp: [459, 56, '#ff522e'] },
};

function pool(ctx: Brush, x: number, y: number, radius: number, color: string, intensity: number) {
  const light = ctx.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, color);
  light.addColorStop(.38, color+'60');
  light.addColorStop(1, color+'00');
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= intensity;
  ctx.fillStyle = light;
  ctx.fillRect(x-radius, y-radius, radius*2, radius*2);
  ctx.restore();
}

// Shared projection for the painted workbench and the small field overlay.
export function benchLayout(bank: Bank) {
  const { room, start, end, left, top, width, depth } = bank;
  const x = (u: number) => Math.round(left + (u-start)*width/(end-start));
  const y = (v: number) => Math.round(top + 4 + (v-5)*(tile-4)/(depth-5));
  return { x, y, ...fixtures[room.id] };
}

function bench(ctx: Brush, bank: Bank, field: Field, progress: number, floor: HTMLCanvasElement) {
  const { room, start, end, left, top, width } = bank;
  const { x, y, lamp: [lampX, lampY, color], panes } = benchLayout(bank);
  const on = field.view.powerOn;
  const phase = progress * Math.PI * 2;

  if (on && lampX >= start && lampX < end) {
    pool(ctx, x(lampX), y(lampY), 105, color, .4);
    pool(ctx, x(lampX), y(152)+55, 161, color, .15);
  }
  if (field.storm && panes) {
    for (const [u, v, w, h] of panes) {
      if (u >= end || u+w <= start) continue;
      const x0 = x(Math.max(start, u)), x1 = x(Math.min(u+w, end));
      const y0 = y(v), y1 = y(v+h);
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0, y0, x1-x0, y1-y0);
      ctx.clip();
      ctx.fillStyle = '#a8ddff55';
      ctx.fillRect(x0, y0, x1-x0, y1-y0);
      ctx.fillStyle = '#edffffbf';
      for (let i = 0; i < 24; i++) {
        const dx = Math.floor((i*29 + progress*117) % (x1-x0));
        const dy = Math.floor((i*7 + i%3*3 + progress*9) % (y1-y0));
        ctx.fillRect(x0+dx, y0+dy, 4+i%6, 1);
        ctx.fillRect(x0+dx-2, y0+dy-1, 4, 1);
      }
      ctx.restore();
    }
  }

  if (!on) {
    // Caged emergency luminaire with a short throw along the skirting.
    if (end !== 512) return;
    const px = left+width-26, py = top+tile-14;
    pool(ctx, px, py+17, 182, '#ff4526', .46);
    pool(ctx, px, py, 50, '#ff4025', .85);
    ctx.fillStyle = '#200e15';
    ctx.fillRect(px-17, py-6, 34, 13);
    ctx.fillStyle = '#ff7059';
    ctx.fillRect(px-14, py-4, 28, 8);
    ctx.fillStyle = '#fff0b3';
    for (let i = -12; i < 11; i += 7) ctx.fillRect(px+i, py-2, 4, 4);
    return;
  }

  if (room.id === 'generator') {
    // Vibrate just the motor housing, leaving the striped threshold fixed.
    const offset = Math.round(1.25*Math.sin(phase*4));
    if (offset) {
      const left = x(196), top = y(34), width = x(338)-left, height = y(136)-top;
      ctx.drawImage(floor, left, top, width, height, left, top+offset, width, height);
    }
    ctx.fillStyle = '#59ffa4';
    for (const u of [102, 114, 127]) ctx.fillRect(x(u), y(90), 4, 4);
    pool(ctx, x(114), y(90), 60, '#53fcb5', .3);
  }
  if (room.id === 'radio_room' && field.radio) {
    if (field.radio !== 'ONLINE') {
      ctx.fillStyle = '#051819ea';
      ctx.fillRect(x(263), y(98), x(307)-x(263), y(126)-y(98));
      ctx.fillRect(x(360), y(87), x(415)-x(360), y(130)-y(87));
      return;
    }
    for (const u of [72, 115]) {
      ctx.save();
      ctx.translate(x(u), y(84));
      ctx.rotate(phase*.5);
      ctx.fillStyle = '#bfd1c9';
      ctx.fillRect(-11, -1, 22, 2);
      ctx.restore();
    }
    ctx.fillStyle = '#d0ffa9';
    ctx.fillRect(x(266)+Math.round(progress*25), y(98), 2, 12);
    pool(ctx, x(284), y(108), 48, '#5cff99', .36);
  }
  if (room.id === 'rec_room' && end === 512) {
    ctx.fillStyle = '#bfefff9e';
    ctx.fillRect(x(321), y(98)+Math.round(progress*12), x(360)-x(321), 2);
    pool(ctx, x(341), y(109), 44, '#61bcea', .32);
    pool(ctx, x(455), y(130), 73, '#ff7923', .27+.05*Math.sin(phase*2));
  }
}

// Build a feathered lens once. The source is at glove height and the whole
// throw, including the dim penumbra, is clipped to the current visibility mask.
function makeBeam() {
  const lens = document.createElement('canvas');
  lens.width = tile*3;
  lens.height = tile*2;
  const ctx = lens.getContext('2d')!;
  const light = ctx.createLinearGradient(0, 0, lens.width, 0);
  light.addColorStop(0, '#fff3b1');
  light.addColorStop(.55, '#ffc86598');
  light.addColorStop(1, '#f7b66500');
  ctx.fillStyle = light;
  ctx.translate(0, tile);
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha = .06;
  for (let i = 0; i < 16; i++) {
    const spread = 52+i*2.8;
    ctx.beginPath();
    ctx.moveTo(0, -3);
    ctx.lineTo(lens.width, -spread);
    ctx.lineTo(lens.width, spread);
    ctx.lineTo(0, 3);
    ctx.fill();
  }
  return lens;
}
let lens: HTMLCanvasElement | undefined;

export function paintLight(ctx: Brush, field: Field, camera: Camera,
  floor: HTMLCanvasElement, me: Coord | undefined, heading: number, progress: number, switched: boolean) {
  const { x: ox, y: oy, width, height } = camera;
  const on = field.view.powerOn;
  // On a power transition settle once into the new exposure. Never strobe.
  const fade = switched ? (1-progress)**2 : 0;
  ctx.save();
  ctx.fillStyle = '#020820';
  ctx.globalAlpha = on ? .52*fade : .76-.36*fade;
  ctx.fillRect(ox, oy, width, height);
  ctx.globalAlpha = 1;
  ctx.clip(field.vision);
  for (const bank of banks) {
    const { room } = bank;
    if (bank.left+bank.width < ox || bank.left > ox+width || bank.top+tile*3 < oy || bank.top > oy+height) continue;
    ctx.save();
    ctx.beginPath();
    ctx.rect(room.x1*tile, room.y1*tile, (room.x2-room.x1+1)*tile, (room.y2-room.y1+1)*tile);
    ctx.clip();
    bench(ctx, bank, field, progress, floor);
    ctx.restore();
  }
  // Light only visible fixtures. Paint the guards over the source, then
  // let the spill travel along the deck, clipped by the same sight mask.
  for (const { x, y, p, dx, dy } of passage.fixtures) {
    if (!field.lit.has(tileIndex(p)) || x < ox-160 || x > ox+width+160 || y < oy-160 || y > oy+height+160) continue;
    const color = on ? '#ffa249' : '#45d9ff';
    ctx.save();
    ctx.transform(-dy, dx, -dx, -dy, x, y);
    pool(ctx, 0, 18, 65, color, on ? .56 : .47);
    ctx.fillStyle = on ? '#ffe8a7' : '#b2ffff';
    ctx.fillRect(-15, 12, 30, 10);
    ctx.fillStyle = '#283844';
    for (const col of [-10, -1, 8]) ctx.fillRect(col, 11, 2, 13);
    ctx.scale(.68, 1);
    pool(ctx, 0, 38, 155, color, on ? .22 : .25);
    ctx.restore();
  }
  if (!on) passage.backlight(ctx, field.lit);
  for (const { coord } of station.vents) {
    if (!field.lit.has(tileIndex(coord))) continue;
    const x = center(coord.x), y = center(coord.y);
    pool(ctx, x, y, 75, '#74e4fc', on ? .15 : .25);
    ctx.fillStyle = on ? '#aafff5' : '#88eaff';
    ctx.fillRect(x-28, y+15, 56, 2);
    if (on) {
      ctx.fillStyle = '#88faff9c';
      for (let i = 0; i < 3; i++) ctx.fillRect(x-21 + i*16, y-12+Math.round(18*progress), 4, 4);
    }
  }
  if (me) {
    ctx.translate(me.x, me.y-20);
    ctx.rotate(heading);
    ctx.globalAlpha = on ? .49 : .96;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(lens ??= makeBeam(), 30, -tile);
    pool(ctx, 31, 0, 36, '#ffdda0', .58);
  }
  ctx.restore();
}

// Frost collects at the edge of the glass, never on a tile or a person.
// The local thermometer controls its extent. No exposure forecast is inferred.
export function paintWeather(ctx: Brush, { width: w, height: h }: Extent, field: Field, progress: number) {
  const cold = Math.min(1, Math.max(0, -field.localTemp / 40));
  const storm = field.storm;
  ctx.save();
  const shade = ctx.createRadialGradient(w/2,h/2,h*.32,w/2,h/2,Math.hypot(w,h)/2);
  shade.addColorStop(0, '#01091400');
  shade.addColorStop(.65, storm ? '#5589aa28' : '#0109144d');
  shade.addColorStop(1, storm ? '#a4e3ffa8' : '#010914ae');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);
  if (cold || storm) {
    const reach = 14 + cold*50 + (storm ? 20 : 0);
    const alpha = .09 + cold*.36 + (storm ? .18 : 0);
    for (const flips of [[1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      ctx.save();
      ctx.translate(flips[0] < 0 ? w : 0, flips[1] < 0 ? h : 0);
      ctx.scale(flips[0], flips[1]);
      const r = Math.min(w, h) * (.32+progress*.04);
      pool(ctx, -r/5, 0, r, '#b1edff', alpha*.54);
      // Thin branching crystals on the bezel, with a different rake on each edge.
      ctx.fillStyle = '#cdf5ff';
      for (let i = 0; i < 13; i++) {
        const phase = i*2.3 + flips[0]*.6 + flips[1];
        const length = reach*(1-i/14)*(.7+.3*Math.cos(phase));
        const base = i*11 + Math.round(5*Math.sin(phase));
        for (let j = 0; j < length; j += 3) {
          const x = base + Math.floor(j*(.8+.4*Math.sin(phase)));
          ctx.globalAlpha = alpha * (1-j/length);
          ctx.fillRect(x, j, 4, 3);
          ctx.fillRect(Math.floor(j*.65), x, 3, 4);
          if (j%9 === 0) {
            ctx.fillRect(x+3, j+1, Math.ceil((length-j)/4), 2);
            ctx.fillRect(x+1, j+3, 2, Math.ceil((length-j)/3));
          }
        }
      }
      ctx.restore();
    }
  }
  ctx.restore();
}
