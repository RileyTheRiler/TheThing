import type { PlayerView } from '../sim/perception';
import type { RoomId } from '../sim/types';
import { plot, floor } from './diagram';
import type { FieldDesk } from './field-data';
import { chart, type Walk } from './navigation';
import { codes } from './passage';
import { link, type Page } from './sheet';
import { station } from './station';
import { sectorName } from './watch';

const signs: Record<RoomId, string> = {
  infirmary: 'M8 3h6v5h5v6h-5v5H8v-5H3V8h5Z',
  mess_hall: 'M3 9h14v4q0 5-5 5H8q-5 0-5-5ZM17 10h2a2 2 0 0 1 0 4h-2M7 6V3m5 3V3',
  radio_room: 'M11 8v11m-4 0h8M7 5q-4 4 0 8m8-8q4 4 0 8M4 2q-7 7 0 14M18 2q7 7 0 14',
  storage: 'M3 5h16v13H3ZM3 8h16M6 8l10 10M16 8 6 18',
  sleeping_quarters: 'M2 5v13m18-6v6M2 15h18M2 12h18l-2-4h-8v4M5 10h2',
  rec_room: 'M4 6h14v11H4zM7 9h5v5H7zm8 1v1m0 2v1M8 2l3 4 4-4M7 18v1m8-1v1',
  lab: 'M8 3h6m-5 0v6L3 19h16L13 9V3M7 13h8',
  kennel: 'M2 11l9-8 9 8M5 9v10h12V9M9 19v-5a2 2 0 0 1 4 0v5',
  hangar: 'M2 19V8l9-4 9 4v11ZM6 19V9h10v10M6 12h10M6 15h10',
  generator: 'M12 2 4 13h6l-1 7 9-12h-7Z',
};

function symbol(room: RoomId) {
  const ns = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(ns, 'svg');
  icon.setAttribute('viewBox', '0 0 22 22');
  icon.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', signs[room]);
  icon.append(path);
  return icon;
}

// The room menu and the full plan share one scale and the same walls,
// doors and paths. No silhouettes, prior sightings or inferred occupants.
function drawBoard(menu: HTMLElement, view: PlayerView, routes: Map<RoomId, Walk>,
  initial: Walk | undefined, quick: boolean) {
  const panel = document.createElement('div');
  panel.className = 'room-board';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', quick ? 'Walk to a room' : 'Preview a room');
  panel.style.gridTemplate = 'repeat(' + station.height + ', 1fr) / repeat(' + station.width + ', 1fr)';
  const surface = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  surface.classList.add('diagram');
  surface.setAttribute('aria-hidden', 'true');
  panel.append(surface);
  function paint(route?: Walk) {
    const render = view.player.room ? floor : plot;
    render(surface, { player: view.player.pos, contacts: [], doors: view.doors, path: route?.path });
  }
  for (const r of station.rooms) {
    const route = routes.get(r.id);
    const option = menu.querySelector<HTMLButtonElement>('[data-pick="' + r.id + '"]');
    const tile = option ?? document.createElement('span');
    tile.style.gridArea = [r.y1+1, r.x1+1, r.y2+2, r.x2+2].join(' / ');
    tile.className = 'room-key';
    if (option && route) {
      const verb = quick && !route.next?.unlock ? 'Walk to ' : 'Plan route to ';
      option.title = verb + r.name + ' · ' + route.distance;
      option.setAttribute('aria-label', option.title);
      option.onpointerenter = e => { if (e.pointerType === 'mouse') paint(route); };
      option.onpointerleave = () => { if (!option.matches(':focus-visible')) paint(initial); };
      option.onfocus = () => paint(route);
      option.onblur = () => paint(initial);
    } else {
      const here = r.id === view.player.room;
      tile.classList.add(here ? 'present' : 'unavailable');
      tile.setAttribute('aria-label', r.name + (here ? ' · You are here' : ' · Route unavailable'));
    }
    const label = document.createElement('span');
    const name = document.createElement('b');
    name.textContent = r.id === 'sleeping_quarters' ? 'Quarters' : r.id === 'radio_room' ? 'Radio' : r.name;
    label.dataset.brief = codes[r.id];
    const detail = document.createElement('small');
    if (route) {
      const unit = document.createElement('span');
      unit.textContent = route.path.length === 1 ? ' step' : ' steps';
      detail.append(String(route.path.length), unit);
      if (route.next?.unlock) tile.classList.add('at-lock');
    } else detail.textContent = r.id === view.player.room ? 'You' : '—';
    label.append(name, detail);
    tile.replaceChildren(symbol(r.id), label);
    panel.append(tile);
  }
  paint(initial);
  menu.prepend(panel);
}

export function roomMenu(desk: FieldDesk, suggested: RoomId | undefined, depart: boolean): Page {
  const { read, leave } = desk;
  const { view, available, walking, walk } = read();
  const quick = walking && depart;
  const marked = walk && !walk.arrived ? walk : undefined;
  const routes = new Map<RoomId, Walk>();
  for (const room of station.rooms) {
    const route = chart(view, available, { room: room.id });
    if (route?.next) routes.set(room.id, route);
  }
  const hint = !marked && suggested ? routes.get(suggested) : undefined;
  function choose(room: RoomId, course: Walk) {
    if (read().view !== view || view.ended) return;
    if (!quick || course.next?.unlock || !read().walking) return desk.destination(room);
    desk.close();
    desk.route(course.goal, true);
  }
  return {
    kind: 'travel', tag: 'Steps from ' + sectorName(view.player.pos),
    title: quick ? 'Walk to…' : 'Plan a route',
    sub: quick ? 'Pick a room. Tap to stop.' : 'Check paths or vents for free.',
    arrange: menu => drawBoard(menu, view, routes, marked ?? hint, quick),
    choices: [
      ...Array.from(routes, ([room, course]) => link(room, course.name, () => choose(room, course),
        course.distance, course === hint ? 'primary' : undefined)),
      marked && link('cancel', 'Clear route', leave(() => desk.route())),
      walking && !marked && link('mode', quick ? 'Plan first' : 'Walk to…',
        () => desk.show(roomMenu(desk, suggested, !quick))),
      link('map', 'Full map', leave(() => desk.plan())),
    ],
  };
}
