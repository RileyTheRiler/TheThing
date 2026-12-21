import { tileIndex } from '../sim/map';
import type { Coord, CrewStatement } from '../sim/types';
import { portrait } from './cast';
import { floor } from './diagram';
import { contact, type FieldDesk } from './field-data';
import { link, type Choice } from './sheet';
import { station } from './station';
import { pad, position, sectorName, type Sighting } from './watch';

// Two separate public readings. A room or companion mentioned in a
// statement never supplies a pin. No line between the two times.
function camera(frames: Sighting[]) {
  const people = frames.flatMap(s => [s.pos, ...s.contacts.map(c => c.pos)]);
  const bounds = (key: keyof Coord) => {
    const values = people.map(p => p[key] + .5);
    return { low: Math.min(...values), high: Math.max(...values) };
  };
  const x = bounds('x'), y = bounds('y');
  const w = Math.max(7, x.high-x.low+2, (y.high-y.low+2)*2), h = w/2;
  const left = Math.max(0, Math.min(station.width-w, (x.low+x.high-w)/2));
  const top = Math.max(0, Math.min(station.height-h, (y.low+y.high-h)/2));
  return { left, top, w, h };
}

export function sketch(sight: Sighting, other?: Sighting) {
  // Keep the frame still across nearby readings. Zoom independently
  // after a long trip so the two groups remain legible on a phone.
  const both = camera(other ? [sight, other] : [sight]);
  const { left, top, w, h } = both.w <= 11 ? both : camera([sight]);
  const board = document.createElement('div');
  board.className = 'witness-sketch';
  board.setAttribute('role', 'img');
  const plan = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  plan.setAttribute('aria-hidden', 'true');
  plan.classList.add('diagram');
  floor(plan, { player: sight.pos, contacts: [], doors: sight.doors });
  plan.setAttribute('viewBox', [left, top, w, h].join(' '));
  const grid = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  const across = Array.from({ length: station.height }, (_, i) => 'M0 ' + i + 'h' + station.width);
  const down = Array.from({ length: station.width }, (_, i) => 'M' + i + ' 0v' + station.height);
  grid.setAttribute('d', [...across, ...down].join(''));
  grid.setAttribute('class', 'tiles');
  plan.prepend(grid);
  board.append(plan);

  const marks = [{ id: 'macready' as const, name: 'You', pos: sight.pos }, ...sight.contacts];
  const text = marks.map(p => p.name + ' · ' + sectorName(p.pos) + ' ' + position(p.pos));
  board.setAttribute('aria-label', ['T' + pad(sight.turn), ...text].join('. '));
  const used = new Set<number>();
  for (const { pos } of marks) {
    const key = tileIndex(pos);
    if (used.has(key)) continue;
    used.add(key);
    const group = marks.filter(m => m.pos.x === pos.x && m.pos.y === pos.y);
    const pin = document.createElement('span');
    pin.style.left = (pos.x+.5-left)/w*100 + '%';
    pin.style.top = (pos.y+.5-top)/h*100 + '%';
    pin.style.width = 88/w + '%';
    pin.style.gridTemplateColumns = 'repeat(' + Math.ceil(Math.sqrt(group.length)) + ', 1fr)';
    if (group.some(m => m.id === 'macready')) pin.className = 'own';
    for (const person of group) {
      const face = document.createElement('i');
      face.className = 'photo';
      face.dataset.name = person.name;
      face.dataset.call = person.name.slice(0, 3).toUpperCase();
      portrait(face, person.id);
      pin.append(face);
    }
    board.append(pin);
  }
  return board;
}

export function recall(desk: FieldDesk, claim: CrewStatement, back: () => void,
    follow: (id: CrewStatement['speakerId'], restore: () => void) => Choice | undefined) {
  const { view } = desk.read();
  const then = desk.sighting(claim.aboutTurn);
  const now = desk.sighting(view.turn);
  const speaker = contact(view, claim.speakerId);
  if (!then || !now || !speaker || now.turn === then.turn) return;
  const show = (sight: Sighting, focus = false): void => {
    if (desk.read().view !== view || view.ended) return;
    const past = sight === then;
    const restore = () => show(sight);
    const names = sight.contacts.map(c => c.name);
    const seen = names.length ? 'In sight · ' + names.join(', ') : 'No crew in sight';
    const key = past ? 'then' : 'now';
    const button = (label: string, frame: Sighting) =>
      link(label, (frame === then ? 'Then' : 'Now') + ' · T' + pad(frame.turn), () => show(frame, true));
    let selected: HTMLButtonElement | undefined;
    desk.show({
      kind: 'recall', tag: speaker.name + ' · About T' + pad(claim.aboutTurn), back,
      title: sectorName(sight.pos) + ' · T' + pad(sight.turn), sub: seen,
      extra: sketch(sight, past ? now : then),
      choices: [
        button('then', then), button('now', now),
        ...sight.contacts.map(c => follow(c.id, restore)),
      ],
      tip: speaker.name + ' at T' + pad(claim.turn) + ' · ' + claim.text,
      arrange(options) {
        for (const label of ['then','now']) {
          const tab = options.querySelector<HTMLButtonElement>('[data-pick=' + label + ']')!;
          tab.setAttribute('aria-pressed', String(label === key));
          tab.setAttribute('aria-describedby', 'sheet-title sheet-sub');
          if (label === key) selected = tab;
        }
      },
    });
    if (focus) selected?.focus();
  };
  return link('recall', 'Look back', () => show(then), 'Your view · T' + pad(then.turn));
}
