import type { CrewDossier } from '../sim/perception';
import { getRoomNameAt } from '../sim/map';
import type { Coord, CrewId } from '../sim/types';
import { buildFloor, center, station, tile } from './station';
import type { Field } from './traces';
import { paintSignals, signalsFor } from './activity';
import { nameplates, paintNames, type Plate } from './nameplates';
import { routeTo, arrows } from './field';
import { position, type Entry } from './watch';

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

export function createDeck(canvas: HTMLCanvasElement, toggle: HTMLElement, open: (id: CrewId) => void,
  move: (key: string) => void, bump: (reason: string) => void) {
  const ctx = canvas.getContext('2d');
  const panel = canvas.closest('section')!;
  let floor: HTMLCanvasElement | undefined;
  let sprites: HTMLCanvasElement;
  let poses: HTMLImageElement[] = [];
  const facing = new Map<CrewId, number>();
  let crew: Actor[] = [], before: Actor[] = [];
  let player: Coord = {x:0,y:0};
  let field: Field;
  let sector = '', angle = 0;
  let reference: Coord | undefined;
  const phosphor = () => getComputedStyle(canvas).getPropertyValue('--ink').trim();
  let ink = phosphor(), target = '';
  let plates: Plate[] = [];
  let frame = 0, scale = 1, progress = 1;
  let signals: ReturnType<typeof signalsFor> = [];
  const readout = document.getElementById('route-readout')!;
  let route: ReturnType<typeof routeTo>;
  let ox = 0, oy = 0, hoverFrame = 0;
  let signalStart = 0, still = false;
  let expiry = 0;
  function clearHover() {
    route = undefined;
    readout.textContent = canvas.title = '';
    canvas.style.cursor = 'default';
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
  }
  function repaint() {
    if (frame || hoverFrame) return;
    hoverFrame = requestAnimationFrame(() => {
      hoverFrame = 0;
      draw(1);
    });
  }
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
    clearHover();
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
    const cx = reference ? center(reference.x) : room ? center((room.x1+room.x2)/2) : me?.x ?? center(player.x);
    const cy = reference ? center(reference.y) : room ? center((room.y1+room.y2)/2) : me?.y ?? center(player.y);
    ox = Math.round(clamp(cx-w/2, floor.width-w));
    oy = Math.round(clamp(cy-h/2, floor.height-h));
    ctx.save();
    ctx.translate(-ox,-oy);
    ctx.drawImage(floor,0,0);
    if (!field.view.powerOn) {
      ctx.fillStyle = '#03071bc4';
      ctx.fillRect(ox,oy,w,h);
      for (const r of station.rooms) {
        const x = center(r.x2), y = center(r.y1);
        const glow = ctx.createRadialGradient(x,y,0,x,y,180);
        glow.addColorStop(0,'#ff3016ad');
        glow.addColorStop(1,'#ff000000');
        ctx.fillStyle = glow;
        ctx.fillRect(x-180,y-180,360,360);
      }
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
    if (route?.dir) {
      ctx.save();
      ctx.strokeStyle = ink;
      ctx.lineWidth = Math.max(4, 4*scale);
      ctx.lineCap = 'round';
      ctx.setLineDash([1, 15]);
      ctx.beginPath();
      ctx.moveTo(center(player.x), center(player.y));
      for (const step of route.path) ctx.lineTo(center(step.x), center(step.y));
      ctx.stroke();
      ctx.restore();
    }
    field.draw(ctx);
    if (reference) {
      // A record marks a tile. Only the live sight list can place a coat.
      ctx.save();
      ctx.strokeStyle = '#a1ffef';
      ctx.lineWidth = 2 * Math.max(1, scale);
      ctx.setLineDash([12, 6]);
      ctx.strokeRect(reference.x*tile+3, reference.y*tile+3, tile-6, tile-6);
      ctx.restore();
    }
    if (route) {
      ctx.save();
      ctx.translate(center(route.to.x), center(route.to.y));
      ctx.strokeStyle = route.dir ? ink : '#ff9474';
      ctx.lineWidth = Math.max(3, 2*scale);
      ctx.beginPath();
      for (let i=0; i<4; i++) {
        ctx.moveTo(18, 34); ctx.lineTo(34, 34); ctx.lineTo(34, 18);
        ctx.rotate(Math.PI/2);
      }
      if (!route.dir) {
        ctx.moveTo(-9,-9); ctx.lineTo(9,9); ctx.moveTo(-9,9); ctx.lineTo(9,-9);
      }
      ctx.stroke();
      ctx.restore();
    }
    const shade = ctx.createRadialGradient(ox+w/2,oy+h/2,h*.32,ox+w/2,oy+h/2,Math.hypot(w,h)/2);
    shade.addColorStop(0,'#01091400');
    shade.addColorStop(1,document.body.classList.contains('blizzard') ? '#a4e3ff9c' : '#010914aa');
    ctx.fillStyle = shade;
    ctx.fillRect(ox,oy,w,h);
    ctx.restore();
    hits = moving.sort((a,b)=>a.y-b.y).map(m => {
      const a = m.actor;
      const group = crew.filter(b => b.x === a.x && b.y === a.y);
      const offset = (group.indexOf(a)-(group.length-1)/2)*Math.min(46,100/group.length);
      return { x: m.x+offset-ox, y: m.y-oy, actor: a, step: m.step };
    });
    const markers = field.tags.map(({ x, y }) => ({
      left: x-ox-17, top: y-oy-17, right: x-ox+17, bottom: y-oy+17,
    }));
    plates = nameplates(ctx, hits, scale, target, markers);
    if (signals.length && t > .55) {
      const age = still ? 0 : clamp((performance.now()-signalStart)/1350, 1);
      const fade = Math.min(1, (1-age)*3);
      paintSignals(ctx, signals, hits, [...plates, ...markers], ox, oy, scale, fade*(t-.55)/.45, age);
    }
    paintNames(ctx, plates, ink);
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
    }
  }
  function hit(event: MouseEvent) {
    const x = event.offsetX*canvas.width/canvas.clientWidth;
    const y = event.offsetY*canvas.height/canvas.clientHeight;
    const name = plates.find(b => x >= b.left && x < b.right && y >= b.top && y < b.bottom);
    if (name) return name.sprite.actor;
    // Keep a 44 CSS pixel target on small screens. Resolve exact sprite
    // hits first so padding never steals a tap from a neighbouring coat.
    const pad = 22 * canvas.width / canvas.clientWidth;
    let closest: Plate['sprite']['actor'] | undefined;
    let distance = Infinity;
    // The last sprite painted is the one visible on top.
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i]!;
      const dx = Math.abs(h.x - x), dy = y - h.y;
      if (dx < 36 && dy > -72 && dy < 38) return h.actor;
      if (dx < pad && Math.abs(dy) < Math.max(pad, 38) && dx*dx + dy*dy < distance) {
        closest = h.actor;
        distance = dx*dx + dy*dy;
      }
    }
    // A displaced name is another route to the same crew file. Pad it
    // for touch only, resolving overlaps by the nearest label centre.
    if ('pointerType' in event && event.pointerType === 'touch') {
      for (const plate of plates) {
        const dx = x - (plate.left + plate.right)/2, dy = y - (plate.top + plate.bottom)/2;
        if (Math.abs(dx) < pad && Math.abs(dy) < pad && dx*dx + dy*dy < distance) {
          closest = plate.sprite.actor;
          distance = dx*dx + dy*dy;
        }
      }
    }
    return closest;
  }
  function locate(event: MouseEvent) {
    return {
      x: Math.floor((ox + event.offsetX*scale)/tile),
      y: Math.floor((oy + event.offsetY*canvas.height/canvas.clientHeight)/tile),
    };
  }
  canvas.onmousemove = event => {
    const actor = hit(event);
    canvas.title = actor?.name ?? '';
    canvas.style.cursor = actor ? 'pointer' : 'default';
    const to = locate(event);
    if (!actor && route && route.to.x === to.x && route.to.y === to.y) {
      canvas.style.cursor = route.dir ? 'crosshair' : 'not-allowed';
      return;
    }
    const old = route;
    route = !actor && progress === 1 && matchMedia('(any-hover:hover)').matches
      ? routeTo(field, player, to) : undefined;
    if (!old && !route) return;
    readout.classList.toggle('blocked', !!route?.reason);
    if (route) {
      canvas.style.cursor = route.dir ? 'crosshair' : 'not-allowed';
      readout.textContent = position(to) + ' / ' + (route.dir
        ? route.path.length + (route.path.length === 1 ? ' step' : ' steps') + ' / Click for 1 ' + arrows[route.dir]
        : 'Blocked / ' + route.reason);
    } else readout.textContent = '';
    repaint();
  };
  canvas.onmouseleave = () => {
    clearHover();
    repaint();
  };
  canvas.onclick = event => {
    const actor = hit(event);
    if (actor) return open(actor.id);
    // Only a displayed preview can spend a turn. Touch taps still inspect crew.
    if (!route || event.pointerType === 'touch') return;
    const to = locate(event);
    if (route.to.x !== to.x || route.to.y !== to.y) return;
    if (route.dir) move(route.dir.toLowerCase());
    else bump(route.reason);
  };
  return {
    // The unoccupied station artwork is shared with the closed-watch plot.
    get floor() { return floor; },
    reset() { clearSignals(); plates = []; crew = []; facing.clear(); angle = 0; },
    select(id: string) {
      const color = phosphor();
      if (target === id && ink === color) return;
      target = id;
      ink = color;
      if (!frame) draw(1);
    },
    focus(id: string, point?: Coord) {
      if (sector === id && point === reference) return;
      clearHover();
      sector = id;
      reference = point;
      if (!frame) draw(1);
    },
    update(living: CrewDossier[], pos: Coord, snapshot: Field, fresh: readonly Entry[]) {
      field = snapshot;
      clearHover();
      hits = [];
      plates = [];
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
      if (fresh.length) signals = signalsFor(fresh, field, ink);
      // Static for reduced motion. Otherwise share the short walk loop, then
      // stop repainting entirely once the signal has faded.
      still = document.body.classList.contains('plain') || matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!before.length || still) {
        if (signals.length) expiry = window.setTimeout(() => {
          clearSignals();
          draw(1);
        }, 1350);
        return draw(1);
      }
      signalStart = performance.now();
      function animate(now: number) {
        const elapsed = now-signalStart;
        const t = clamp(elapsed/285,1);
        if (elapsed >= 1350) clearSignals();
        draw(t);
        frame = t<1 || signals.length ? requestAnimationFrame(animate) : 0;
      }
      animate(signalStart);
    },
  };
}
