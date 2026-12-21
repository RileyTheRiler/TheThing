import { getDoorActions, type PlayerAction } from '../sim/environment';
import type { PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { portrait } from './cast';
import { conversations } from './conversations';
import { handled, instrument } from './equipment';
import { dispatches } from './dispatches';
import { excursions } from './excursions';
import { type FieldControls, type FieldDesk, contact, persons, seenCrew } from './field-data';
import { caption, heard, interruption, type Caption, type Pace } from './field-line';
import { bindHeater } from './heater';
import { guardCommandPress } from './keys';
import { coldStrikeNext, notice } from './notice';
import type { Goal } from './navigation';
import { fieldMenu } from './field-menu';
import { visibleThreat, type Accent } from './pursuit';
import type { SampleChange } from './sample';
import { button, byId, check, createSheet, link, write } from './sheet';
import { sectorName, shortRoom } from './watch';

// The field screen borrows the map, direction buttons and walking control.
// One set of bindings handles held keys, touches, interruptions and blockers
// in both views. The terminal stays available at the same place in the watch.
export function createFieldWatch(controls: FieldControls, compose: () => void) {
  const { read, resetStride } = controls;
  const root = byId('field-watch');
  const sheet = createSheet(controls.attend, compose);
  const stopHeat = bindHeater(read);
  const face = byId('field-face');
  const partner = byId('field-partner');
  const deck = byId('deck');
  const line = button('field-line');
  const act = button('field-act');
  const alert = button('field-alert');
  const look = button('field-look');
  const go = button('field-go');
  const zone = button('field-zone');
  const back = button('field-return');
  const life = byId('field-life');
  const change = button('field-switch');
  const walk = check('walking');
  const menu = button('field-menu');
  const stick = button('field-stick');
  const active = () => !root.hidden;
  let previous: boolean | undefined;
  let last: Caption | undefined;
  let pace: Pace = { moving: false, reason: '', recorded: false };
  let undo: (() => void)[] = [];

  // Bind an invitation to one fixed, deliberately chosen destination.
  // Never update a route from a later position or follow an unseen coat.
  const meetings = new WeakMap<Goal, CrewId>();
  const desk: FieldDesk = {
    ...controls, show: sheet.show, close: sheet.close,
    destination: room => routes.destination(room),
    profile: (id, back) => people.profile(id, back),
    approach(goal, id) {
      meetings.set(goal, id);
      controls.route(goal, true);
    },
    leave: run => () => { sheet.close(); run(); },
    order(key, label, item, detail, tone) {
      if (!item) return;
      const snapshot = read().view;
      const { action } = item;
      return link(key, label, () => {
        const { view, available } = read();
        if (snapshot !== view || view.ended) return;
        const offered = action.type === 'DOOR'
          ? getDoorActions(view).some(o => o.action.doorId === action.doorId && o.action.op === action.op)
          : available.some(o => o.action === action);
        if (!offered) return;
        if (action.type !== 'BLOOD_TEST_HEAT' || sheet.kind !== 'wire') sheet.close();
        controls.issue(action, item.label);
      }, detail, tone);
    },
  };
  const people = conversations(desk);
  const routes = excursions(desk);
  const book = fieldMenu(desk, () => people.crew(true), routes.status, people.find);
  const label = (el: HTMLElement, value: string) => write(el.querySelector('span')!, value);
  const report = (signal: Caption) => dispatches(desk, signal, people.talk, routes.status, people.pair);
  function paint() {
    if (!active()) return;
    const data = read();
    const { view, inspecting } = data;
    const { player } = view;
    const threat = visibleThreat(view);
    const danger = !view.ended && !!threat;
    const near = persons(data);
    const seen = seenCrew(view);
    root.classList.toggle('danger', danger);
    root.classList.toggle('closed', view.ended);
    label(zone, sectorName(player.pos));
    // Keep the net change separate from the headline. A simultaneous
    // incident elsewhere need not be the cause of the player's injury.
    const hurt = data.injuries.find(hit => hit.isPlayer);
    life.classList.toggle('hurt', !!hurt);
    const loss = hurt ? ' −' + (hurt.from - hurt.to) : '';
    write(life.querySelector('span')!, 'HP ' + player.hp + '/' + player.maxHp + loss);
    life.style.setProperty('--health', 100 * player.hp / player.maxHp + '%');
    life.style.setProperty('--hearts', String(player.maxHp));
    const cold = coldStrikeNext(view);
    const urgent = view.hypothermia.lethalForPlayer ? (cold ? 'Lethal cold next' : 'Lethal cold')
      : cold ? 'Cold strike next' : view.hypothermia.active ? 'Hypothermia'
      : !view.powerOn ? 'Power out' : view.mutiny !== 'NONE' ? view.mutiny
        : view.station.stormActive ? 'Blizzard' : '';
    const eta = view.station.rescueEta;
    alert.hidden = view.ended || (!urgent && eta === null) || inspecting;
    const degrees = view.hypothermia.active ? view.localTemp : view.stationTemp;
    const reading = degrees + '°C' + (view.hypothermia.active ? ' here' : '');
    // Fold between the two readings on a phone. Keep a single text
    // value (including the separator) for the open sheet.
    const headline = urgent || (eta !== null ? 'Rescue' : '');
    label(alert, headline);
    write(alert.querySelector('.field-sep')!, headline ? ' · ' : '');
    write(alert.querySelector('span:last-child')!, urgent ? reading : eta !== null ? 'ETA T' + eta : '');
    back.hidden = !inspecting;
    stick.hidden = !data.walking || inspecting || view.ended;
    label(act, view.ended ? 'Watch report' : danger ? 'Face danger' : view.bloodTest.targetId ? 'Check wire'
      : near.length === 1 ? 'Talk to ' + near[0]!.name : near.length ? 'Talk'
        : seen.length === 1 ? 'See ' + seen[0]!.name : seen.length ? 'In sight · ' + seen.length : 'Find crew');
    const use = data.walk?.next?.unlock ? undefined : instrument(view);
    label(look, view.ended ? 'Timeline' : use || 'Look around');
    const locked = data.walking && data.walk?.next?.unlock;
    // A report or a snag can take over the caption at a grate. Keep
    // the marked route in reach without jumping on the player's behalf.
    const vent = !inspecting && data.walk?.duct?.exit ? data.walk : undefined;
    label(go, view.ended ? 'Try again' : locked ? 'At the lock' : vent ? 'Vent exits'
      : data.walking ? 'Walk to…' : 'Plan route');
    if (vent) go.dataset.left = 'To ' + shortRoom(vent.name);
    else if (go.dataset.left) delete go.dataset.left;
    const lookFirst = use && !data.walk || data.walk?.arrived && (use || !near.length);
    root.dataset.prefer = view.ended || danger || view.bloodTest.targetId ? 'contact'
      : locked || vent ? 'travel' : lookFirst ? 'equipment'
        : near.length ? 'contact' : data.walking && data.walk?.next ? 'walk' : 'travel';
    const signal = caption(data, pace, last, !deck.hidden);
    const warning = signal.kind === 'fight' || !!hurt ||
      signal.entry?.category === 'Alerts' && signal.entry.type !== 'REPAIR';
    line.classList.toggle('urgent', warning);
    face.hidden = !signal.face;
    if (signal.face) portrait(face, signal.face);
    const second = signal.face && (signal.entry?.partnerId ?? signal.group?.[1]);
    partner.hidden = !second;
    if (second) portrait(partner, second);
    write(byId('field-source'), signal.source);
    write(byId('field-text'), signal.text);
    line.onclick = () => {
      switch (signal.kind) {
        case 'fight': return people.fight(signal.face);
        case 'talk':
          if (signal.group) return people.crew(false, signal.group);
          return signal.face ? people.talk(signal.face) : act.click();
        case 'travel': return routes.travel();
        case 'here': return routes.here();
        case 'vent': return routes.vents();
        case 'record': return report(signal);
        case 'station': return routes.status();
        case 'guide': return book.basics();
        case 'wire': return people.wire(signal.sample);
        case 'finish': return book.finish();
        case 'equipment': return routes.work();
        case 'destination': return signal.room && routes.destination(signal.room);
      }
    };
  }
  // The field can open before the overhead art has decoded. Keep the
  // steering hint accurate on the CRT and after a display change.
  new MutationObserver(paint).observe(deck, { attributes: true, attributeFilter: ['hidden'] });

  function nearby() {
    const data = read();
    const { view } = data;
    if (view.ended) return book.finish();
    if (visibleThreat(view)) return people.fight();
    if (view.bloodTest.targetId) return people.wire();
    const near = persons(data);
    if (near.length === 1) return people.talk(near[0]!.id);
    if (!near.length) {
      const seen = seenCrew(view);
      if (!seen.length) return people.find();
      if (seen.length === 1) return people.talk(seen[0]!.id);
      if (last?.group?.length === seen.length) return people.crew(false, last.group);
    }
    people.crew();
  }
  stick.onclick = () => sheet.show({ kind: 'movement', title: 'Drag to steer',
    message: (deck.hidden ? 'Drag the centre of the pad' : 'Drag your orange coat or the centre of the pad') +
      ' to walk. Slide around to turn. Lift to stop.',
    tip: 'Tap an arrow for a single step, or tap lit floor to walk there. A new sighting or alert stops the walk.',
    choices: [link('map', 'Back to map', sheet.close, undefined, 'primary'), link('go', 'Choose a room', routes.travel)],
  });
  // A held control can become a different command if a key advances
  // the watch. Never let a release open a new target or restart a game.
  for (const key of [act, look, go, line, zone, alert, back]) {
    guardCommandPress(key, () => read().view);
  }
  act.onclick = nearby;
  look.onclick = () => {
    const { view, walk } = read();
    if (view.ended) return button('ledger').click();
    if (instrument(view) && !walk?.next?.unlock) return routes.work();
    routes.here();
  };
  go.onclick = () => {
    const { view, walk, walking, inspecting } = read();
    if (view.ended) return button('replay').click();
    if (!inspecting && walk?.duct?.exit) return routes.vents();
    if (walking && walk?.next?.unlock) return routes.here();
    routes.travel(true);
  };
  zone.onclick = () => read().view.ended ? book.finish() : routes.travel();
  alert.onclick = routes.status;
  menu.onclick = book.menu;
  back.onclick = () => button('return-player').click();

  function pick(id: CrewId) {
    const data = read();
    const m = contact(data.view, id);
    if (!m) return;
    if (data.view.ended) return m.isPlayer ? book.finish() : controls.file(id);
    if (m.isPlayer) return routes.here();
    if (m.exposed && m.inSight && m.alive && !m.restrained) return people.fight(id);
    if (!m.alive) return desk.profile(id);
    people.talk(id);
  }

  function after(before: PlayerView, action: PlayerAction, sample?: SampleChange, cue?: Accent) {
    if (!active()) return;
    const data = read();
    const { view } = data;
    const heating = action.type === 'BLOOD_TEST_HEAT';
    const pause = heating && notice(before, view, data.environment, data.recent.filter(e => e.type !== 'BLOOD_TEST_HEAT'));
    if (!heating || pause || visibleThreat(view)) stopHeat();
    last = heard(data, before, action, cue, sample);
    const threat = visibleThreat(view);
    const distant = action.type === 'MOVE' && threat && before.player.hp === view.player.hp &&
      !seenCrew(view).some(m => m.exposed && !m.restrained && m.inReach);
    // Keep an out-of-reach sighting on the map. The walk still stops,
    // the alarm still sounds, and Face danger opens the full encounter.
    if (cue === 'danger' && distant && last?.entry && last.entry.category !== 'Alerts') {
      last = { ...last, source: threat.name + ' exposed' };
    }
    const goal = data.walk?.goal;
    const meeting = goal && meetings.get(goal);
    if (goal && meeting) {
      const who = contact(view, meeting);
      const lost = !who?.inSight || !who.alive;
      const directed = pace.routed && action.type === 'MOVE' && !view.ended;
      // Ignore only the expected change from in sight to in reach.
      // All other walk interruptions take priority over a meeting.
      const interrupt = directed && notice(before, view, data.environment, data.recent, [meeting]);
      if (!directed || lost || who.inReach || data.walk?.arrived || interrupt) {
        meetings.delete(goal);
        if (directed) {
          const line = last;
          controls.route();
          last = line;
          // Only a quiet arrival can open a conversation. An alert,
          // another new face or a fresh clue keeps the map in front.
          if (interrupt && (!line || line.kind === 'talk' && !line.group && line.face === meeting)) {
            last = interruption(view, interrupt);
          } else if (who && lost && !line) {
            last = { source: 'Out of sight', face: who.id, text: 'You lost sight of ' + who.name + '.', kind: 'record' };
          } else if (who && !lost && line?.kind === 'talk' && !line.group && line.face === meeting &&
              persons(data).includes(who) && !visibleThreat(view) && !view.bloodTest.targetId) {
            paint();
            return people.talk(meeting);
          }
        }
      }
    }
    // The stride readout was already drawn for this view. A stop will
    // switch to the new caption in pace(), after the safety checks.
    if (!pace.moving) paint();
    if (view.ended) return book.finish();
    if (cue === 'danger' && (visibleThreat(view) || before.player.hp > view.player.hp || sample?.verdict === 'THING')) {
      if (distant) return;
      // The first encounter takes the foreground. Moving away from the
      // same threat keeps the controls available. Each hit still interrupts
      // walking and reports in the caption, including damage and misses.
      const fresh = view.crew.some(m => m.inSight && m.exposed && m.alive &&
        !before.crew.some(old => old.id === m.id && old.inSight && old.exposed && !old.restrained));
      if (action.type === 'MOVE' && visibleThreat(before) && !fresh) return;
      const focus = sample?.verdict === 'THING' ? sample.subject : action.type === 'ATTACK' ? action.targetId : undefined;
      return people.fight(focus, true);
    }
    if (handled(action) && instrument(view)) return routes.work(true);
    if (action.type === 'OBSERVE' || action.type === 'INTERROGATE') return people.talk(action.targetId, true);
    if (sample && (action.type.startsWith('BLOOD_TEST_') || sample.kind === 'interrupted')) {
      const other = last?.entry && !last.entry.type?.startsWith('BLOOD_TEST_') ? last : undefined;
      const news = other && sample.verdict === 'HUMAN'
        ? link('news', 'Open field report', () => report(other), other.source, 'primary') : undefined;
      const reason = pause && sample.kind === 'heat' ? pause : undefined;
      return people.wire(sample, other?.text ?? reason, news);
    }
    if (heating && sheet.kind === 'wire') sheet.close();
  }

  function borrow(node: HTMLElement, container: string) {
    const anchor = document.createComment('field');
    node.before(anchor);
    byId(container).append(node);
    undo.push(() => anchor.replaceWith(node));
  }
  function flip(entering: boolean) {
    document.body.classList.toggle('in-field', entering);
    root.hidden = !entering;
    change.setAttribute('aria-pressed', String(entering));
    write(change, entering ? 'Switch to full terminal' : 'Field view · walk by touch');
    resetStride();
    const skip = byId('jump-controls');
    const ended = read().view.ended;
    write(skip, entering ? 'Skip to field actions' : ended ? 'Skip to incident report' : 'Skip to turn controls');
    skip.setAttribute('href', entering ? '#field-act' : ended ? '#review' : '#controls');
    window.scrollTo(0, 0);
  }
  walk.addEventListener('change', () => { previous = undefined; });
  function enter(welcome = false) {
    if (active()) return;
    previous = walk.checked;
    walk.checked = true;
    borrow(document.querySelector<HTMLElement>('section.map')!, 'field-stage');
    borrow(document.querySelector<HTMLElement>('.directions')!, 'field-steer');
    borrow(button('walk'), 'field-keys');
    flip(true);
    last = undefined;
    paint();
    if (welcome) book.intro();
    else act.focus({ preventScroll: true });
  }
  function leave() {
    if (!active()) return;
    stopHeat();
    sheet.close();
    if (previous !== undefined) walk.checked = previous;
    for (const restore of undo.reverse()) restore();
    undo = [];
    flip(false);
    const receiver = byId('log');
    receiver.scrollTop = receiver.scrollHeight;
    byId('receipt').scrollTop = byId('orders').scrollTop = 0;
    button('menu').focus({ preventScroll: true });
  }
  change.onclick = () => {
    (byId('station-menu') as HTMLDialogElement).close();
    if (active()) leave();
    else enter();
  };

  return {
    enter, leave, paint, pick, after,
    get active() { return active(); },
    get direct() { return active() && walk.checked && !read().inspecting && !read().view.ended; },
    reset() { stopHeat(); last = undefined; if (sheet.opened) sheet.close(); },
    pace(next: Pace) { pace = next; paint(); },
    blocked(text: string) {
      if (!active()) return;
      last = { source: 'Blocked', text, kind: 'here' };
      paint();
    },
    finish: book.finish,
  };
}
