import { getDoorActions } from '../sim/environment';
import { getRoomNameAt, getRoomIdAt, VENT_BY_ID } from '../sim/map';
import type { RoomId } from '../sim/types';
import { chart } from './navigation';
import { type FieldDesk, persons } from './field-data';
import { link, button, type Choice } from './sheet';
import { station } from './station';
import { position } from './watch';

export function excursions(desk: FieldDesk) {
  const { read, show, leave, order } = desk;
  function travel() {
    const { view, walk, available, walking } = read();
    const routes = station.rooms.flatMap(room => {
      const course = chart(view, available, { room: room.id });
      if (!course?.next) return [];
      return [{ id: room.id, name: room.name, distance: course.distance, length: course.path.length }];
    }).sort((a, b) => a.length - b.length);
    show({
      kind: 'travel', tag: 'Station', title: 'Where to?',
      sub: walking ? 'Choose a route before you walk.' : 'Choose a route to mark.',
      choices: [
        walk && !walk.arrived && link('cancel', 'Clear route', leave(() => desk.route())),
        ...routes.map(r => link(r.id, r.name, () => destination(r.id), r.distance)),
        link('map', 'Full map', leave(() => desk.plan())),
      ],
    });
  }

  function destination(room: RoomId) {
    const { view, walking, available } = read();
    const direct = chart(view, available, { room });
    if (!direct || direct.arrived) return travel();
    const duct = chart(view, available, { room, viaVent: true });
    const nearby = view.crew.filter(m => !m.isPlayer && m.inSight && m.pos &&
      getRoomIdAt(m.pos) === room);
    const steps = direct.distance;
    const start = walking && !direct.next?.unlock;
    const first = duct?.duct?.exit;
    show({ kind: 'destination', tag: 'Destination', title: direct.name, sub: steps + ' on foot',
      message: nearby.length ? 'In sight · ' + nearby.map(m => m.name).join(', ') : undefined,
      choices: [
        link('walk', start ? 'Walk there' : 'Mark route', leave(() => desk.route({ room }, start)),
          direct.next?.unlock ? 'Unlock by hand' : undefined, 'primary'),
        duct?.duct && link('via', first ? 'Mark vent exit' : walking ? 'Walk to vent' : 'Mark vent',
          leave(() => desk.route({ room, viaVent: true }, walking && !first)), duct.duct.distance),
        link('map', 'See on map', leave(() => desk.plan(room))),
      ],
      back: travel,
      tip: 'Each step advances the watch. Tap to stop. A vent jump always needs a separate command.',
    });
  }
  function vents() {
    const { walk, available } = read();
    const exit = walk?.duct?.exit;
    const jump = available.filter(o => o.action.type === 'VENT_MOVE');
    show({ kind: 'vent', title: 'Vent exits', tag: 'At the grate', back: here,
      sub: exit && walk ? 'Route to ' + walk.name : undefined,
      message: 'Choose an exit to jump. A snag costs time and leaves you here.',
      choices: jump.flatMap(o => {
        if (o.action.type !== 'VENT_MOVE') return [];
        const v = VENT_BY_ID[o.action.destVentId]!;
        const route = v.id === exit?.id;
        return [order(v.id, getRoomNameAt(v.coord), o,
          (route ? 'On route · ' : '') + position(v.coord), route ? 'primary' : undefined)];
      }),
    });
  }
  function here() {
    const { view, available, walk } = read();
    const stationCommands: (Choice | undefined)[] = [];
    for (const o of available) {
      switch (o.action.type) {
        case 'CALL_RESCUE': stationCommands.push(link('call', 'Call rescue', () => show({
          kind: 'confirm', tag: 'Radio Room', title: 'Call McMurdo?', back: here,
          message: 'The call is final. Restrain every surviving Thing before the helicopter lands.',
          choices: [order('send', 'Send the call', o, undefined, 'risk')],
        }))); break;
        case 'REPAIR_GENERATOR': case 'FETCH_FUEL': case 'REFUEL': case 'REPAIR_RADIO':
          stationCommands.push(order(o.action.type, o.label, o, undefined, 'primary')); break;
      }
    }
    const doors = getDoorActions(view).map(o => order(o.action.doorId + '-' + o.action.op,
      o.label, o, undefined, o.action.op === 'UNLOCK' && walk?.next?.unlock === o.action.doorId ? 'primary' : undefined));
    const vent = available.some(o => o.action.type === 'VENT_MOVE');
    show({
      kind: 'near', tag: 'Around you', title: view.player.room ? getRoomNameAt(view.player.pos) : 'Corridor',
      sub: view.localTemp + '°C' + (view.station.carryingFuel ? ' · Carrying fuel' : ''),
      choices: [
        ...stationCommands,
        vent && link('vent', 'Vent exits', vents, walk?.duct?.exit ? 'Marked route' : undefined),
        ...doors,
        link('tile', 'Inspect floor', leave(() => button('survey-open').click())),
        link('traces', 'Look for traces', leave(() => button('traces').click())),
        order('wait', 'Wait', available.find(o => o.action.type === 'WAIT')),
      ],
      tip: 'Looking is free. Waiting, using equipment and handling doors advance the watch.',
    });
  }

  function status() {
    const { view, walk } = read();
    const equipment = read().available.some(o => ['REPAIR_GENERATOR', 'FETCH_FUEL', 'REFUEL', 'REPAIR_RADIO', 'CALL_RESCUE'].includes(o.action.type));
    const links = persons(read()).length;
    const details = [
      view.hypothermia.active && document.getElementById('hypothermia')!.textContent,
      view.station.rescueEta !== null && 'Rescue due T' + view.station.rescueEta,
      view.station.stormActive && 'Blizzard',
      view.mutiny !== 'NONE' && 'Mutiny · ' + view.mutiny,
      view.station.carryingFuel && 'Carrying a fuel drum',
      walk?.text,
    ];
    const powerGoal = document.getElementById('power-plan')?.dataset.room as RoomId | undefined;
    show({
      kind: 'status', title: view.powerOn ? 'Station readings' : 'Power failure',
      sub: 'Station ' + view.stationTemp + '°C · ' + (view.powerOn ? 'Power on' : 'Power off'),
      message: details.filter(Boolean).join('\n') ||
        'Crew ' + view.crewMood.toLowerCase() + ' · ' + links + ' in reach',
      choices: [
        equipment && link('work', 'Use equipment', here, undefined, 'primary'),
        powerGoal && link('power', 'Route to ' + station.rooms.find(r => r.id === powerGoal)!.name,
          () => destination(powerGoal), undefined, 'primary'),
        link('go', 'Choose route', travel), link('map', 'Full map', leave(() => desk.plan())),
        link('details', 'Full readings', readings),
      ], alert: view.hypothermia.active || !view.powerOn,
    });
  }

  function readings() {
    const { view } = read();
    const extra = document.createElement('dl');
    for (const id of ['local', 'power', 'weather', 'radio-status', 'fuel', 'drums', 'cargo', 'rescue', 'mood', 'mutiny', 'level']) {
      const dt = document.createElement('dt'), dd = document.createElement('dd');
      dt.textContent = id === 'radio-status' ? 'Radio' : id === 'level' ? 'Paranoia' : id;
      dd.textContent = document.getElementById(id)!.textContent;
      extra.append(dt, dd);
    }
    show({ kind: 'details', tag: 'Station', title: 'Readings', back: status,
      sub: getRoomNameAt(view.player.pos) + ' · ' + position(view.player.pos), extra, choices: [] });
  }
  return { travel, here, vents, status, destination };
}
