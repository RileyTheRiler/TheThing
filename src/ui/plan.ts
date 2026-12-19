import { getDoorActions, type EnvironmentView } from '../sim/environment';
import { directionToward, getRoomIdAt, getRoomNameAt } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Coord, RoomId } from '../sim/types';
import { plot } from './diagram';
import { locationRecord } from './dossier';
import { arrows, type MapReference } from './field';
import { station } from './station';
import { pad, position } from './watch';

const codes: Record<RoomId, string> = {
  infirmary: 'Med', mess_hall: 'Mess', radio_room: 'Radio', storage: 'Store',
  sleeping_quarters: 'Bunks', rec_room: 'Rec', lab: 'Lab', kennel: 'Kennel',
  hangar: 'Hangar', generator: 'Gen',
};

interface Snapshot {
  view: PlayerView;
  visible: EnvironmentView['visibleTiles'];
  exits: Coord[];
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
    visits: view.roomVisits, doors: view.doors, nearby, exits };
}

export function createPlan(current: () => Snapshot, locate: (point: MapReference) => void,
  inspectRoom: (id: RoomId) => void) {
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

  function select(room: RoomId | null) {
    const { view, exits } = current();
    zone.value = room ?? '';
    const local = view.player.room === room;
    const visited = room && view.roomVisits[room];
    const status = local ? 'Your sector · ' + position(view.player.pos)
      : !room ? 'Station corridors' : visited == null ? 'Unvisited' : 'Last visit T' + pad(visited);
    get('plan-status').textContent = zone.selectedOptions[0]!.text + ' / ' + status;
    locateRoom.disabled = !room;
    for (const [id, button] of roomButtons) {
      button.setAttribute('aria-pressed', String(id === room));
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
    listDoors(true);
    if (local && exits.length) {
      block('Your vent · connected exits');
      for (const pos of exits) {
        mark(getRoomNameAt(pos), 'Vent', pos, 'Vent exit').className = 'vent-key';
      }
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
        const name = c.kind.replaceAll('_', ' ') + ' T' + pad(c.turn);
        mark(name, c.visibleNow ? 'In sight' : 'Recorded', c, name).className = 'trace-key';
      }
    }
    listDoors(false);
    for (const v of station.vents.filter(v => inside(v.coord))) {
      mark('Vent', getRoomNameAt(v.coord), v.coord, 'Vent').className = 'vent-key';
    }
  }

  function show() {
    const data = current();
    const { view } = data;
    const frame = diagram(data);
    plot(board, frame);
    get('plan-time').textContent = 'T' + pad(view.turn) + ' / ' + getRoomNameAt(view.player.pos);
    for (const r of station.rooms) {
      const button = roomButtons.get(r.id)!;
      const visit = view.roomVisits[r.id];
      const here = r.id === view.player.room;
      const caption = here ? 'Here' : visit === undefined ? 'Unvisited' : 'Visited T' + pad(visit);
      button.title = r.name + ' / ' + caption;
      button.setAttribute('aria-label', button.title);
      // Leave the first row free when there is a marker on it.
      const top = [frame.player, ...frame.contacts, ...frame.past, ...frame.traces, ...frame.exits]
        .some(p => getRoomIdAt(p) === r.id && p.y === r.y1);
      button.classList.toggle('label-low', top);
    }
    select(view.player.room);
    panel.showModal();
    panel.scrollTop = 0;
  }

  // The inset is optional and static between turns. No polling or extra
  // frame loop, even with a full crew and a long evidence list.
  function update() {
    inset.hidden = !pinned;
    if (pinned) plot(small, diagram(current()));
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
  overview.onclick = show;
  inset.onclick = () => {
    // The caller can vanish when unpinned. Give the native dialog a stable
    // return point, while map references can still move focus to Follow.
    overview.focus({ preventScroll: true });
    show();
  };
  return { show, update };
}
