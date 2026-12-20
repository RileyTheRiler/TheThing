import { manhattan, tileIndex } from '../sim/map';
import type { Coord } from '../sim/types';
import { action, el } from './paper';
import { beforeOrder } from './orderfile';
import { pad, type WatchFix } from './watch';

// The recorder knows the public order, not its effect. Keep simultaneous
// readings separate from log entries and causal claims.
export function showOrder(panel: HTMLElement, reading?: WatchFix) {
  if (panel.hidden || !reading || (!reading.command && !reading.rescue)) return;
  const row = el('div', '', 'recon-order');
  if (reading.command) row.append(el('b', 'Order / ' + reading.command));
  else if (reading.rescue) row.append(el('b', 'On tape · Rescue ' + reading.rescue.text));
  if (reading.file) row.append(beforeOrder(reading.file));
  if (reading.changes.length) row.append('Same turn · ' + reading.changes.join(' · '));
  panel.querySelector('h3')!.after(row);
}

// Each stroke is a recorded walking step. An intake transfer, a gap or
// a later visit cannot complete a line. Only the jump controls look ahead.
export function recordedPath(readings: ReadonlyMap<number, WatchFix>, turn: number) {
  const trail: Coord[][] = [];
  const stops: Coord[] = [];
  let previous: number | undefined, next: number | undefined;
  let vents = 0;
  const first = readings.keys().next().value!;
  const here = tileIndex(readings.get(turn)!.pos);
  for (const [t, { pos, kind }] of readings) {
    const from = readings.get(t - 1)?.pos;
    if (from && tileIndex(from) === tileIndex(pos)) continue;
    if (t > turn) {
      next = t;
      break;
    }
    if (t < turn && tileIndex(pos) !== here) previous = t;
    if (from && kind === 'MOVE' && manhattan(from, pos) === 1) trail.push([from, pos]);
    else {
      stops.push(pos);
      if (kind === 'VENT_MOVE') vents++;
    }
  }
  return { trail, stops, first, previous, next, vents };
}

export function routeCaption(caption: HTMLElement, route: ReturnType<typeof recordedPath>,
  turn: number, go: (t: number) => void) {
  const { trail, first, previous, next, vents } = route;
  const key = el('aside', '', 'route-key');
  key.append(el('b', 'Recorded positions · T' + pad(first) + (turn > first ? '–T' + pad(turn) : '')));
  const walk = trail.length ? 'Walking path' : 'No recorded steps';
  key.append(el('strong', walk, trail.length ? 'walked' : ''));
  if (vents) key.append(' · ' + vents + (vents === 1 ? ' vent transfer' : ' vent transfers'));
  key.append(el('small', '● Crew in sight   ◎ Shared tile   + Vent'));
  caption.append(key);
  if (previous === undefined && next === undefined) return;
  const links = el('nav', '', 'route-links');
  links.setAttribute('aria-label', 'Position changes');
  for (const t of [previous, next]) {
    if (t === undefined) continue;
    const button = action(t < turn ? '← Prev T' + pad(t) : 'Next T' + pad(t) + ' →', () => go(t));
    button.dataset.fix = String(t);
    button.setAttribute('aria-label', (t < turn ? 'Previous' : 'Next') + ' position, turn ' + t);
    links.append(button);
  }
  caption.prepend(links);
}
