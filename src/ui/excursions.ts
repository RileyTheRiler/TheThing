import { getDoorActions } from '../sim/environment';
import { getRoomNameAt, getRoomIdAt, VENT_BY_ID } from '../sim/map';
import type { RoomId } from '../sim/types';
import { chart } from './navigation';
import { type FieldDesk, persons } from './field-data';
import { firstStop } from './account';
import { roomMenu } from './room-map';
import { equipment, instrument } from './equipment';
import { link, button } from './sheet';
import { station } from './station';
import { position, sectorName } from './watch';

export function excursions(desk: FieldDesk) {
  const { read, show, leave, order } = desk;
  function travel(depart = false) {
    show(roomMenu(desk, firstStop(read()), depart));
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
  function vents(back?: () => void) {
    const { walk, available } = read();
    const exit = walk?.duct?.exit;
    const exits = available.flatMap(o => {
      if (o.action.type !== 'VENT_MOVE') return [];
      const v = VENT_BY_ID[o.action.destVentId]!;
      const route = v.id === exit?.id;
      return [order(v.id, sectorName(v.coord), o,
        (route ? 'On route · ' : '') + position(v.coord), route ? 'primary' : undefined)];
    });
    const first = exit && exits.find(item => item?.key === exit.id);
    show({ kind: 'vent', title: 'Vent exits', tag: 'At the grate', back,
      sub: first && walk?.duct ? walk.name + ' · ' + walk.duct.distance : undefined,
      message: 'Choose an exit to jump. A snag costs time and leaves you here.',
      choices: first ? [first, ...exits.filter(item => item !== first)] : exits,
    });
  }
  function work(result = false) { equipment(desk, here, result); }
  function here() {
    const { view, available, walk } = read();
    const unit = instrument(view);
    const doors = getDoorActions(view).map(o => order(o.action.doorId + '-' + o.action.op,
      o.label, o, undefined, o.action.op === 'UNLOCK' && walk?.next?.unlock === o.action.doorId ? 'primary' : undefined));
    const vent = available.some(o => o.action.type === 'VENT_MOVE');
    show({
      kind: 'near', tag: 'Around you', title: view.player.room ? getRoomNameAt(view.player.pos) : 'Corridor',
      sub: view.localTemp + '°C' + (view.station.carryingFuel ? ' · Carrying fuel' : ''),
      choices: [
        unit && link('work', unit, () => work(), undefined, 'primary'),
        vent && link('vent', 'Vent exits', () => vents(here), walk?.duct?.exit ? 'Marked route' : undefined),
        ...doors,
        link('tile', 'Inspect floor', leave(() => button('survey-open').click())),
        link('traces', 'Look for traces', leave(() => button('traces').click())),
        order('wait', 'Wait', available.find(o => o.action.type === 'WAIT')),
      ],
      tip: 'Looking is free. Waiting, using equipment and handling doors advance the watch.',
    });
  }

  function status() {
    const { view, walk, powerGoal } = read();
    const unit = instrument(view);
    const links = persons(read()).length;
    const details = [
      view.hypothermia.active && document.getElementById('hypothermia')!.textContent,
      view.station.rescueEta !== null && 'Rescue due T' + view.station.rescueEta,
      view.station.stormActive && 'Blizzard',
      view.mutiny !== 'NONE' && 'Mutiny · ' + view.mutiny,
      view.station.carryingFuel && 'Carrying a fuel drum',
      walk?.text,
    ];
    show({
      kind: 'status', title: view.powerOn ? 'Station readings' : 'Power failure',
      sub: 'Station ' + view.stationTemp + '°C · ' + (view.powerOn ? 'Power on' : 'Power off'),
      message: details.filter(Boolean).join('\n') ||
        'Crew ' + view.crewMood.toLowerCase() + ' · ' + links + ' in reach',
      choices: [
        unit && link('work', unit, () => work(), undefined, 'primary'),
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
      sub: sectorName(view.player.pos) + ' · ' + position(view.player.pos), extra, choices: [] });
  }
  return { travel, here, work, vents, status, destination };
}
