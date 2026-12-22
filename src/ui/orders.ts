import type { CrewDossier, PlayerView } from '../sim/perception';
import type { RoomId } from '../sim/types';
import { pad, type Entry } from './watch';

interface Desk {
  view: PlayerView;
  selected?: CrewDossier;
  other?: CrewDossier;
  commands: ReadonlyMap<string, unknown>;
  ventTo?: RoomId;
}

// Never turn an absence of power into a diagnosis. A gauge is an in-person
// reading, stamped even when it has gone stale. Only offer bound commands.
function outage({ view, commands, selected, other, ventTo }: Desk, route?: string): { text: string; room?: RoomId } {
  const { readings, carryingFuel } = view.station;
  const { fuel, fuelDrums } = readings;
  if (commands.has('r')) return { text: '[R] Attempt restart.' };
  if (commands.has('u') || commands.has('f')) return { text: '' };
  if (carryingFuel) return { text: 'Drum aboard. [Z] Find the Generator.', room: 'generator' };
  if (fuel?.value === 0) {
    const tank = 'Tank empty at T' + pad(fuel.turn) + '. ';
    if (fuelDrums?.value === 0) return { text: tank + 'No drums at T' + pad(fuelDrums.turn) + '.' };
    return { text: tank + '[Z] Find Storage.', room: 'storage' };
  }
  const compact = other || selected?.exposed || commands.has('k') || commands.has('p');
  // A plotted duct replaces only the generic search prompt. Keep real
  // equipment readings, exposure and sample instructions ahead of travel.
  if (!compact && !view.bloodTest.targetId && ventTo === 'generator' && commands.has('v') && route) {
    return { text: route, room: ventTo };
  }
  return { text: compact ? '[Z] Generator.' : '[Z] Find the Generator and check the tank.', room: 'generator' };
}

export function bulletin(desk: Desk, revisedEta?: string, route?: string) {
  const { view, commands, selected, other } = desk;
  if (view.ended) return { signal: 'Watch closed', orders: 'Review the log or replay this incident.' };
  const can = (key: string) => commands.has(key);
  const test = view.bloodTest;
  const person = selected?.name;
  const tasks: string[] = [];
  const question = can('i') && '[I] Question';
  if (other) tasks.push(other.name + ' exposed. Target is ' + person + '.');
  if (selected?.exposed) {
    const choices = [can('x') && '[X] Attack', question];
    tasks.push(person + ' exposed / ' + choices.filter(Boolean).join(' or ') + '.');
    if (!selected.restrained && can('x')) tasks.push('You can still be hit.');
  }
  if (test.targetId) {
    const subject = view.crew.find(m => m.id === test.targetId);
    const wire = (subject?.name ?? 'Sample') + ' / ' + test.wireTemp + '°C';
    if (can('a')) tasks.push(wire + ' / [A] Apply wire now.');
    if (can('h')) tasks.push(wire + ' / [H] Heat wire. Stay in range.');
  }
  if (!view.powerOn && !selected?.exposed && !other) tasks.push('Station ' + view.stationTemp + '°C.');
  if (can('u')) tasks.push('[U] Refuel the generator.');
  if (can('f')) tasks.push('[F] Collect a fuel drum.');
  const advice = view.powerOn ? undefined : outage(desk, route);
  if (advice?.text) tasks.push(advice.text);
  if (can('p')) tasks.push('[P] Repair the radio.');
  if (can('k')) tasks.push('[K] Call rescue (final). Restrain all Things by landing.');
  if (!tasks.length && route && can('v')) tasks.push(route);
  if (!tasks.length && selected) {
    const choices = selected.restrained
      ? [can('b') && '[B] Test ' + person, can('l') && '[L] Release', question]
      : [can('o') && '[O] Observe ' + person, question, can('b') && '[B] Draw blood'];
    if (choices.some(Boolean)) tasks.push(choices.filter(Boolean).join(' / ') + '.');
  }
  if (!tasks.length && route) tasks.push(route);
  if (!tasks.length) tasks.push(can('v') ? 'On vent. Choose an exit and jump [V].'
    : '[Z] Check last sightings. Move close to a crew member to investigate.');
  if (revisedEta) tasks.unshift('Rescue ' + revisedEta + '.');
  else if (view.station.rescueEta !== null) tasks.push('Rescue ETA T' + pad(view.station.rescueEta) + '.');
  const signal = !view.powerOn ? 'Power failure' : selected?.exposed || other ? 'Contact' :
    test.phase !== 'IDLE' ? 'Blood test' : view.station.rescueEta !== null ? 'Rescue' : 'Night watch';
  return { signal, orders: tasks.join(' ').trim(), room: advice?.room };
}

