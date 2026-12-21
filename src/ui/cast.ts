import type { CrewDossier } from '../sim/perception';
import type { Coord, CrewId } from '../sim/types';
import { center } from './station';

const coats: Record<CrewId, number> = {
  macready: 0, childs: 1, blair: 2, copper: 3, palmer: 4, fuchs: 5, garry: 6, norris: 7,
};

export function portrait(el: HTMLElement, id: CrewId) {
  const i = coats[id];
  el.style.backgroundPosition = `${i%4 * 100/3}% ${Math.floor(i/4)*100}%`;
}

export type Actor = Coord & Pick<CrewDossier,
  'name' | 'id' | 'exposed' | 'inReach' | 'isPlayer' | 'restrained' | 'hp' | 'maxHp'>;
export type Sprite = Coord & { actor: Actor; step: boolean; size: number };

// All offsets are relative to the same floor tile. Use a second rank instead
// of stacking an entire watch behind the closest coat.
function place(actor: Actor, crew: Actor[]) {
  const group = crew.filter(b => b.x === actor.x && b.y === actor.y);
  const n = group.length, index = group.indexOf(actor);
  const columns = n <= 3 ? n : Math.ceil(n/2);
  const front = index >= columns;
  const span = front ? n-columns : columns;
  const size = n === 1 ? 1 : n === 2 ? .91 : n === 3 ? .68 : n <= 6 ? .56 : .44;
  return {
    x: center(actor.x) + (index%columns - (span-1)/2)*Math.min(54, 106/columns),
    y: center(actor.y) + (n <= 3 ? 0 : front ? 29 : -17), size,
  };
}

export function positionCast(crew: Actor[], before: Actor[], t: number, continuous = false) {
  return crew.map(actor => {
    // A held walk carries its pace across tile boundaries. Other parkas
    // and isolated steps still settle at both ends of a turn.
    const ease = continuous && actor.isPlayer ? t : t*t*(3-2*t);
    const prior = before.find(a => a.id === actor.id);
    const distance = prior ? Math.abs(actor.x-prior.x) + Math.abs(actor.y-prior.y) : Infinity;
    // Never supply a walking path for a vent jump or a new sighting.
    const to = place(actor, crew);
    const from = prior && distance <= 1 && t < 1 ? place(prior, before) : to;
    const interpolate = (key: keyof typeof to) => from[key] + (to[key]-from[key])*ease;
    const step = distance === 1;
    const origin = step && prior ? prior : actor;
    const cx = center(origin.x + (actor.x-origin.x)*ease);
    const cy = center(origin.y + (actor.y-origin.y)*ease);
    return { actor, x: interpolate('x'), y: interpolate('y'), size: interpolate('size'), step, cx, cy };
  });
}

export function paintFooting(ctx: CanvasRenderingContext2D, sprite: Sprite, selected: boolean, ink: string) {
  const { actor: a, x, y } = sprite;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(sprite.size, sprite.size);
  ctx.fillStyle = '#000a';
  ctx.beginPath();
  ctx.ellipse(0, 33, 36, 10, 0, 0, Math.PI*2);
  ctx.fill();
  if (a.isPlayer) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#ffcb65';
    ctx.stroke();
  } else if (selected || a.restrained) {
    ctx.fillStyle = a.exposed ? '#ff8872' : selected ? ink : '#ffbf54';
    for (const side of [-1, 1]) {
      ctx.fillRect(side*30-6, 32, 13, 4);
      ctx.fillRect(side*35-1, 24, 4, 12);
    }
  }

  ctx.restore();
}

export function paintCoat(ctx: CanvasRenderingContext2D, sprite: Sprite, sprites: HTMLCanvasElement,
  poses: HTMLImageElement[], heading: number, t: number, continuous: boolean) {
  const { actor: a, x, y, step } = sprite;
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.scale(sprite.size, sprite.size);
  const n = coats[a.id], size = sprites.width/4;
  const vertical = Math.abs(heading) === Math.PI/2;
  const walking = step && t < 1;
  // A small shift of weight as the turn settles. No vapor or behavioural
  // tells. Only an observed one-cell step gets a stride and return pose.
  // Match a continuous walk to its single boot sound per tile. The
  // leading foot switches on every adjacent tile, including corners.
  const glide = continuous && walking && a.isPlayer;
  const leading = (a.x + a.y) % 2 ? 1 : 3;
  const phase = glide ? (t >= .18 && t < .82 ? leading : 0) : walking ? Math.floor(t * 5) : 0;
  const lift = Math.round(glide ? 3*Math.sin(t*Math.PI)**2
    : walking ? 4*Math.sin(t*Math.PI*2)**2 : a.restrained ? 0 : 2*Math.sin(t*Math.PI)**2);
  if (vertical ? phase === 3 : Math.cos(heading) < 0) ctx.scale(-1,1);
  const resting = vertical && phase % 2 === 0;
  const pose = resting ? poses[3] : phase % 2 ? poses[vertical ? (heading < 0 ? 1 : 2) : 0] : undefined;
  if (pose) {
    const unit = pose.width / 4;
    const row = Math.floor(n/4) + (resting && heading < 0 ? 2 : 0);
    const span = resting ? 118 : heading === Math.PI/2 ? 124 : 134;
    ctx.drawImage(pose, n%4*unit, row*unit, unit, unit,
      -span/2, -span*.62-lift, span, span);
  } else {
    ctx.drawImage(sprites,n%4*size+90,Math.floor(n/4)*size+60,size-180,size-92,
      -42,-76-lift,84,112);
  }
  if (a.restrained) {
    // The restraint is also written on the nameplate.
    ctx.fillStyle = '#291c10';
    ctx.fillRect(-27,-19,54,12);
    ctx.fillStyle = '#e4ba71';
    ctx.fillRect(-26,-17,52,3);
    ctx.fillRect(-26,-12,52,3);
    ctx.fillStyle = '#ffe3a2';
    ctx.fillRect(-5,-20,8,14);
  }
  ctx.restore();
}
