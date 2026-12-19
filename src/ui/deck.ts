import type { CrewDossier } from '../sim/perception';
import { MAP_WIDTH, MAP_HEIGHT, ROOMS, VENTS, getRoomNameAt } from '../sim/map';
import type { Coord, CrewId, RoomId } from '../sim/types';

const rooms: Record<RoomId, number> = {
  infirmary: 0, mess_hall: 1, radio_room: 2, storage: 3, sleeping_quarters: 4,
  rec_room: 5, lab: 6, kennel: 7, hangar: 8, generator: 9,
};
export const coats: Record<CrewId, number> = {
  macready: 0, childs: 1, blair: 2, copper: 3, palmer: 4, fuchs: 5, garry: 6, norris: 7,
};
const tile = 96;
const center = (v: number) => (v + .5) * tile;
const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));
type Actor = Coord & Pick<CrewDossier, 'name' | 'id' | 'exposed' | 'isPlayer'>;

function load(url: URL) {
  const image = new Image();
  image.src = url.href;
  return image.decode().then(() => image);
}

// Cache the station once. The engine owns every room boundary and vent position.
function buildFloor(quarters: HTMLImageElement, plant: HTMLImageElement) {
  const floor = document.createElement('canvas');
  floor.width = MAP_WIDTH * tile;
  floor.height = MAP_HEIGHT * tile;
  const ctx = floor.getContext('2d')!;
  for (let y = 0; y < floor.height; y += 4 * tile) {
    for (let x = 0; x < floor.width; x += 4 * tile) {
      ctx.drawImage(plant, 1040, 528, 480, 480, x, y, tile * 4, tile * 4);
    }
  }
  for (const room of ROOMS) {
    const index = rooms[room.id];
    const x = room.x1 * tile, y = room.y1 * tile;
    const w = (room.x2 - room.x1 + 1) * tile, h = (room.y2 - room.y1 + 1) * tile;
    ctx.drawImage(index < 6 ? quarters : plant, index % 3 * 512,
      Math.floor(index % 6 / 3) * 512, 512, 512, x, y, w, h);
    // Painted threshold at the south edge.
    ctx.fillStyle = '#091523';
    ctx.fillRect(x + w/2 - 56, y+h-12, 112, 12);
    ctx.fillStyle = '#de963b';
    for (let i = -48; i < 48; i += 16) {
      ctx.beginPath();
      ctx.moveTo(x+w/2+i, y+h);
      ctx.lineTo(x+w/2+i+9, y+h-11);
      ctx.lineWidth = 6;
      ctx.strokeStyle = ctx.fillStyle;
      ctx.stroke();
    }
  }
  for (const { coord } of VENTS) {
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

export function createDeck(canvas: HTMLCanvasElement, toggle: HTMLElement, open: (id: CrewId) => void) {
  const ctx = canvas.getContext('2d');
  const panel = canvas.closest('section')!;
  let floor: HTMLCanvasElement | undefined;
  let sprites: HTMLCanvasElement;
  let poses: HTMLImageElement[] = [];
  const facing = new Map<CrewId, number>();
  let crew: Actor[] = [], before: Actor[] = [];
  let player: Coord = {x:0,y:0};
  let power = true, sector = '', angle = 0;
  let frame = 0;
  let hits: (Coord & { actor: Actor })[] = [];
  toggle.hidden = true;
  function display(active: boolean) {
    panel.classList.toggle('explore', active);
    canvas.hidden = !active;
    toggle.textContent = active ? 'CRT map' : 'Overhead';
    toggle.setAttribute('aria-pressed', String(active));
    if (active) resize();
  }
  toggle.onclick = () => display(canvas.hidden);

  function resize() {
    if (!canvas.clientWidth) return;
    const aspect = canvas.clientWidth / canvas.clientHeight;
    canvas.width = Math.round(tile * Math.min(MAP_WIDTH, MAP_HEIGHT * aspect,
      canvas.clientWidth < 540 ? 8 : Math.max(12, 6.6 * aspect)));
    canvas.height = Math.round(canvas.width / aspect);
    draw(1);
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
    const {width:w,height:h} = canvas;
    const room = ROOMS.find(r => r.id === sector);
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
    if (!power) {
      ctx.fillStyle = '#03071bc4';
      ctx.fillRect(ox,oy,w,h);
      for (const r of ROOMS) {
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
    const shade = ctx.createRadialGradient(ox+w/2,oy+h/2,h*.32,ox+w/2,oy+h/2,Math.hypot(w,h)/2);
    shade.addColorStop(0,'#01091400');
    shade.addColorStop(1,document.body.classList.contains('blizzard') ? '#a4e3ff9c' : '#010914aa');
    ctx.fillStyle = shade;
    ctx.fillRect(ox,oy,w,h);
    hits = [];
    for (const m of moving.sort((a,b)=>a.y-b.y)) {
      const a = m.actor;
      const group = crew.filter(b => b.x === a.x && b.y === a.y);
      const offset = (group.indexOf(a)-(group.length-1)/2)*Math.min(46,100/group.length);
      const x = m.x+offset, y = m.y;
      hits.push({x:x-ox,y:y-oy,actor:a});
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
      const walking = m.step && t < 1;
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
    ctx.restore();
  }
  function hit(event: MouseEvent) {
    const x = event.offsetX*canvas.width/canvas.clientWidth;
    const y = event.offsetY*canvas.height/canvas.clientHeight;
    // The last sprite painted is the one visible on top.
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i]!;
      if (Math.abs(h.x - x) < 36 && y > h.y - 72 && y < h.y + 65) return h.actor;
    }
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
    reset() { crew = []; facing.clear(); angle = 0; },
    focus(id: string) {
      sector = id;
      if (!frame) draw(1);
    },
    update(living: CrewDossier[], pos: Coord, online: boolean) {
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
      power = online;
      canvas.setAttribute('aria-label', 'Orange parka / '+getRoomNameAt(pos)+' / Arrow keys to move');
      cancelAnimationFrame(frame);
      frame = 0;
      if (!before.length || canvas.hidden || document.body.classList.contains('plain') ||
          matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const start = performance.now();
      function animate(now: number) {
        const t = clamp((now-start)/285,1);
        draw(t);
        frame = t<1 ? requestAnimationFrame(animate) : 0;
      }
      animate(start);
    },
  };
}
