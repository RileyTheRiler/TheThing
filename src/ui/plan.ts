import { getDoorActions, type EnvironmentView } from '../sim/environment';
import { directionToward, getRoomIdAt, getRoomNameAt } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Coord, RoomId, VentNode } from '../sim/types';
import { plot } from './diagram';
import { chart, sectorOf, type Goal, type Walk } from './navigation';
import type { ActionOption } from '../sim/gameloop';
import { locationRecord } from './dossier';
import { arrows, traceDate, type MapReference } from './field';
import { station } from './station';
import { codes } from './passage';
import { pad, position } from './watch';

interface Snapshot {
  view: PlayerView;
  visible: EnvironmentView['visibleTiles'];
  traceSightings: ReadonlyMap<number, number>;
  exits: VentNode[];
  selectedExit: string;
  available: ActionOption[];
  walk?: Walk;
  walking: boolean;
}
function diagram({ view, visible, exits }: Snapshot) {
  const contacts: Coord[] = [], past: Coord[] = [];
  for (const m of view.crew) {
    if (m.isPlayer || !m.alive) continue;
    if (m.inSight && m.pos) contacts.push(m.pos);
    else if (m.lastSeen) past.push(m.lastSeen.pos);
  }
  const nearby = new Set(getDoorActions(view).map(item => item.action.doorId));
  return { player: view.player.pos, contacts, past, traces: view.evidence, visible,
    visits: view.roomVisits, doors: view.doors, nearby, exits: exits.map(v => v.coord) };
}

interface PlanControls {
  locate: (point: MapReference) => void;
  inspectRoom: (id: RoomId) => void;
  setRoute: (goal?: Goal, depart?: boolean) => void;
  selectExit: (id: string) => void;
  setWalking: (on: boolean) => void;
}