interface Progress {
  guided: boolean;
  observed: boolean;
  questioned: boolean;
  reviewed: boolean;
  tested: boolean;
  recent: readonly Entry[];
}

export function lesson(desk: Desk, progress: Progress) {
  const { view, selected, commands, other } = desk;
  const { recent, guided, reviewed, tested, observed, questioned } = progress;
  const has = (type: Entry['type']) => recent.some(e => e.type === type);
  const name = selected?.name;
  const hint = (title: string, detail: string, key?: string, label?: string) => ({ title, detail, key, label });
  // Guidance can open a reference or surface the real command. Combat,
  // accusations and the irrevocable rescue call stay on the command panel.
  const log = (title: string, detail: string) => hint(title, detail, 't', '[T] Review log');
  const locate = (title: string, detail: string) => hint(title, detail, 'z', '[Z] Station plan');
  const result = recent.find(e => e.type === 'BLOOD_TEST_RESULT' && e.turn === view.turn);
  const subject = result?.subjectId && view.crew.find(m => m.id === result.subjectId);
  if (subject && subject.bloodTest?.turn === view.turn) {
    if (subject.bloodTest.verdict === 'THING')
      return log('Positive sample', subject.name + ' reacted to the wire. Check the selected name before attacking.');
    if (subject.bloodTest.verdict === 'HUMAN')
      return log('Negative sample', subject.name + ' tested clean at T' + pad(view.turn) + '. This only clears them at the time of the test.');
  }
  if (other) return hint('Check target', other.name + ' is exposed. Your commands still target ' + name + '.');
  if (commands.has('a')) return hint('Wire ready', 'Apply the wire to the named sample before it cools.', 'a', '[A] Apply wire');
  if (commands.has('h')) return hint('Heat the sample wire', 'Stay in range. Heat until READY, then apply the wire.', 'h', '[H] Heat wire');
  if (has('CONTRADICTION')) return hint('Conflicting accounts', 'Compare the statement with earlier sightings. A contradiction alone cannot confirm infection.', 'j', '[J] Review conflict');
  if (selected?.exposed && commands.has('x'))
    return log('Exposed threat', name + ' is exposed. Check Orders for available actions.');
  if (!view.powerOn) {
    if (commands.has('r')) return hint('Generator offline', 'Check the tank reading. Restart takes a turn and can fail.', 'r', '[R] Attempt restart');
    if (commands.has('u')) return hint('Fuel drum aboard', 'Transfer the drum into the generator tank.', 'u', '[U] Refuel');
    if (commands.has('f')) return hint('At Storage', 'Take a drum to the Generator. Check the tank there.', 'f', '[F] Fetch fuel');
    return locate('Power failure', 'Use Plan to inspect the Generator or Storage. Read equipment in person.');
  }
  if (view.mutiny === 'WARNING') return log('Mutiny warning', 'Check the evidence before another accusation. Watch the crew mood.');
  if (view.station.rescueEta !== null) return log('Rescue inbound', 'Restrain every surviving Thing before landing. Blizzards can delay rescue.');
  if (commands.has('k')) return hint('Before calling rescue', 'The call is final. Check the crew and plan containment before landing.', 'j', '[J] Notebook');
  if (commands.has('u') || commands.has('f') || commands.has('p'))
    return locate('Station duty', 'Bring fuel from Storage to the Generator. Check the radio in the Radio Room.');
  if (has('TELL')) return log('A clue', 'Read the latest entry and compare earlier reports before making an accusation.');
  if (!guided) return;
  if (!observed && commands.has('o')) return hint('01 / Observe', 'Watch ' + name + ' for clues. Read the result before acting again.', 'o', '[O] Observe ' + name);
  if (!questioned && commands.has('i')) return hint('02 / Question', 'Ask ' + name + ' where they were. Compare the answer with what you saw.', 'i', '[I] Question ' + name);
  if (!reviewed && (observed || questioned)) return hint('03 / Compare reports', 'Select a name in the timeline to read their file. Esc returns here.', 't', '[T] Timeline');
  if (tested) return hint('Take the lead', 'Follow Orders or switch to Hints only. Check your notebook for unresolved clues.', 'j', '[J] Notebook');
  if (commands.has('b')) return hint('Check a suspicion', 'Draw blood from the selected subject or keep investigating.', 'b', '[B] Test ' + name);
  return locate('Find the crew', 'Use Plan to check recorded sightings. Move beside someone to investigate.');
}
