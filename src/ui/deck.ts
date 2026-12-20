import type { CrewDossier } from '../sim/perception';
import { doorBetween, inBounds, tileIndex } from '../sim/map';
import type { Coord, CrewId } from '../sim/types';
import { buildFloor, center, drawRim, rim, station, tile } from './station';
import type { Field } from './traces';
import { stillFrames, onMotionChange, strideTime } from './motion';
import { paintLight, paintWeather } from './atmosphere';
import { paintSignals, signalsFor } from './activity';
import { nameplates, paintNames, touchCenter, type Plate } from './nameplates';
import { routeTo, arrows } from './field';
import type { Bearing } from './navigation';
import { position, type Entry, type Injury } from './watch';
import { paintCoat, positionCast, type Actor, type Sprite } from './cast';

const clamp = (v: number, max: number) => Math.max(0, Math.min(v, max));

// Use the public sight list only. A short viewport sometimes needs a
// wider shot to fit two reachable contacts at opposite ends of a room.
// Keep that shot stable when changing targets. Never zoom for a memory.
const minRows = 3.9;
function rowsFor(crew: Actor[]) {
  const me = crew.find(a => a.isPlayer);
  if (!me) return minRows;
  const nearby = crew.filter(a => a.inReach || (Math.abs(a.x-me.x) <= 1 && Math.abs(a.y-me.y) <= 1));
  // Allow space above a hood and below a parka. Widen only for
  // compact groups straddling the player, never for a distant sighting.
  const span = (group: Actor[]) => {
    const rows = group.map(a => a.y);
    return Math.max(...rows) - Math.min(...rows);
  };
  const required = Math.max(minRows, span(nearby) + 2);
  const spanAll = span(crew);
  return spanAll <= 5 && crew.some(a => a.y < me.y) && crew.some(a => a.y > me.y)
    ? Math.max(required, spanAll + 1.5) : required;
}

type Moving = ReturnType<typeof positionCast>[number];
function frameContact(moving: Moving[], me: Moving, target: string, w: number, h: number) {
  const selected = moving.find(s => s.actor.id === target);
  const focus = selected?.actor.exposed ? selected
    : moving.find(s => s.actor.exposed && s.actor.inReach) ?? selected;
  const close = moving.filter(s => Math.abs(s.cx-me.cx) <= tile && Math.abs(s.cy-me.cy) <= tile);
  const group = moving.filter(s => s.actor.inReach || close.includes(s));
  const priority = focus ? [...close, focus] : close;
  function fit(center: number, span: number, key: 'x' | 'y', head: number, foot: number) {
    // During a stride or resize a whole group may briefly span more
    // than the shot. Keep the player, neighbours and priority contact.
    for (const cast of [moving, group, priority]) {
      // The back row on a crowded tile sits higher but wears smaller
      // coats. Frame its tile centre so a whole room still fits.
      const points = cast.map(s => key === 'x' ? s.x : Math.max(s.cy, s.y));
      const low = Math.max(center+tile, Math.max(...points)+foot) - span/2;
      const high = Math.min(center-tile, Math.min(...points)-head) + span/2;
      if (low > high) continue;
      const shift = Math.min(high, Math.max(low, center));
      // Limit panning for a distant sighting. Preserve a step on the other side.
      if (cast !== moving || Math.abs(shift-center) <= tile*1.5) return shift;
    }
    return center;
  }
  return { x: fit(me.cx, w, 'x', 46, 46), y: fit(me.cy, h, 'y', 84, 48) };
}

// At a world edge the coat can overhang its own tile. Let just that
// part of the camera cross the boundary, never the pointer or a route.
function cameraOrigin(center: number, span: number, length: number, points: number[], start: number, end: number) {
  const low = Math.min(0, Math.min(...points) - tile/2 - start);
  const high = Math.max(length, Math.max(...points) + tile/2 + end) - span;
  return Math.round(Math.min(high, Math.max(low, center - span/2)));
}

