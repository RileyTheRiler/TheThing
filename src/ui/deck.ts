import { isReducedMotionActive } from './ambient';
import type { CrewDossier, PlayerView } from '../sim/perception';
import { getRoomNameAt } from '../sim/map';
import type { Coord, CrewId } from '../sim/types';
import { buildFloor, center, station, tile } from './station';
import type { Field } from './traces';
import { paintSignals, signalsFor } from './activity';
import type { Entry } from './watch';

export const coats: Record<CrewId, number> = {
  macready: 0, childs: 1, blair: 2, copper: 3, palmer: 4, fuchs: 5, garry: 6, norris: 7,
};
const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
type Actor = Coord & Pick<CrewDossier, 'name' | 'id' | 'exposed' | 'isPlayer'>;

function load(url: URL) {
  const image = new Image();
  image.src = url.href;
  return image.decode().then(() => image);
}

export function createDeck(canvas: HTMLCanvasElement, toggle: HTMLElement, open: (id: CrewId) => void) {
  const ctx = canvas.getContext('2d');
  const panel = canvas.closest('section')!;
  let floor: HTMLCanvasElement | undefined;
  let sprites: HTMLCanvasElement;
  let poses: HTMLImageElement[] = [];
  const facing = new Map<CrewId, number>();
  let crew: Actor[] = [], before: Actor[] = [];
  let player: Coord = {x:0,y:0};
  let field: Field;
  let stormActive = false;
  let sector = '', angle = 0;
  let frame = 0, scale = 1, progress = 1;
  let signals: ReturnType<typeof signalsFor> = [];
  let expiry = 0;
  function clearSignals() {
    window.clearTimeout(expiry);
    signals = [];
  }
  let hits: (Coord & { actor: Actor; step: boolean })[] = [];
  toggle.hidden = true;
  function display(active: boolean) {
    panel.classList.toggle('explore', active);
    canvas.hidden = !active;
    toggle.textContent = active ? 'CRT map' : 'Overhead';
    toggle.setAttribute('aria-pressed', String(active));
    if (active) resize();
    else clearSignals();
  }
  toggle.onclick = () => display(canvas.hidden);

  function resize() {
    if (!canvas.clientWidth || !canvas.clientHeight) return clearSignals();
    const aspect = canvas.clientWidth / canvas.clientHeight;
    // Even a short viewport must leave room for the camera to pan.
    canvas.width = Math.round(tile * Math.min(station.width-2, (station.height-2) * aspect,
      canvas.clientWidth < 540 ? 8 : Math.max(12, 6.6 * aspect)));
    canvas.height = Math.round(canvas.width / aspect);
    scale = canvas.width / canvas.clientWidth;
    draw(frame ? progress : 1);
  }
  new ResizeObserver(resize).observe(canvas);
  if (ctx) Promise.all([
    load(new URL('./quarters.webp', import.meta.url)),
    load(new URL('./plant.webp', import.meta.url)),
    load(new URL('./parkas.webp', import.meta.url)),
    load(new URL('./stride.webp', import.meta.url)),
    load(new URL('./north.webp', import.meta.url)),
    load(new URL('./south.webp', import.meta.url)),
    load(new URL('./rest.webp', import.meta.url)),
  ]).then(([quarters, plant, coatsImage, ...walk]) => {
    poses = walk;
    floor = buildFloor(quarters, plant);
    sprites = document.createElement('canvas');
    sprites.width = coatsImage.width;
    sprites.height = coatsImage.height;
    const sprite = sprites.getContext('2d')!;
    sprite.drawImage(coatsImage,0,0);
    // Remove connected pale matte around the dark outlines, preserving white coats.
    const pixels = sprite.getImageData(0,0,sprites.width,sprites.height);
    const data = pixels.data;
    const queue = new Uint32Array(data.length/4);
    let tail = 0;
    function visit(i: number) {
      if (i < 0 || i >= data.length || !data[i+3]) return;
      if (data[i+3]! > 225 && Math.min(data[i]!,data[i+1]!,data[i+2]!) < 157) return;
      data[i+3] = 0;
      queue[tail++] = i;
    }
    for (let i=0; i<data.length; i+=4) {
      if (data[i+3]! < 125) visit(i);
    }
    for (let n=0; n<tail; n++) {
      const i = queue[n]!;
      visit(i-4); visit(i+4);
      visit(i-4*sprites.width); visit(i+4*sprites.width);
    }
    sprite.putImageData(pixels,0,0);
    toggle.hidden = false;
    display(true);
  }).catch(() => display(false));

  function draw(t: number) {
    if (!ctx || !floor || canvas.hidden) return;
    progress = t;
    const {width:w,height:h} = canvas;
    const room = station.rooms.find(r => r.id === sector);
    const moving = crew.map(actor => {
      const prior = before.find(a => a.id === actor.id);
      const dx = actor.x - (prior?.x ?? actor.x), dy = actor.y - (prior?.y ?? actor.y);
      const step = Math.abs(dx)+Math.abs(dy) === 1;
      const shift = step ? 1-t : 0;
      return {actor,x:center(actor.x-dx*shift),y:center(actor.y-dy*shift),step};
    });
    const me = moving.find(m => m.actor.isPlayer);
    const cx = room ? center((room.x1+room.x2)/2) : me?.x ?? center(player.x);
    const cy = room ? center((room.y1+room.y2)/2) : me?.y ?? center(player.y);
    const ox = Math.round(clamp(cx-w/2, floor.width-w)), oy = Math.round(clamp(cy-h/2, floor.height-h));
    ctx.save();
    ctx.translate(-ox,-oy);
    ctx.drawImage(floor,0,0);
    const { powerOn } = field.view;
    if (!powerOn) {
      ctx.fillStyle = '#030c22b5';
      ctx.fillRect(ox,oy,w,h);
    }
    // Light the floor before sight masks, traces and parkas.
    for (const r of station.rooms) {
      const x = center(r.x2), y = center(r.y1);
      const radius = tile * (powerOn ? 2 : 1.6);
      const glow = ctx.createRadialGradient(x,y,0,x,y,radius);
      glow.addColorStop(0, powerOn ? '#ffbd653e' : '#74eaff75');
      glow.addColorStop(1, powerOn ? '#ffab4200' : '#39baff00');
      ctx.fillStyle = glow;
      ctx.fillRect(x-radius,y-radius,2*radius,2*radius);
    }
    if (me) {
      ctx.save();
      ctx.clip(field.vision);
      ctx.translate(me.x,me.y);
      ctx.rotate(angle);
      ctx.globalCompositeOperation = 'lighter';
      const beam = ctx.createLinearGradient(18,0,260,0);
      beam.addColorStop(0,'#ffc351ec');
      beam.addColorStop(1,'#ffad2200');
      ctx.fillStyle = beam;
      ctx.beginPath();
      ctx.moveTo(18,-5); ctx.lineTo(260,-80); ctx.lineTo(260,80); ctx.lineTo(18,5);
      ctx.fill();
      ctx.restore();
    }
    field.draw(ctx);
    const shade = ctx.createRadialGradient(ox+w/2,oy+h/2,h*.32,ox+w/2,oy+h/2,Math.hypot(w,h)/2);
    shade.addColorStop(0,'#01091400');
    shade.addColorStop(1,stormActive ? '#a4e3ff55' : '#010914aa');
    ctx.fillStyle = shade;
    ctx.fillRect(ox,oy,w,h);
    ctx.restore();
    // A short gust on the existing turn clock. Keep it in the outer rim.
    if (stormActive) {
      ctx.save();
      ctx.fillStyle = '#d7f6ff70';
      for (let i = 0; i < 54; i++) {
        const x = (i * 137 + t * 38) % w;
        const inset = (i * 17 % 31) + t * 5;
        ctx.fillRect(x, i % 2 ? inset : h - inset - 2, 5 + i % 9, 2);
      }
      ctx.restore();
    }
    hits = moving.sort((a,b)=>a.y-b.y).map(m => {
      const a = m.actor;
      const group = crew.filter(b => b.x === a.x && b.y === a.y);
      const offset = (group.indexOf(a)-(group.length-1)/2)*Math.min(46,100/group.length);
      return { x: m.x+offset-ox, y: m.y-oy, actor: a, step: m.step };
    });
    if (signals.length && t > .55) paintSignals(ctx, signals, hits, ox, oy, scale, (t-.55)/.45);
    for (const { x, y, actor: a, step } of hits) {
      ctx.save();
      ctx.translate(x,y);
      ctx.fillStyle = '#000a';
      ctx.beginPath(); ctx.ellipse(0,33,36,10,0,0,Math.PI*2); ctx.fill();
      if (a.isPlayer) {
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#ffcb65'; ctx.stroke();
      }
      const n = coats[a.id], size = sprites.width/4;
      ctx.save();
      const heading = facing.get(a.id) ?? 0;
      const vertical = Math.abs(heading) === Math.PI/2;
      const walking = step && t < 1;
      // Reflect the return step. Side profiles alternate standing and extended poses.
      const phase = walking ? Math.floor(t * 5) : 0;
      const lift = walking ? 5 * Math.abs(Math.sin(t * Math.PI * 2)) : 0;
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
      ctx.restore();
      if (!a.isPlayer) {
        ctx.font = 'bold 21px monospace';
        ctx.textAlign = 'center';
        const label = (a.exposed ? '! ' : '')+a.name;
        const width = ctx.measureText(label).width+12;
        ctx.fillStyle = '#04101de6';
        ctx.fillRect(-width/2,39,width,26);
        ctx.fillStyle = a.exposed ? '#ff8872' : '#dcf7fc';
        ctx.fillText(label,0,59);
      }
      ctx.restore();
    }
  }
  function hit(event: MouseEvent) {
    const x = event.offsetX*canvas.width/canvas.clientWidth;
    const y = event.offsetY*canvas.height/canvas.clientHeight;
    // Keep a 44 CSS pixel target on small screens. Resolve exact sprite
    // hits first so padding never steals a tap from a neighbouring coat.
    const pad = 22 * canvas.width / canvas.clientWidth;
    let closest: Actor | undefined;
    let distance = Infinity;
    // The last sprite painted is the one visible on top.
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i]!;
      const dx = Math.abs(h.x - x), dy = y - h.y;
      if (dx < 36 && dy > -72 && dy < 65) return h.actor;
      if (dx < pad && Math.abs(dy) < Math.max(pad, 65) && dx*dx + dy*dy < distance) {
        closest = h.actor;
        distance = dx*dx + dy*dy;
      }
    }
    return closest;
  }
  canvas.onmousemove = event => {
    const actor = hit(event);
    canvas.style.cursor = actor ? 'pointer' : 'default';
    canvas.title = actor?.name ?? '';
  };
  canvas.onclick = event => {
    const actor = hit(event);
    if (actor) open(actor.id);
  };
  return {
    reset() { clearSignals(); crew = []; facing.clear(); angle = 0; },
    focus(id: string) {
      if (sector === id) return;
      sector = id;
      if (!frame) draw(1);
    },
    update(living: CrewDossier[], view: Pick<PlayerView, 'player' | 'station' | 'localTemp' | 'stationTemp'>, snapshot: Field, fresh: readonly Entry[]) {
      const pos = view.player.pos;
      field = snapshot;
      stormActive = view.station.stormActive;
      canvas.classList.toggle('frost', view.localTemp <= -15 || view.stationTemp <= -15);
      canvas.title = '';
      canvas.style.cursor = 'default';
      hits = [];
      before = crew;
      crew = living.flatMap(({id,name,pos,exposed,isPlayer}) => pos ? [{id,name,...pos,exposed,isPlayer}] : []);
      for (const actor of crew) {
        const last = before.find(other => other.id === actor.id);
        if (!last) {
          facing.delete(actor.id);
          continue;
        }
        const dx = actor.x-last.x, dy = actor.y-last.y;
        if (Math.abs(dx)+Math.abs(dy) === 1) facing.set(actor.id, Math.atan2(dy,dx));
      }
      angle = facing.get('macready') ?? 0;
      player = {...pos};
      canvas.setAttribute('aria-label', 'Orange parka / '+getRoomNameAt(pos)+' / Arrow keys to move');
      cancelAnimationFrame(frame);
      frame = 0;
      clearSignals();
      if (canvas.hidden || !canvas.clientWidth) return;
      if (fresh.length) signals = signalsFor(fresh, field, getComputedStyle(canvas).getPropertyValue('--ink').trim());
      // One expiry repaint, no idle frame loop. Reduced motion gets a static tag.
      if (signals.length) expiry = window.setTimeout(() => {
        clearSignals();
        draw(1);
      }, 1800);
      if (!before.length || isReducedMotionActive()) return draw(1);
      const start = performance.now();
      function animate(now: number) {
        const t = isReducedMotionActive() ? 1 : clamp((now-start)/285,1);
        draw(t);
        frame = t<1 ? requestAnimationFrame(animate) : 0;
      }
      animate(start);
    },
  };
}
