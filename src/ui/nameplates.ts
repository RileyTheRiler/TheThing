import type { Extent } from './camera';
import type { Sprite } from './cast';
import { tile } from './station';

export type Box = { left: number; top: number; right: number; bottom: number };
export type Plate = Box & { sprite: Sprite; text: string; selected: boolean; edge?: boolean };

// Use the same centre for label placement and picking. At an edge,
// pad towards the inside to preserve a full 44 CSS pixel target.
export function touchCenter(box: Box, canvas: Extent, pad: number) {
  return {
    x: Math.max(pad, Math.min(canvas.width-pad, (box.left+box.right)/2)),
    y: Math.max(pad, Math.min(canvas.height-pad, (box.top+box.bottom)/2)),
  };
}

function label(actor: Sprite['actor']) {
  const wound = actor.hp !== null && actor.hp < actor.maxHp ? ' ' + actor.hp + '/' + actor.maxHp : '';
  return (actor.exposed ? '! ' : '') + actor.name + (actor.restrained ? ' TIED' : '') + wound;
}

// Work in actual canvas positions, including the offsets of people on one
// tile. The same rectangles drive drawing, callout clearance and file picking.
export function nameplates(ctx: CanvasRenderingContext2D, frame: Extent, sprites: Sprite[], scale: number,
  target: string, markers: Box[], follow?: { x: number; y: number }) {
  const { width, height } = frame;
  const size = Math.max(21, Math.round(10.5 * scale));
  const h = size + 6;
  const busy: Box[] = sprites.map(({ x, y }) => ({ left: x-36, right: x+36, top: y-76, bottom: y+36 }));
  busy.push(...markers);
  const plates: Plate[] = [];
  const distant: Sprite[] = [];
  const overlaps = (left: number, top: number, right: number, bottom: number) => busy.some(b =>
    right+2 > b.left && bottom+2 > b.top && left-2 < b.right && top-2 < b.bottom);
  ctx.save();
  ctx.font = 'bold ' + size + 'px monospace';
  for (const sprite of sprites) {
    const { x, y, actor } = sprite;
    if (actor.isPlayer) continue;
    if (follow && (x < 0 || x >= width || y-16 < 0 || y-16 >= height)) {
      distant.push(sprite);
      continue;
    }
    if (x < 0 || x >= width || y+28 < 0 || y-48 >= height) continue;
    const text = label(actor);
    const w = Math.ceil(ctx.measureText(text).width) + 12;
    const tryAt = (cx: number, ty: number) => {
      const left = Math.round(Math.max(3, Math.min(width-w-3, cx-w/2)));
      const top = Math.round(ty), right = left+w, bottom = top+h;
      if (top < 3 || bottom > height-3 || overlaps(left, top, right, bottom)) return false;
      const plate = { left, top, right, bottom, text, sprite, selected: actor.id === target };
      busy.push(plate);
      plates.push(plate);
      return true;
    };
    // A group on one tile gets two ordered columns, with the outer
    // names closest to their own coats. Fall back near the screen edges.
    const group = sprites.filter(s => s.actor.x === actor.x && s.actor.y === actor.y);
    if (group.length > 2) {
      const midX = group.reduce((sum, s) => sum+s.x, 0)/group.length;
      const midY = group.reduce((sum, s) => sum+s.y, 0)/group.length;
      const column = group.filter(s => !s.actor.isPlayer && (s.x < midX) === (x < midX));
      const slot = column.indexOf(sprite) - (column.length-1)/2;
      if (tryAt(midX + (x < midX ? -1 : 1)*(87+w/2), midY-12-h/2+slot*(h+10))) continue;
    }
    // Prefer the familiar position under the boots. In a column use the
    // nearer side of the group, then fan out vertically for shared tiles.
    if (tryAt(x, y+40) || tryAt(x, y-80-h)) continue;
    const peers = sprites.filter(s => Math.abs(s.x-x) < 86 && Math.abs(s.y-y) < 48);
    const left = Math.min(...peers.map(s => s.x)) - 47 - w/2;
    const right = Math.max(...peers.map(s => s.x)) + 47 + w/2;
    const sides = x-left < right-x ? [left, right] : [right, left];
    const rows = [0, -1, 1, -2, 2, -3, 3].map(shift =>
      Math.max(3, Math.min(height-h-3, y-16-h/2 + shift*(h+5))));
    if (rows.some(top => sides.some(cx => tryAt(cx, top)))) continue;
    // At a short viewport edge the entire first column can be occupied.
    const outside = sides.map(cx => cx + Math.sign(cx-x) * (w+8));
    rows.some(top => outside.some(cx => tryAt(cx, top)));
  }
  // A short display can cut through a live line of sight. Edge labels
  // are only for this turn in follow mode. Leave the four neighbouring
  // tiles free for walking, even when two people share the player's tile.
  if (follow && distant.length) {
    const { x, y } = follow;
    busy.push(
      { left: x-1.5*tile, right: x+1.5*tile, top: y-tile/2, bottom: y+tile/2 },
      { left: x-tile/2, right: x+tile/2, top: y-1.5*tile, bottom: y+1.5*tile },
    );
    const pad = 22*scale;
    const gap = Math.max(3*scale, 6);
    const centers = plates.map(p => touchCenter(p, frame, pad));
    for (const sprite of distant) {
      const { x, y, actor } = sprite;
      const dx = x < 0 ? -1 : x >= width ? 1 : 0;
      const dy = y-16 < 0 ? -1 : y-16 >= height ? 1 : 0;
      const arrow = ['↖','↑','↗','←','','→','↙','↓','↘'][4+dx+3*dy];
      const name = (actor.exposed ? '! ' : '') + actor.name + (actor.restrained ? ' TIED' : '');
      const text = dx > 0 ? name + ' ' + arrow : arrow + ' ' + name;
      const w = Math.ceil(ctx.measureText(text).width)+8;
      const startX = Math.round(Math.max(5, Math.min(width-w-5, x-w/2)));
      const startY = Math.round(Math.max(5, Math.min(height-h-5, y-16-h/2)));
      const span = dy ? width : height;
      // Try the nearest spot, alternating sides. If the edge is crowded
      // allow a small inset, then leave this contact to the crew list.
      function place(inset: number) {
        for (let step = 0; step <= 2*span/gap; step++) {
          const move = (step%2 ? -1 : 1)*Math.ceil(step/2)*gap;
          const left = Math.round(startX + (dy ? move : -dx*inset));
          const top = Math.round(startY + (dy ? -dy*inset : move));
          const right = left+w, bottom = top+h;
          if (left < 4 || top < 4 || right > width-4 || bottom > height-4 || overlaps(left, top, right, bottom)) continue;
          const tag = { left, top, right, bottom, sprite, text, edge: true, selected: false };
          const point = touchCenter(tag, frame, pad);
          if (centers.some(p => Math.abs(point.x-p.x) < 2*pad && Math.abs(point.y-p.y) < 2*pad)) continue;
          if (sprites.some(s => s !== sprite && Math.abs(s.x-point.x) < pad+33*s.size &&
            s.y+38*s.size > point.y-pad && s.y-72*s.size < point.y+pad)) continue;
          plates.push(tag);
          busy.push(tag);
          centers.push(point);
          return true;
        }
        return false;
      }
      [0, 8*scale, 16*scale].some(place);
    }
  }
  ctx.restore();
  return plates;
}