// Keep synchronous decoder failures on the same fallback path as failed
// requests. The CRT must finish booting even if an image cannot be read.
async function load(url: URL) {
  const image = new Image();
  if (typeof image.decode !== 'function') {
    return new Promise<HTMLImageElement>((resolve, reject) => {
      image.onload = () => resolve(image);
      image.onerror = reject;
      image.src = url.href;
    });
  }
  image.src = url.href;
  await image.decode();
  return image;
}

// The CRT, plan and controls remain playable without the canvas renderer.
function deckContext(canvas: HTMLCanvasElement) {
  if (typeof Path2D !== 'function' || typeof ResizeObserver !== 'function') return null;
  try { return canvas.getContext('2d'); } catch { return null; }
}

type Aim = Pick<MouseEvent, 'offsetX' | 'offsetY' | 'shiftKey'>;

interface DeckControls {
  display: { overhead: boolean; setOverhead(active: boolean): void };
  open(id: CrewId): void;
  move(key: string): void;
  bump(reason: string): void;
  inspect(pos: Coord): void;
}

export function createDeck(canvas: HTMLCanvasElement, toggle: HTMLElement, controls: DeckControls) {
  const { open, move, bump, inspect } = controls;
  const ctx = deckContext(canvas);
  const panel = canvas.closest('section')!;
  const maxColumns = station.width - 2;
  let rows = minRows;
  canvas.style.setProperty('--camera-aspect', String(maxColumns / rows));
  let floor: HTMLCanvasElement | undefined;
  let sprites: HTMLCanvasElement;
  const poses: HTMLImageElement[] = [];
  const facing = new Map<CrewId, number>();
  const previousHeading = new Map<CrewId, number>();
  let crew: Actor[] = [], before: Actor[] = [];
  let player: Coord = {x:0,y:0};
  let field: Field;
  let sector = '', angle = 0;
  let reference: Coord | undefined;
  let bearing: Bearing | undefined;
  const phosphor = () => getComputedStyle(canvas).getPropertyValue('--ink').trim();
  let ink = phosphor(), target = '';
  let plates: Plate[] = [];
  let hover: CrewId | undefined;
  let mouse: Coord | undefined;
  let parked: Coord | undefined;
  let frame = 0, scale = 1, progress = 1;
  let striding = false;
  let sill: { id: string; direction: number } | undefined;
  let signals: ReturnType<typeof signalsFor> = [];
  const readout = document.getElementById('route-readout')!;
  let route: ReturnType<typeof routeTo>;
  let pressed: { route: typeof route; to: Coord; inspect: boolean } | undefined;
  let ox = 0, oy = 0, hoverFrame = 0;
  let signalStart = 0, still = false;
  let expiry = 0;
  let settling = 1, switched = false;
  function clearHover() {
    hover = undefined;
    route = undefined;
    readout.textContent = canvas.title = '';
    readout.classList.remove('blocked');
    canvas.style.cursor = 'default';
    cancelAnimationFrame(hoverFrame);
    hoverFrame = 0;
  }
  function invalidateAim() {
    pressed = undefined;
    clearHover();
    // Re-pick after the synchronous camera and layout changes. Animated
    // strides defer this until the frame with the final sprite hit areas.
    parked = mouse;
    if (parked) queueMicrotask(refreshPreview);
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
  function stop(keepMouse = false) {
    cancelAnimationFrame(frame);
    frame = 0;
    progress = settling = 1;
    clearSignals();
    if (!keepMouse) mouse = undefined;
    invalidateAim();
  }
  onMotionChange(() => {
    stop();
    draw(1);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) stop();
    else draw(1);
  });
  let hits: Sprite[] = [];
  toggle.hidden = true;
  function display(active: boolean) {
    panel.classList.toggle('explore', active);
    canvas.hidden = !active;
    toggle.textContent = active ? 'CRT map' : 'Overhead';
    toggle.setAttribute('aria-pressed', String(active));
    if (active) resize();
    else stop();
  }

  function measure() {
    const width = canvas.clientWidth, height = canvas.clientHeight;
    if (!width || !height) return false;
    const aspect = width / height;
    const columns = width < 540 ? Math.max(8, rows * aspect) : Math.max(12, 6.6 * aspect, rows * aspect);
    const w = Math.round(tile * Math.min(columns, maxColumns, (station.height-2) * aspect));
    const h = Math.round(w / aspect);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    scale = w / width;
    return true;
  }
  function resize() {
    invalidateAim();
    if (!measure()) return stop();
    draw(frame ? progress : 1);
  }
  if (ctx) Promise.all([
    load(new URL('./quarters.webp', import.meta.url)),
    load(new URL('./plant.webp', import.meta.url)),
    load(new URL('./parkas.webp', import.meta.url)),
  ]).then(([quarters, plant, coatsImage]) => {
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
    display(controls.display.overhead);
    new ResizeObserver(resize).observe(canvas);
    toggle.onclick = () => {
      display(canvas.hidden);
      controls.display.setOverhead(!canvas.hidden);
    };
    toggle.hidden = false;
    canvas.addEventListener('contextlost', () => {
      toggle.hidden = true;
      display(false);
    });
    canvas.addEventListener('contextrestored', () => { toggle.hidden = false; });
  }).catch(() => display(false));

  // Paint from the base parkas while alternate poses arrive. A slow stride
  // sheet must not hold the whole station on the CRT. Only the resting
  // sheet can change an idle frame.
  if (ctx) [
    new URL('./stride.webp', import.meta.url),
    new URL('./north.webp', import.meta.url),
    new URL('./south.webp', import.meta.url),
    new URL('./rest.webp', import.meta.url),
  ].forEach((url, i) => {
    load(url).then(image => {
      poses[i] = image;
      if (i === 3 && !canvas.hidden && !document.hidden) repaint();
    }, () => { /* paintCoat falls back to the base atlas. */ });
  });

  function draw(t: number) {
    if (!ctx || !floor || canvas.hidden) return;
    progress = t;
    const {width:w,height:h} = canvas;
    const room = station.rooms.find(r => r.id === sector);
    const moving = positionCast(crew, before, t, striding);
    const me = moving.find(m => m.actor.isPlayer);
    const focus = !reference && !room && me ? frameContact(moving, me, target, w, h) : undefined;
    const cx = reference ? center(reference.x) : room ? center((room.x1+room.x2)/2) : focus?.x ?? center(player.x);
    const cy = reference ? center(reference.y) : room ? center((room.y1+room.y2)/2) : focus?.y ?? center(player.y);
    ox = cameraOrigin(cx, w, floor.width, moving.map(s => s.cx), rim.side, rim.side);
    oy = cameraOrigin(cy, h, floor.height, moving.map(s => s.cy), rim.top, rim.bottom);
    ctx.save();
    ctx.translate(-ox,-oy);
    drawRim(ctx, ox, oy, floor.width, floor.height);
    ctx.drawImage(floor,0,0);
    const beamHeading = (t < .12 ? previousHeading.get('macready') : undefined) ?? angle;
    paintLight(ctx, field, ox, oy, floor, me, beamHeading, settling, switched);
    ctx.fillStyle = '#010916c7';
    ctx.fill(field.fog, 'evenodd');
    ctx.save();
    ctx.translate(ox, oy);
    paintWeather(ctx, field, settling);
    ctx.restore();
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
    // Make room for the passing coat, then let the leaves swing shut.
    // Sight, interaction and map readings always use the actual snapshot.
    const open = t < 1 && me?.step ? Math.min(1, t/.34, (1-t)/.33) : 0;
    field.draw(ctx, open && sill ? {
      id: sill.id, angle: sill.direction * 1.48 * open*open*(3-2*open),
    } : undefined);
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
    ctx.restore();
    hits = moving.sort((a,b) => a.y-b.y).map(m => ({ ...m, x: m.x-ox, y: m.y-oy }));
    const markers = field.tags.map(({ x, y }) => ({
      left: x-ox-17, top: y-oy-17, right: x-ox+17, bottom: y-oy+17,
    }));
    for (const { coord } of station.vents) {
      const x = center(coord.x)-ox, y = center(coord.y)-oy;
      markers.push({ left: x-30, right: x+30, top: y-18, bottom: y+18 });
    }
    const follow = focus && me && t === 1 ? { x: me.cx-ox, y: me.cy-oy } : undefined;
    plates = nameplates(ctx, hits, scale, target, markers, follow);
    if (signals.length && t > .55) {
      const age = still ? 0 : clamp((performance.now()-signalStart)/1350, 1);
      const fade = Math.min(1, (1-age)*3);
      paintSignals(ctx, signals, hits, [...plates, ...markers], ox, oy, scale, fade*(t-.55)/.45, age);
    }
    paintNames(ctx, plates, ink, hover);
    for (const sprite of hits) {
      const id = sprite.actor.id;
      const direction = (t < .12 ? previousHeading.get(id) : undefined) ?? facing.get(id) ?? 0;
      paintCoat(ctx, sprite, sprites, poses, direction, t, id === target, ink, striding);
      if (hover === id) {
        ctx.strokeStyle = '#ecffff';
        ctx.lineWidth = Math.max(scale, 2);
        const w = sprite.size*36;
        ctx.strokeRect(sprite.x-w, sprite.y-2*w, w*2, w*3);
      }
    }
    if (me && bearing && !route && t === 1) {
      // Keep the pointer off the centre of the coat and clear of the lock
      // symbols on the sills. Never illuminate remote tiles on this deck.
      const dir = bearing.dir;
      const side = me.x === me.cx ? (dir === 'E' ? 1 : -1) : Math.sign(me.x - me.cx);
      ctx.save();
      ctx.translate(me.cx-ox+side*31, me.cy-oy+(dir === 'N' ? -31 : 31));
      ctx.rotate({ E: 0, S: 1, W: 2, N: -1 }[dir] * Math.PI/2);
      ctx.beginPath();
      ctx.moveTo(-9, -12);
      ctx.lineTo(11, 0);
      ctx.lineTo(-9, 12);
      ctx.closePath();
      ctx.lineJoin = 'round';
      ctx.strokeStyle = '#02131c';
      ctx.lineWidth = 6;
      ctx.stroke();
      ctx.fillStyle = bearing.unlock ? '#ff9d6d' : '#a1ffef';
      ctx.fill();
      ctx.restore();
    }
  }
  function hit(event: Aim) {
    const x = event.offsetX*canvas.width/canvas.clientWidth;
    const y = event.offsetY*canvas.height/canvas.clientHeight;
    const name = plates.find(b => x >= b.left && x < b.right && y >= b.top && y < b.bottom);
    if (name) return name.sprite.actor;
    // Keep a 44 CSS pixel target on small screens. Resolve exact sprite
    // hits first so padding never steals a tap from a neighbouring coat.
    const touch = 'pointerType' in event && event.pointerType === 'touch';
    const pad = touch ? 22 * canvas.width / canvas.clientWidth : 0;
    let closest: Plate['sprite']['actor'] | undefined;
    let distance = Infinity;
    // The last sprite painted is the one visible on top.
    for (let i = hits.length - 1; i >= 0; i--) {
      const h = hits[i]!;
      const dx = Math.abs(h.x - x), dy = y - h.y;
      if (dx < 33*h.size && dy > -72*h.size && dy < 38*h.size) return h.actor;
      // Never pad an off-screen coat into a tappable empty floor tile.
      if (h.x+33*h.size < 0 || h.x-33*h.size >= canvas.width ||
          h.y+38*h.size < 0 || h.y-72*h.size >= canvas.height) continue;
      if (dx < pad && Math.abs(dy) < Math.max(pad, 38) && dx*dx + dy*dy < distance) {
        closest = h.actor;
        distance = dx*dx + dy*dy;
      }
    }
    // A displaced name is another route to the same crew file. Pad it
    // for touch only, resolving overlaps by the nearest label centre.
    if (touch) {
      for (const plate of plates) {
        const center = touchCenter(plate, canvas, pad);
        const dx = x - center.x, dy = y - center.y;
        if (Math.abs(dx) < pad && Math.abs(dy) < pad && dx*dx + dy*dy < distance) {
          closest = plate.sprite.actor;
          distance = dx*dx + dy*dy;
        }
      }
    }
    return closest;
  }
  function locate(event: Aim) {
    return {
      x: Math.floor((ox + event.offsetX*scale)/tile),
      y: Math.floor((oy + event.offsetY*canvas.height/canvas.clientHeight)/tile),
    };
  }
  function preview(event: Aim) {
    if (event.shiftKey) {
      const changed = hover || route;
      clearHover();
      if (changed) repaint();
      const pos = locate(event);
      if (progress === 1 && inBounds(pos) && field.lit.has(tileIndex(pos))) {
        canvas.style.cursor = 'help';
        readout.textContent = position(pos) + ' / Inspect · no turn';
      }
      return;
    }
    const actor = hit(event);
    canvas.title = actor?.name ?? '';
    if (hover !== actor?.id) {
      hover = actor?.id;
      repaint();
    }
    canvas.style.cursor = actor ? 'pointer' : 'default';
    const to = locate(event);
    if (!actor && route && route.to.x === to.x && route.to.y === to.y) {
      canvas.style.cursor = route.dir ? 'crosshair' : 'not-allowed';
      return;
    }
    const old = route;
    route = !actor && inBounds(to) && progress === 1 && matchMedia('(any-hover:hover)').matches
      ? routeTo(field, player, to) : undefined;
    if (!old && !route && !readout.textContent) return;
    readout.classList.toggle('blocked', !!route?.reason);
    if (route) {
      canvas.style.cursor = route.dir ? 'crosshair' : 'not-allowed';
      readout.textContent = position(to) + ' / ' + (route.dir
        ? route.path.length + (route.path.length === 1 ? ' step' : ' steps') + ' / Click for 1 ' + arrows[route.dir]
        : 'Blocked / ' + route.reason);
    } else readout.textContent = '';
    repaint();
  }
  function screenPoint(event: MouseEvent) {
    // MouseEvent.clientX/Y can lose a fractional pixel at a tile boundary.
    // Preserve the same canvas offset used for picking and clicking.
    const rect = canvas.getBoundingClientRect();
    return { x: rect.left+canvas.clientLeft+event.offsetX, y: rect.top+canvas.clientTop+event.offsetY };
  }
  // A stationary mouse won't send another move after a turn. Re-read
  // the point against the settled camera, never reuse the previous route.
  function refreshPreview() {
    if (!parked || progress !== 1) return;
    const { x, y } = parked;
    parked = undefined;
    if (document.hidden || canvas.hidden || document.elementFromPoint(x, y) !== canvas) {
      mouse = undefined;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    preview({
      offsetX: Math.round(x-rect.left-canvas.clientLeft),
      offsetY: Math.round(y-rect.top-canvas.clientTop),
      shiftKey: false,
    });
  }
  canvas.onpointermove = event => {
    // Compatibility mouse events after a tap must never park a route.
    mouse = event.pointerType === 'mouse' && !event.shiftKey ? screenPoint(event) : undefined;
    parked = progress < 1 ? mouse : undefined;
  };
  canvas.onmousemove = preview;
  canvas.onmouseleave = () => {
    mouse = undefined;
    invalidateAim();
    repaint();
  };
  canvas.onmousedown = event => {
    pressed = { route, to: locate(event), inspect: event.shiftKey };
  };
  canvas.onclick = event => {
    const started = pressed;
    pressed = undefined;
    const to = locate(event);
    const direct = event.pointerType === 'touch' || event.pointerType === 'pen';
    if (!direct && !started) return;
    if (started && (started.to.x !== to.x || started.to.y !== to.y)) return;
    // Either end of the gesture can request inspection. Releasing Shift
    // first must never authorize a previously previewed walk.
    const examine = started?.inspect || event.shiftKey;
    if (!examine) {
      const actor = hit(event);
      if (actor) return open(actor.id);
    }
    if (!inBounds(to)) return;
    // Direct touch never walks. Do not pick a moving background mid-stride.
    if (examine || direct) {
      if (progress === 1) inspect(to);
      return;
    }
    // A press during a stride must not accept a preview that appeared
    // after the button went down or changed while the pointer was held.
    if (!route || route !== started?.route) return;
    if (route.to.x !== to.x || route.to.y !== to.y) return;
    if (!route.dir) return bump(route.reason);
    mouse = screenPoint(event);
    move(route.dir.toLowerCase());
  };
  return {
    reset() { stop(); plates = []; crew = []; facing.clear(); angle = 0; },
    select(id: string) {
      const color = phosphor();
      if (target === id && ink === color) return;
      if (target !== id) invalidateAim();
      target = id;
      ink = color;
      if (!frame) draw(1);
    },
    focus(id: string, point?: Coord, next?: Bearing) {
      const changed = sector !== id || point !== reference;
      if (!changed && next === bearing) return;
      bearing = next;
      invalidateAim();
      sector = id;
      reference = point;
      // A camera cut has no continuous stride. Land on the new positions
      // and rebuild their hit areas now, keeping light and signal decay.
      if (changed && frame) before = [];
      if (changed || !frame) draw(frame ? progress : 1);
    },
    update(living: CrewDossier[], pos: Coord, snapshot: Field, fresh: readonly Entry[], injuries: readonly Injury[]) {
      // Only a recorded step across an unchanged closed door animates
      // the threshold. No cue for unseen travel or a change of watch.
      const crossed = crew.length && snapshot.view.turn === field.view.turn + 1
        ? doorBetween(player, pos) : null;
      sill = crossed && field.doors[crossed.id] === 'CLOSED' && snapshot.doors[crossed.id] === 'CLOSED'
        ? { id: crossed.id, direction: crossed.orientation === 'NS' ? pos.y - player.y : player.x - pos.x }
        : undefined;
      switched = !!crew.length && field.view.powerOn !== snapshot.view.powerOn;
      field = snapshot;
      // A parked pointer over a moving camera would replace the reason
      // for a walking stop with a hover path to an unrelated tile.
      striding = document.body.classList.contains('walking');
      stop(!striding);
      hits = [];
      plates = [];
      before = crew;
      previousHeading.clear();
      crew = living.flatMap(({id, name, pos, exposed, inReach, isPlayer, hp, maxHp, restrained}) =>
        pos ? [{id, name, ...pos, exposed, inReach, isPlayer, hp, maxHp, restrained}] : []);
      const required = rowsFor(crew);
      if (rows !== required) {
        rows = required;
        canvas.style.setProperty('--camera-aspect', String(maxColumns / rows));
        if (!canvas.hidden) measure();
      }
      for (const actor of crew) {
        const last = before.find(other => other.id === actor.id);
        if (!last) {
          facing.delete(actor.id);
          continue;
        }
        previousHeading.set(actor.id, facing.get(actor.id) ?? 0);
        const dx = actor.x-last.x, dy = actor.y-last.y;
        if (Math.abs(dx)+Math.abs(dy) === 1) facing.set(actor.id, Math.atan2(dy,dx));
      }
      angle = facing.get('macready') ?? 0;
      player = {...pos};
      if (document.hidden || canvas.hidden || !canvas.clientWidth) return;
      if (fresh.length || injuries.length) signals = signalsFor(fresh, field, injuries, ink);
      // Static for reduced motion. Otherwise share the short walk loop, then
      // stop repainting entirely once the signal has faded.
      still = stillFrames();
      if (!before.length || still) {
        if (signals.length) expiry = window.setTimeout(() => {
          clearSignals();
          draw(1);
        }, 1350);
        return draw(1);
      }
      signalStart = performance.now();
      let nextFrame = signalStart;
      const settleTime = switched || field.storm || field.room === 'generator' || field.room === 'radio_room' ? 760 : 380;
      function animate(now: number) {
        if (now < nextFrame) {
          frame = requestAnimationFrame(animate);
          return;
        }
        const elapsed = now-signalStart;
        const t = clamp(elapsed / (striding ? strideTime : 285), 1);
        settling = clamp(elapsed/settleTime, 1);
        if (elapsed >= 1350) clearSignals();
        draw(t);
        // Limit the high-resolution deck to 30 fps in motion and 12 fps for
        // residual light and signal decay. No animation loop while idle.
        nextFrame = now + (t < 1 ? 32 : 80);
        frame = settling<1 || signals.length ? requestAnimationFrame(animate) : 0;
        refreshPreview();
      }
      animate(signalStart);
    },
  };
}
