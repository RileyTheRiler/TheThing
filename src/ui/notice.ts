import type { EnvironmentView } from '../sim/environment';
import { doorBetween, getRoomIdAt, stepCoord, tileIndex } from '../sim/map';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId, Direction } from '../sim/types';
import { labels } from './timeline';
import { contactChange, pad, position, type Entry } from './watch';

// A caution can describe only the near sill and contacts in current sight.
// Even a single visible parka cannot establish that the room is otherwise empty.
export function threshold(view: PlayerView, dir: Direction, pauseDoors: boolean) {
  const from = view.player.pos;
  const to = stepCoord(from, dir);
  const door = doorBetween(from, to);
  if (!door) return;
  if (view.doors[door.id] === 'CLOSED') return pauseDoors ? 'Closed door' : undefined;
  const room = getRoomIdAt(to);
  if (!room) return;
  const seen = view.crew.filter(m => !m.isPlayer && m.alive && m.inSight && m.pos && getRoomIdAt(m.pos) === room);
  if (seen.length === 1) return seen[0]!.name + ' in sight';
}

export function contacts(before: PlayerView, now: PlayerView, passing?: readonly CrewId[]) {
  const seen: CrewDossier[] = [];
  let close: CrewDossier | undefined, exposed: CrewDossier | undefined;
  for (const m of now.crew) {
    const change = contactChange(before, m);
    if (change === 'exposed') exposed ??= m;
    if (change === 'in sight') seen.push(m);
    else if (change === 'in reach' && !passing?.includes(m.id)) close ??= m;
  }
  return { seen, close, exposed };
}

export function coldStrikeNext(view: PlayerView) {
  return view.hypothermia.nextStrikeTurn === view.turn + 1;
}

export function trackLabel(track: PlayerView['tracks'][number]) {
  return track.tread + ' ' + position(track);
}

// Compare two public readings and the intervening receiver lines. The
// caption names one reason to look up. All simultaneous reports stay in
// the receiver and Timeline. A sighting can arrive without a log entry.
export function notice(before: PlayerView, now: PlayerView, field: EnvironmentView, lines: readonly Entry[], passing?: readonly CrewId[]) {
  if (now.ended) return 'Watch closed';
  if (before.player.hp !== now.player.hp) return 'HP ' + before.player.hp + ' → ' + now.player.hp;
  if (before.powerOn !== now.powerOn) return now.powerOn ? 'Power restored' : 'Power lost';
  if (now.hypothermia.lethalForPlayer && !before.hypothermia.lethalForPlayer) return 'Lethal cold';
  if (now.hypothermia.active && !before.hypothermia.active) return 'Hypothermia';
  if (coldStrikeNext(now)) return 'Cold strike next';
  if (before.mutiny !== now.mutiny && now.mutiny !== 'NONE') return 'Crew · ' + now.mutiny;
  if (before.bloodTest.phase !== now.bloodTest.phase) return 'Check sample';

  const fresh = lines.filter(e => e.turn === now.turn);
  const alert = fresh.find(e => e.category === 'Alerts');
  if (alert?.type) return alert.type === 'DOOR' ? 'Door breach' : labels[alert.type];
  if (now.station.stormActive !== before.station.stormActive) return now.station.stormActive ? 'Blizzard' : 'Storm clear';
  if (now.station.rescueEta !== before.station.rescueEta) {
    return now.station.rescueEta === null ? 'Check rescue' : 'Rescue T' + pad(now.station.rescueEta);
  }
  const { seen, close, exposed } = contacts(before, now, passing);
  if (exposed) return exposed.name + ' exposed';
  if (seen.length) return seen[0]!.name + (seen.length === 1 ? ' in sight' : ' + ' + (seen.length - 1) + ' in sight');
  if (close) return close.name + ' in reach';
  const report = fresh.find(e => e.channel !== 'SYSTEM' || e.category === 'Evidence');
  if (report?.partnerId) return 'Crew check-in';
  if (report?.type === 'EVIDENCE_FOUND') {
    const item = now.evidence.find(e => e.id === report.event?.evidenceId);
    if (item) return item.kind.replaceAll('_', ' ') + ' ' + position(item);
  }
  if (report) return report.type ? labels[report.type] : 'New report';

  const lit = new Set(field.visibleTiles.map(tileIndex));
  for (const door of field.doors) {
    if (!lit.has(tileIndex(door.a)) && !lit.has(tileIndex(door.b))) continue;
    if (door.state !== before.doors[door.id] || fresh.some(e => e.event?.doorId === door.id)) {
      return 'Door · ' + door.state;
    }
  }

  // Group a continuous trail by tread. Every boot print still appears on
  // the chart. The player's own steps never interrupt a walk.
  for (const tread of ['BLOOD', 'SNOW'] as const) {
    const track = now.tracks.find(t => !t.mine && t.tread === tread);
    if (track && !before.tracks.some(t => !t.mine && t.tread === tread)) return trackLabel(track);
  }
}
