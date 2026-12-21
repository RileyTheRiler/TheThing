import type { PlayerAction } from '../sim/environment';
import type { PlayerView } from '../sim/perception';
import { type FieldDesk, contact } from './field-data';
import { link } from './sheet';
import { pad } from './watch';

const consoles = {
  radio_room: 'Check radio',
  generator: 'Generator',
  storage: 'Fuel drums',
} as const;

export function instrument(view: PlayerView) {
  const room = view.player.room;
  if (room === 'generator' || room === 'storage' || room === 'radio_room') return consoles[room];
}

export function handled(action: PlayerAction) {
  switch (action.type) {
    case 'REPAIR_GENERATOR': case 'FETCH_FUEL': case 'REFUEL':
    case 'REPAIR_RADIO': case 'CALL_RESCUE': return true;
    default: return false;
  }
}

// The faceplate repeats only a current, in-room reading. In particular,
// losing station power says nothing about the state of the radio or tank.
function panel(view: PlayerView) {
  const { fuel, fuelDrums, radio } = view.station.readings;
  const { room } = view.player;
  const value = room === 'storage' ? fuelDrums : room === 'generator' ? fuel : radio;
  const label = room === 'storage' ? 'Drums' : room === 'generator' ? 'Fuel' : 'Set';
  const unit = document.createElement('div');
  unit.className = 'faceplate';
  unit.dataset.unit = room!;
  const dial = document.createElement('b');
  dial.textContent = label + ' · ' + (value?.turn === view.turn ? value.value : '—');
  const vent = document.createElement('i');
  const knob = document.createElement('i');
  unit.append(dial, vent, knob);
  return unit;
}

export function equipment(desk: FieldDesk, around: () => void, result = false) {
  const { view, available, recent } = desk.read();
  const { show, close, leave, order, destination } = desk;
  const { room } = view.player;
  if (!instrument(view) || view.ended) return;
  const { carryingFuel, rescueEta } = view.station;
  const radio = room === 'radio_room', storage = room === 'storage';
  const title = radio ? 'Radio Room' : storage ? 'Storage' : 'Generator';
  const op = (type: PlayerAction['type']) => available.find(o => o.action.type === type);
  const call = op('CALL_RESCUE');
  const tuning = op('REPAIR_RADIO');
  const take = op('FETCH_FUEL');
  const restart = op('REPAIR_GENERATOR');
  const refill = op('REFUEL');
  const prompt = radio ? rescueEta !== null ? 'Rescue due T' + pad(rescueEta) + '. Weather can delay the landing.'
    : tuning ? 'The set needs work. You can repair it without calling for rescue.'
      : call ? 'Once you send a call, you can’t take it back.' : 'No call available.'
    : storage ? carryingFuel ? 'Take the drum to the Generator.' : take ? 'Take a drum to refuel the generator.' : 'No drum available.'
      : restart ? 'Power is out. Try a restart.' : refill ? 'You can pour your drum into the tank.'
        : view.powerOn ? 'The generator is running. There may be spare fuel in Storage.' : 'Check Storage for a fuel drum.';
  const reply = result && recent.find(e => e.turn === view.turn && e.type === 'REPAIR' && contact(view, e.subjectId)?.isPlayer);
  const report = reply && reply.message.replace(/ \(roll \d+\)\.$/, '.');
  const other = result && recent.find(e => e !== reply && e.turn === view.turn && e.category === 'Alerts');
  const sub = radio ? 'Shortwave' : storage ? carryingFuel ? 'Carrying a drum' : 'Fuel store'
    : (view.powerOn ? 'Power on' : 'Power out') + ' · Station ' + view.stationTemp + '°C';
  function confirm() {
    show({ kind: 'confirm', tag: 'Radio Room', title: 'Call McMurdo?', back: () => equipment(desk, around),
      message: 'Once you call, the helicopter is coming. If even one imitation is loose at landing, it gets out.',
      choices: [
        order('send', 'Send the call', call, 'Cannot be cancelled', 'risk'),
        link('hold', 'Hold off', close, 'Keep investigating'),
      ], tip: 'Eliminate the imitations or restrain the ones still alive before landing.' });
  }
  show({
    kind: 'equipment', title, tag: result ? 'Station report' : 'Equipment', sub, extra: panel(view),
    alert: !!other || !!tuning || (!storage && !radio && !view.powerOn),
    message: [report || prompt, other && other.message].filter(Boolean).join('\n\n'),
    choices: [
      order('repair', 'Repair the radio', tuning, undefined, 'primary'),
      call && link('call', 'Call rescue', confirm, 'Review before sending'),
      order('restart', 'Restart generator', restart, undefined, 'primary'),
      order('take', 'Take a fuel drum', take, undefined, 'primary'),
      order('refuel', 'Pour fuel', refill, undefined, 'primary'),
      storage && carryingFuel && link('generator', 'Go to Generator', () => destination('generator'), undefined, 'primary'),
      !storage && !radio && !carryingFuel && link('storage', 'Find Storage', () => destination('storage')),
      link('near', 'Look around', around),
      result && recent.length > 1 && link('record', 'Timeline', leave(() => desk.review(view.turn))),
      link('map', 'Back to map', close),
    ],
    tip: result && !!report && rescueEta !== null ? 'Check the ETA in Readings. Loose imitations can get out.' : undefined,
  });
}
