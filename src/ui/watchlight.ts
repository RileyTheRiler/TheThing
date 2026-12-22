import type { Coord } from '../sim/types';
import { tileIndex } from '../sim/map';
import { benchLayout } from './atmosphere';
import { type Camera } from './camera';
import { banks, tile } from './station';
import type { Field } from './traces';
import { stillFrames } from './motion';

function element<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number>) {
  const part = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (const [k,v] of Object.entries(attrs)) part.setAttribute(k, String(v));
  return part;
}

// Keep idle animation off the large map canvas. Only fixtures in current
// sight and dust inside the torch cone move. No worker, timer or game input.
export function createWatchLight() {
  const layer = document.querySelector<SVGSVGElement>('#field-air')!;
  const beam = element('g', {});
  let last: Field | undefined;
  let frame = '';
  for (let n = 0; n < 13; n++) {
    const x = 68 + (n*43)%182;
    const y = Math.round(x*.16*Math.cos(n*4));
    const mote = element('rect', { x, y, width: 3, height: 2, fill: '#fffccd', class: 'mote' });
    mote.style.animationDelay = -(n*1.1) + 's';
    mote.style.animationDuration = 2.9 + (n%6)*.52 + 's';
    beam.append(mote);
  }

  function clear() {
    if (!last) return;
    layer.replaceChildren();
    last = undefined;
    frame = '';
  }

  function lamps(field: Field, camera: Camera) {
    const crop = element('clipPath', { id: 'field-aperture' });
    const lit = field.view.visibleTiles.map(p => 'M' + (p.x*tile) + ' ' + (p.y*tile) + 'h' + tile + 'v' + tile + 'h-' + tile + 'Z');
    crop.append(element('path', { d: lit.join('') }));
    const lights = element('g', { 'clip-path': 'url(#field-aperture)' });
    function visible(x: number, y: number) {
      return x > camera.x - tile && x < camera.x+camera.width+tile &&
        y > camera.y - tile && y < camera.y+camera.height+tile &&
        field.lit.has(tileIndex({ x: Math.floor(x/tile), y: Math.floor(y/tile) }));
    }
    function lamp(cx: number, cy: number, fill: string, r: number) {
      if (!visible(cx, cy)) return;
      const glow = element('g', { class: 'filament' });
      for (let i = 1; i <= 5; i++) {
        glow.append(element('circle', { cx, cy, r: i*r/5, fill, opacity: .21/i }));
      }
      lights.append(glow);
    }
    for (const bank of banks) {
      const { start, end, room } = bank;
      const { x, y, lamp: [lx, ly, color], panes } = benchLayout(bank);
      if (field.view.powerOn) {
        if (lx >= start && lx < end) lamp(x(lx), y(ly), color, 48);
        if (room.id === 'rec_room' && end === 512 && visible(x(340), y(100))) {
          lights.append(element('rect', { x: x(321), y: y(97), width: x(360)-x(321), height: 2,
            fill: '#bcfaff', class: 'sweep' }));
          lamp(x(455), y(130), '#ff881f', 60);
        }
        if (room.id === 'radio_room' && field.radio === 'ONLINE') lamp(x(284), y(108), '#a8ffcb', 33);
      } else if (end === 512) lamp(bank.left+bank.width-26, bank.top+tile-14, '#ff472e', 60);
      for (const [u,v,w,h] of panes ?? []) {
        if (u >= end || u+w <= start) continue;
        const left = x(Math.max(start,u)), top = y(v);
        const width = x(Math.min(end,u+w))-left, height = y(v+h)-top;
        if (!visible(left+width/2, top+height/2)) continue;
        const window = element('svg', { x: left, y: top, width, height, overflow: 'hidden' });
        const snow = element('g', { class: field.storm ? 'whiteout' : 'flurry', fill: '#eeffff' });
        // Repeat the pane texture at equal intervals. The sweep wraps
        // inside the glass without crossing a sill or marking a floor tile.
        for (let i = 0; i < (field.storm ? 20 : 6); i++) {
          const px = (i*37) % width, py = (i*11) % height;
          for (const dx of [-width, 0]) snow.append(element('rect', {
            x: px+dx, y: py, width: field.storm ? 8+i%6 : 3+i%3, height: 2,
          }));
        }
        snow.style.setProperty('--across', width + 'px');
        window.append(snow);
        lights.append(window);
      }
    }
    lights.append(beam);
    layer.replaceChildren(crop, lights);
  }

  function settle(field: Field, camera: Camera, me: Coord | undefined, angle: number) {
    if (!me || field.ended || document.hidden || stillFrames() || !document.body.classList.contains('in-field')) return clear();
    const box = [camera.x, camera.y, camera.width, camera.height].join(' ');
    if (last !== field || box !== frame) {
      frame = box;
      layer.setAttribute('viewBox', frame);
      lamps(field, camera);
      last = field;
    }
    beam.setAttribute('transform', 'translate(' + me.x + ' ' + (me.y-20) + ') rotate(' + angle*180/Math.PI + ')');
  }
  return { settle, clear };
}
