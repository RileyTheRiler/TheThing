import type { Sprite } from './cast';

export type Box = { left: number; top: number; right: number; bottom: number };
export type Plate = Box & { sprite: Sprite; text: string; selected: boolean };

// Work in actual canvas positions, including the offsets of people on one
// tile. The same rectangles drive drawing, callout clearance and file picking.
export function nameplates(ctx: CanvasRenderingContext2D, sprites: Sprite[], scale: number,
  target: string, markers: Box[]) {
  const { width, height } = ctx.canvas;
  const size = Math.max(21, Math.round(10.5 * scale));
  const h = size + 6;
  const busy: Box[] = sprites.map(({ x, y }) => ({ left: x-36, right: x+36, top: y-76, bottom: y+36 }));
  busy.push(...markers);
  const plates: Plate[] = [];
  ctx.save();
  ctx.font = 'bold ' + size + 'px monospace';
  for (const sprite of sprites) {
    const { x, y, actor } = sprite;
    if (actor.isPlayer || x < 0 || x >= width || y+28 < 0 || y-48 >= height) continue;
    const wound = actor.hp !== null && actor.hp < actor.maxHp ? ' ' + actor.hp + '/' + actor.maxHp : '';
    const text = (actor.exposed ? '! ' : '') + actor.name + (actor.restrained ? ' TIED' : '') + wound;
    const w = Math.ceil(ctx.measureText(text).width) + 12;
    const tryAt = (cx: number, ty: number) => {
      const left = Math.round(Math.max(3, Math.min(width-w-3, cx-w/2)));
      const top = Math.round(ty), right = left+w, bottom = top+h;
      if (top < 3 || bottom > height-3 || busy.some(b =>
        right+2 > b.left && bottom+2 > b.top && left-2 < b.right && top-2 < b.bottom)) return false;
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
  for (const { sprite, selected, left, top, right, bottom } of plates) {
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
  for (const { sprite, text, selected, left, top, right, bottom } of plates) {
    const color = plateColor(sprite, selected, ink);
    if (sprite.actor.id === hover) {
      ctx.strokeStyle = '#ecffff';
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