export function createPlan(current: () => Snapshot, { locate, inspectRoom, setRoute, selectExit, setWalking }: PlanControls) {
  const panel = document.querySelector<HTMLDialogElement>('#station-plan')!;
  const get = <T extends HTMLElement = HTMLElement>(id: string) => panel.querySelector<T>('#' + id)!;
  const zone = get<HTMLSelectElement>('plan-zone');
  const content = get('plan-contents');
  const pin = get('plan-pin');
  const roomButtons = new Map<RoomId, HTMLButtonElement>();
  const inset = document.querySelector<HTMLButtonElement>('#plan-inset')!;
  const board = panel.querySelector('svg')!;
  const small = inset.querySelector('svg')!;
  inset.append(panel.querySelector('.plan-key')!.cloneNode(true));
  const locateRoom = get<HTMLButtonElement>('plan-locate');
  const set = get<HTMLButtonElement>('plan-set');
  const route = get('plan-course');
  const alternate = get<HTMLButtonElement>('plan-compare');
  const depart = get<HTMLButtonElement>('plan-walk');
  const walking = get<HTMLInputElement>('plan-walking');
  let pinned = false;
  const overview = document.getElementById('overview')!;

  // Real button hit areas coincide with the room outlines, leaving the
  // corridor gaps inert. The select is the equivalent keyboard control.
  for (const r of station.rooms) {
    zone.add(new Option(r.name, r.id));
    const button = document.createElement('button');
    const name = document.createElement('span');
    name.textContent = codes[r.id];
    button.append(name);
    button.dataset.sector = r.id;
    button.style.gridArea = [r.y1+1, r.x1+1, r.y2+2, r.x2+2].join(' / ');
    button.onclick = () => select(r.id);
    get('plan-rooms').append(button);
    roomButtons.set(r.id, button);
  }
  get('plan-rooms').style.gridTemplate = 'repeat(' + station.height + ', 1fr) / repeat(' + station.width + ', 1fr)';
  zone.add(new Option('Corridors', ''));
  const selected = () => (zone.value || null) as RoomId | null;

  function select(room: RoomId | null, byVent?: boolean) {
    const data = current();
    const { view, exits, available, walk } = data;
    const marked = walk && !walk.arrived && sectorOf(walk.goal) === room ? walk : undefined;
    const foot = marked && !marked.duct ? marked : room && chart(view, available, { room });
    // Never exchange a particular tile or a dated sighting for a room.
    const via = room && foot && !foot.arrived && 'room' in foot.goal
      ? (marked?.duct ? marked : chart(view, available, { room, viaVent: true })) : undefined;
    const course = (byVent ?? !!marked?.duct) && via ? via : foot;
    const preview = course && !course.arrived ? course : undefined;
    const active = preview === marked;
    route.hidden = !preview;
    const frame = diagram(data);
    plot(board, { ...frame, path: preview?.path, duct: preview?.duct?.points });
    set.onclick = depart.onclick = alternate.onclick = null;
    alternate.hidden = !via;
    depart.hidden = !data.walking || !preview || !!preview.duct?.exit;
    depart.disabled = !preview?.next || !!preview.next.unlock;
    // Mirror Station without closing the chart. Changing this setting can
    // neither replace the active route nor start a walk.
    walking.checked = data.walking;
    walking.onchange = () => {
      setWalking(walking.checked);
      select(room, !!course?.duct);
    };
    get('plan-cost').textContent = depart.hidden || depart.disabled ? 'Planning · no turn' : '1 turn per step';
    if (preview) {
      const door = preview.doors[0];
      const { duct, goal } = preview;
      const exit = duct?.exit;
      const distance = (course: Walk) => [course.path.length ? course.distance : '', course.duct?.distance]
        .filter(Boolean).join(' + ');
      const heading = (duct ? 'Vent' : active ? 'Route' : 'On foot') + ' · ' + distance(preview);
      const info = duct ? (exit ? 'Exit ' + position(exit.coord) : 'Grate ' + position(duct.entrance.coord)) + ' · Snags possible'
        : 'pos' in goal ? 'Fixed tile ' + position(goal.pos)
          : door ? 'Via ' + door.name.replace(/ door$/, '') + ' · ' + view.doors[door.id]
            : 'Entry ' + position(preview.path[preview.path.length - 1]!);
      get('plan-range').textContent = heading;
      get('plan-via').textContent = info;
      if (foot && via) {
        alternate.textContent = (duct ? 'On foot ↗\n' + distance(foot) : 'Via vent ↗\n' + distance(via));
        alternate.onclick = () => select(room, !duct);
      }
      set.textContent = active ? 'Clear route' : exit ? 'Set exit ' + position(exit.coord) : duct ? 'Mark vent' : 'Set route';
      depart.textContent = duct ? 'Walk to vent' : 'Walk';
      depart.onclick = () => {
        panel.close();
        setRoute(goal, true);
      };
      set.onclick = () => {
        panel.close();
        setRoute(active ? undefined : goal);
        if (!active && exit) selectExit(exit.id);
      };
    }
    zone.value = room ?? '';
    const local = view.player.room === room;
    const visited = room && view.roomVisits[room];
    const status = local ? 'Your sector · ' + position(view.player.pos)
      : !room ? 'Station corridors' : visited == null ? 'Unvisited' : 'Last visit T' + pad(visited);
    get('plan-status').textContent = zone.selectedOptions[0]!.text + ' / ' + status;
    locateRoom.disabled = !room;
    // Keep room codes clear of the route endpoint and public contacts.
    const points = [frame.player, ...frame.contacts, ...frame.past, ...frame.traces, ...frame.exits, ...(preview?.path ?? []), ...(preview?.duct?.points ?? [])];
    for (const r of station.rooms) {
      const button = roomButtons.get(r.id)!;
      button.setAttribute('aria-pressed', String(r.id === room));
      button.classList.toggle('label-low', points.some(p => getRoomIdAt(p) === r.id && p.y === r.y1));
    }
    content.replaceChildren();
    get('plan-report').scrollTop = 0;
    function block(title: string) {
      const head = document.createElement('h3');
      head.textContent = title;
      content.append(head);
    }
    function mark(label: string, detail: string, pos: Coord, note: string) {
      const button = document.createElement('button');
      const name = document.createElement('b');
      const fix = document.createElement('span');
      name.textContent = label;
      fix.textContent = detail + ' · ' + position(pos);
      button.title = 'Show on map · no turn';
      button.setAttribute('aria-label', 'Map ' + label + ' / ' + fix.textContent);
      button.append(name, fix);
      button.onclick = () => {
        panel.close();
        locate({ pos, label: note });
      };
      content.append(button);
      return button;
    }
    function linkedExit(exit: VentNode) {
      const { id, coord } = exit;
      const name = getRoomNameAt(coord);
      const pair = document.createElement('div');
      pair.className = 'exit-choice';
      const map = mark(name, 'Vent', coord, 'Vent exit');
      map.className = 'vent-key';
      const choose = document.createElement('button');
      choose.dataset.exit = id;
      choose.setAttribute('aria-label', 'Set vent exit · ' + name + ' / ' + position(coord) + ' · no turn');
      choose.setAttribute('aria-pressed', String(id === data.selectedExit));
      choose.textContent = id === data.selectedExit ? 'Selected' : 'Set exit';
      choose.onclick = () => {
        panel.close();
        selectExit(id);
      };
      pair.append(map, choose);
      content.append(pair);
    }
    const inside = (p: Coord) => getRoomIdAt(p) === room;
    const nearby = new Set(getDoorActions(view).map(item => item.action.doorId));
    function listDoors(close: boolean) {
      const doors = station.doors.filter(door => door.rooms.includes(room) &&
        (local && nearby.has(door.id)) === close);
      if (!doors.length) return;
      block(close ? 'Within reach' : 'Door board');
      for (const door of doors) {
        const state = view.doors[door.id]!;
        const pos = inside(door.a) ? door.a : door.b;
        const dir = close && (directionToward(view.player.pos, door.a) ?? directionToward(view.player.pos, door.b));
        const row = mark((dir ? arrows[dir] + ' ' : '') + door.name.replace(/ door$/, ''),
          state, pos, door.name + ' · ' + state);
        row.dataset.hatch = door.id;
        row.dataset.state = state;
      }
    }
    const { readings } = view.station;
    const equipment = room === 'generator' ? ['Fuel', readings.fuel] as const
      : room === 'storage' ? ['Drums', readings.fuelDrums] as const
      : room === 'radio_room' ? ['Radio', readings.radio] as const : undefined;
    if (equipment) {
      const [name, reading] = equipment;
      const item = document.createElement('p');
      item.className = 'plan-reading';
      const caption = document.createElement('b');
      caption.textContent = name;
      item.append(caption, reading ? reading.value + ' · T' + pad(reading.turn) : 'No reading on file');
      content.append(item);
    }
    listDoors(true);
    const linked = local ? exits : exits.filter(v => inside(v.coord));
    if (linked.length) {
      block('Your vent · connected exits');
      linked.forEach(linkedExit);
    }
    block('Contacts');
    let count = 0;
    for (const person of view.crew) {
      const fix = locationRecord(view, person);
      if (person.isPlayer || !fix || !inside(fix.pos)) continue;
      const name = person.name + ' · ' + fix.label;
      const row = mark(person.name, fix.label, fix.pos, name);
      row.dataset.sighting = !person.alive ? 'death' : person.inSight ? 'visible' : 'last';
      count++;
    }
    if (!count) {
      const empty = document.createElement('p');
      empty.textContent = 'No contacts on file here.';
      content.append(empty);
    }
    const clues = view.evidence.filter(inside);
    if (clues.length) {
      block('Known traces');
      for (const c of clues) {
        const kind = c.kind.replaceAll('_', ' ');
        const date = traceDate(c, data.traceSightings);
        const name = c.visibleNow ? kind + ' ' + date : kind;
        const status = c.visibleNow ? 'In sight' : date || 'Recorded';
        const label = c.visibleNow ? name : kind + ' · ' + status;
        mark(name, status, c, label).className = 'trace-key';
      }
    }
    listDoors(false);
    for (const v of station.vents.filter(v => inside(v.coord) && !linked.some(e => e.id === v.id))) {
      mark('Vent', getRoomNameAt(v.coord), v.coord, 'Vent').className = 'vent-key';
    }
  }

  function show(room?: RoomId) {
    const data = current();
    const { view } = data;
    get('plan-time').textContent = 'T' + pad(view.turn) + ' / ' + getRoomNameAt(view.player.pos);
    for (const r of station.rooms) {
      const button = roomButtons.get(r.id)!;
      const visit = view.roomVisits[r.id];
      const here = r.id === view.player.room;
      const caption = here ? 'Here' : visit === undefined ? 'Unvisited' : 'Visited T' + pad(visit);
      button.title = r.name + ' / ' + caption;
      button.setAttribute('aria-label', button.title);
    }
    select(room ?? (data.walk && !data.walk.arrived ? sectorOf(data.walk.goal) : view.player.room));
    panel.showModal();
    panel.scrollTop = 0;
    get('plan-body').scrollTop = 0;
  }

  // The inset is optional and static between turns. No polling or extra
  // frame loop, even with a full crew and a long evidence list.
  function drawInset(svg: SVGSVGElement) {
    const data = current();
    plot(svg, { ...diagram(data), path: data.walk?.path, duct: data.walk?.duct?.points });
  }
  function update() {
    inset.hidden = !pinned;
    if (pinned) drawInset(small);
    else small.replaceChildren();
  }
  zone.onchange = () => select(selected());
  locateRoom.onclick = () => {
    const id = selected();
    if (id) {
      panel.close();
      inspectRoom(id);
    }
  };
  get('plan-home').onclick = () => select(current().view.player.room);
  pin.onclick = () => {
    pinned = !pinned;
    pin.setAttribute('aria-pressed', String(pinned));
    pin.textContent = pinned ? 'Unpin inset' : 'Pin inset';
    update();
  };
  panel.onclose = () => {
    if (panel.open) return;
    board.replaceChildren();
    route.hidden = depart.hidden = alternate.hidden = true;
    alternate.onclick = null;
    alternate.textContent = '';
    depart.onclick = null;
    walking.onchange = null;
    set.onclick = null;
    get('plan-range').textContent = get('plan-via').textContent = '';
    content.replaceChildren();
    get('plan-time').textContent = get('plan-status').textContent = '';
    for (const b of roomButtons.values()) {
      b.removeAttribute('title');
      b.removeAttribute('aria-label');
      b.removeAttribute('aria-pressed');
      b.classList.remove('label-low');
    }
    zone.selectedIndex = 0;
  };
  overview.onclick = () => show();
  inset.onclick = () => {
    // The caller can vanish when unpinned. Give the native dialog a stable
    // return point, while map references can still move focus to Follow.
    overview.focus({ preventScroll: true });
    show();
  };
  return { show, update, drawInset };
}