function plateColor({ actor }: Sprite, selected: boolean, ink: string) {
  if (actor.exposed) return '#ff8872';
  if (actor.hp !== null && actor.hp < actor.maxHp) return '#ffb485';
  if (actor.restrained) return '#ffdb85';
  return selected ? ink : '#dcf7fc';
}

export function paintNames(ctx: CanvasRenderingContext2D, plates: Plate[], ink: string, hover?: string) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  // Put all leaders behind all text, including a neighbouring name.
  for (const { sprite, selected, left, top, right, bottom, edge } of plates) {
    if (edge) continue;
    const { x, y } = sprite;
    const color = plateColor(sprite, selected, ink);
    if (left > x || right < x) {
      ctx.beginPath();
      ctx.moveTo(x, y-16);
      ctx.lineTo(left > x ? left : right, (top+bottom)/2);
      ctx.lineWidth = 2;
      ctx.strokeStyle = color + 'aa';
      ctx.stroke();
    }
  }
  for (const { sprite, text, selected, left, top, right, bottom, edge } of plates) {
    const color = plateColor(sprite, selected, ink);
    if (edge || sprite.actor.id === hover) {
      ctx.strokeStyle = sprite.actor.id === hover ? '#ecffff' : color + 'aa';
      ctx.lineWidth = 2;
      ctx.strokeRect(left-1, top-1, right-left+2, bottom-top+2);
    }
    ctx.fillStyle = selected ? color : '#04101deb';
    ctx.fillRect(left, top, right-left, bottom-top);
    ctx.font = 'bold ' + (bottom-top-6) + 'px monospace';
    ctx.fillStyle = selected ? '#04110c' : color;
    ctx.fillText(text, (left+right)/2, (top+bottom)/2+1);
  }
  ctx.restore();
}
