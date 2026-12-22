import type { Camera } from './camera';
import { paintCoat, type Sprite } from './cast';

// Five poses over planted boots. Make the strip once per visible pose
// and let CSS select whole frames so the pixel edges stay sharp. No
// clock, changes to sight or repeated painting of the station.
const width = 128, height = 144, middle = 2, x = width / 2, y = 88;
type Strip = { ctx: CanvasRenderingContext2D; pose?: string };

function render(strip: Strip, s: Sprite, heading: number, sprites: HTMLCanvasElement, poses: HTMLImageElement[]) {
  const { ctx } = strip;
  const { restrained } = s.actor;
  const key = [s.actor.id, restrained, s.size, heading, !!poses[3]].join('/');
  if (strip.pose === key) return;
  strip.pose = key;
  ctx.canvas.style.animationName = restrained ? 'none' : '';
  ctx.clearRect(0, 0, ctx.canvas.width, height);
  paintCoat(ctx, { ...s, x: middle*width+x, y }, sprites, poses, heading, 1, false);
  if (restrained) return;
  const foot = y + 33*s.size;
  for (const offset of [-2, -1, 1, 2]) {
    ctx.save();
    ctx.imageSmoothingEnabled = false;
    ctx.translate((middle+offset)*width+x, foot);
    ctx.rotate(offset*.015);
    ctx.drawImage(ctx.canvas, middle*width, 0, width, height, -x, -foot, width, height);
    ctx.restore();
  }
}

export function createRestingCast(repaint: () => void) {
  const stage = document.getElementById('field-cast')!;
  const rows: Strip[] = [];
  let failed = false;

  function clear() {
    if (stage.firstChild) stage.replaceChildren();
  }

  function surface() {
    const canvas = document.createElement('canvas');
    canvas.width = width * 5;
    canvas.height = height;
    canvas.addEventListener('contextlost', () => {
      failed = true;
      if (canvas.isConnected) { clear(); repaint(); }
    });
    try { return canvas.getContext('2d'); } catch { return null; }
  }

  function place(cast: Sprite[], camera: Camera, sprites: HTMLCanvasElement, poses: HTMLImageElement[]) {
    if (failed) return;
    const visible = cast.filter(s => s.x + x >= 0 && s.x - x < camera.width &&
      s.y + height - y >= 0 && s.y - y < camera.height);
    while (rows.length < visible.length) {
      const ctx = surface();
      if (!ctx) {
        failed = true;
        return;
      }
      rows.push({ ctx });
    }
    while (stage.childElementCount > visible.length) stage.lastChild!.remove();
    return (sprite: Sprite, heading: number) => {
      const strip = rows[visible.indexOf(sprite)];
      if (!strip) return false;
      const { canvas } = strip.ctx;
      const { style } = canvas;
      style.left = (Math.round(sprite.x)-x) * 100 / camera.width + '%';
      style.top = (Math.round(sprite.y)-y) * 100 / camera.height + '%';
      style.width = width * 100 / camera.width + '%';
      style.height = height * 100 / camera.height + '%';
      render(strip, sprite, heading, sprites, poses);
      if (!canvas.isConnected) stage.append(canvas);
      return true;
    };
  }
  return { place, clear };
}
