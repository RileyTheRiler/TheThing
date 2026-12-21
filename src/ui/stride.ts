import { stepBlocker, type EnvironmentView } from '../sim/environment';
import type { ActionOption } from '../sim/gameloop';
import type { PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { arrows, obstacles } from './field';
import { visibleThreat } from './pursuit';
import { strideTime } from './motion';
import { guardCommandPress } from './keys';
import type { Walk } from './navigation';
import { action } from './paper';
import { coldStrikeNext, notice, threshold } from './notice';
import { bindWalking, holdTime, walkTimer, type Gesture } from './walking';
import { pad, type Entry } from './watch';

interface Reading {
  view: PlayerView;
  field: EnvironmentView;
  available: readonly ActionOption[];
  route?: Walk;
  following: boolean;
}

// One timeout, one current public MOVE option. There is never a queue of
// steps to drain or a timer to catch up with after a slow frame.
export function createStride(read: () => Reading, send: (option: ActionOption) => readonly Entry[],
  review: (turn: number) => void, grip: (e: PointerEvent) => boolean) {
  const enabled = document.querySelector<HTMLInputElement>('#walking')!;
  const pauseDoors = document.querySelector<HTMLInputElement>('#pause-doors')!;
  const button = document.querySelector<HTMLButtonElement>('#walk')!;
  const caption = document.getElementById('walk-notice')!;
  const map = document.getElementById('overview')!;
  const fieldScreen = document.getElementById('field-watch')!;
  const mapControl = () => fieldScreen.hidden ? map : document.getElementById('field-menu')!;
  const stick = document.querySelector<HTMLButtonElement>('#field-stick')!;
  const compass = document.getElementById('field-compass')!;
  const deck = document.getElementById('deck')!;
  const grid = document.getElementById('grid')!;
  const main = document.querySelector('main')!;
  let tell: ((pace: { moving: boolean; routed: boolean; reason: string; recorded: boolean; warning?: string }) => void) | undefined;
  let run: Gesture | undefined;
  let timer: number | undefined;
  let reason = '';
  let report = false;
  let starting = false;

  function display() {
    const { view, route, following } = read();
    const active = run && !starting;
    if (!active && stick.dataset.steer) delete stick.dataset.steer;
    if (!active) compass.hidden = true;
    const visible = following && enabled.checked && !view.ended;
    const next = route?.next;
    const warning = next && !next.unlock && threshold(view, next.dir, pauseDoors.checked);
    const hide = !visible || (!active && !next);
    if (hide && document.activeElement === button) {
      mapControl().focus({ preventScroll: true });
    }
    button.hidden = hide;
    button.disabled = !active && !!next?.unlock;
    button.textContent = active ? 'Stop' : warning ? 'Cross' : 'Walk';
    button.title = active ? 'Stop here · Esc or any input'
      : next?.unlock ? 'Unlock by hand to continue'
        : [warning, route?.text, 'One turn per step'].filter(Boolean).join(' · ');
    button.setAttribute('aria-label', button.textContent + ' · ' + button.title);
    if (!hide && !active && route?.next && !route.next.unlock) {
      const room = route.name === 'Sleeping Quarters' ? 'Bunks' : route.name;
      const goal = route.duct ? 'Vent' : room;
      button.dataset.left = route.path.length + (fieldScreen.hidden ? ' left' : ' to ' + goal);
    } else delete button.dataset.left;
    const label = visible && !active ? reason || warning : '';
    caption.classList.toggle('paused', reason === 'Stopped');
    const line = label ? 'T' + pad(view.turn) + ' · ' + label : '';
    if (line && report) {
      if (caption.firstElementChild?.textContent !== line) {
        const link = action(line, () => review(view.turn), 'timeline');
        link.id = 'walk-review';
        link.title = 'Review this turn in Timeline · no turn';
        link.setAttribute('aria-label', line + ' · ' + link.title);
        caption.replaceChildren(link);
      }
    } else if (caption.textContent !== line || caption.childElementCount) caption.textContent = line;
    document.body.classList.toggle('walking', !!active);
    const screen = fieldScreen.hidden ? main : fieldScreen;
    if (active) screen.setAttribute('aria-busy', 'true');
    else screen.removeAttribute('aria-busy');
    tell?.({ moving: !!active, routed: !!active && run?.kind === 'route', reason: visible ? reason : '', recorded: report, warning: visible && warning || undefined });
  }

  function stop(message = '', recorded = false) {
    window.clearTimeout(timer);
    run = undefined;
    reason = message;
    report = recorded;
    display();
  }
  function ready() {
    const { view, following } = read();
    return enabled.checked && following && !view.ended && !document.hidden &&
      !document.querySelector('dialog[open]') && !!mapControl().getClientRects().length;
  }

  function mapVisible() {
    const rect = (deck.hidden ? grid : deck).getBoundingClientRect();
    const middle = (rect.top + rect.bottom) / 2;
    const visible = window.visualViewport;
    const top = visible?.offsetTop ?? 0;
    return rect.height > 0 && middle > top && middle < top + (visible?.height ?? innerHeight);
  }

  const passing = () => run?.kind === 'route' ? run.passing : undefined;

  function step(first: boolean) {
    if (!run || !ready() || !mapVisible()) return stop();
    const { view, route, available } = read();
    const dir = run.kind === 'route' ? route?.next?.dir : run.dir;
    if (!dir) return stop();
    // A thumb can turn after the previous stride checked its forward
    // path. Re-read the new threshold before committing that step.
    if (run.kind === 'pointer' && run.button === stick) {
      const warning = threshold(view, dir, pauseDoors.checked);
      if (warning) return stop(arrows[dir] + ' ' + warning + ' · Tap an arrow to cross.');
    }
    const block = stepBlocker(view.doors, view.player.pos, dir);
    if (block) return stop(obstacles[block]);
    const offered = available.find(({ action }) => action.type === 'MOVE' && action.dir === dir);
    if (!offered) return stop('Step unavailable');

    // A quick key tap is the usual immediate step. Show the Stop button
    // only once the player keeps holding through the initial delay.
    // Subsequent steps already have a Stop button. The render for
    // this step refreshes its route, label and live Field caption.
    const refresh = first || starting;
    starting = first && run.kind === 'key' && fieldScreen.hidden;
    reason = '';
    report = false;
    if (refresh) display();
    const startTime = performance.now();
    const fresh = send(offered);
    const after = read();
    if (!run || after.view.ended || after.view.turn === view.turn) return stop();
    const change = notice(view, after.view, after.field, fresh, passing());
    if (change) return stop((after.route?.arrived ? 'Here · ' : '') + change, true);
    if (after.route?.arrived || after.route?.duct?.exit || (passing() && visibleThreat(after.view))) return stop();
    const onward = run.kind === 'route' ? after.route?.next?.dir : run.dir;
    if (!onward) return stop('Route lost');
    const obstacle = stepBlocker(after.view.doors, after.view.player.pos, onward);
    if (obstacle) return stop(obstacles[obstacle]);
    const caution = threshold(after.view, onward, pauseDoors.checked);
    if (caution) return stop(arrows[onward] + ' ' + caution);

    // Include up to one display frame of synchronous painting in a
    // field stride. Never carry a delay or a missed step into the next.
    const paint = fieldScreen.hidden ? 0 : Math.min(16, performance.now() - startTime);
    const delay = starting ? holdTime : Math.ceil(strideTime - paint);
    timer = walkTimer(delay, () => step(false), () => {
      // A missed stride has no matching user gesture or station report.
      // Keep the destination and say how to resume on the Field controls.
      const resume = run?.kind === 'route' ? 'Choose Walk to resume.' : 'Release and try again.';
      stop(fieldScreen.hidden ? 'Stopped' : 'Stopped after a delay. ' + resume);
    });
  }

  function start(gesture: Gesture) {
    if (!ready() || run) return false;
    // A keyboard shortcut can start below the map. Bring it back once,
    // then let a deliberate scroll away interrupt the next step.
    if (fieldScreen.hidden && gesture.kind !== 'pointer' && (!mapVisible() || map.getBoundingClientRect().top < 0)) {
      map.closest('h2')!.scrollIntoView({ block: 'start' });
    }
    run = gesture;
    step(true);
    return true;
  }

  guardCommandPress(button, () => read().route);
  button.onclick = () => {
    if (run) return stop('Stopped');
    if (!button.hidden && !button.disabled) start({ kind: 'route' });
  };

  // Never scroll a held button away from a finger. Outside the chart's
  // viewport, a press remains the ordinary single step on release.
  const input = bindWalking(() => ready() && mapVisible(), () => run, start, () => stop('Stopped'), () => stop(),
    { stick, compass, grip });
  function reset() {
    input.cancelPress();
    stop();
  }
  enabled.addEventListener('change', reset);
  pauseDoors.addEventListener('change', reset);
  return {
    display, reset,
    listen(fn: NonNullable<typeof tell>) { tell = fn; },
    hold: input.hold,
    get enabled() { return enabled.checked; },
    set enabled(on: boolean) {
      if (enabled.checked === on) return;
      enabled.checked = on;
      enabled.dispatchEvent(new Event('change'));
    },
    get passing() { return passing(); },
    // One explicit choice, one stretch of a room route. A stop destroys
    // the gesture, including the list of expected changes of reach.
    passGroup(ids: readonly CrewId[]) {
      const { view, route } = read();
      if (!route || !('room' in route.goal) || route.duct || route.path.length < 3 || !route.next || route.next.unlock ||
          fieldScreen.hidden || view.ended || view.bloodTest.targetId || visibleThreat(view) || coldStrikeNext(view)) return;
      const group = view.crew.filter(m => !m.isPlayer && m.inSight && m.alive && !m.exposed && ids.includes(m.id));
      if (group.length !== ids.length || group.filter(m => !m.inReach).length < 2) return;
      const dir = route.next.dir;
      const current = () => {
        const now = read();
        return enabled.checked && now.following && now.view === view && now.route === route &&
          !threshold(view, dir, pauseDoors.checked);
      };
      if (!current()) return;
      return () => {
        if (current()) start({ kind: 'route', passing: ids });
      };
    },
    follow() {
      // A freshly set route can start right on a sill. Let the player
      // read the warning and deliberately choose Cross in that case.
      const next = read().route?.next;
      if (!next || next.unlock) return;
      if (threshold(read().view, next.dir, pauseDoors.checked)) return display();
      start({ kind: 'route' });
    },
  };
}
