import { stepBlocker } from '../sim/environment';
import { stepCoord, tileIndex } from '../sim/map';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { portrait } from './cast';
import { arrows, bearings } from './field';
import { threshold } from './notice';
import { type FieldDesk, type FieldReading, contact, seenCrew } from './field-data';
import { link } from './sheet';
import type { Entry } from './watch';

const strike = /^(.+) attacks (.+) \([^)]*, (\w+)\) for (\d+) dmg\.$/;

// The receiver keeps the full resolution. Read the already reported
// result for the compact fight caption. Unknown formats pass through.
export function reportText(entry: Entry) {
  if (entry.type === 'TELL') return entry.message.replace(/^(Observed|Under questioning): /, '');
  if (entry.type === 'INTERROGATE') return entry.message.replace(/ \([^()]*=\d+\)(?=[.!]?$)/, '');
  if (entry.type === 'OBSERVE' && entry.message.endsWith(' (behavior appears normal).')) {
    return 'Nothing unusual stands out.';
  }
  if (entry.type !== 'ATTACK') return entry.message;
  const hit = strike.exec(entry.message);
  if (!hit) return entry.message;
  const [, actor, target, result, damage] = hit;
  if (result === 'MISS') return actor + ' misses ' + target + '.';
  return actor + ' hits ' + target + ' for ' + damage + ' HP.';
}

export function bulletinText(view: PlayerView, entry: Entry) {
  if (entry.type === 'DEATH') {
    const subject = contact(view, entry.subjectId);
    const death = view.deathReports.find(d => d.victimId === subject?.id && d.turn === entry.turn);
    if (subject && death) return subject.name + ' found dead · ' + death.location.roomName;
  }
  return entry.event?.message ?? reportText(entry);
}

// A report about another fight can arrive first. Only the public
// attack target or an explicit mention can identify our own incident.
export function incoming(lines: readonly Entry[], view: PlayerView) {
  const me = view.crew.find(m => m.isPlayer);
  if (!me) return [];
  const attacks = lines.filter(e => (e.type === 'ATTACK' && e.subjectId === me.id) ||
    (e.type === 'ASSIMILATION' && e.message.startsWith(me.name + ' ')));
  // A miss must not displace a reported hit in the one-line space.
  // The full transmission stays in chronological order in Timeline.
  const missed = (e: Entry) => strike.exec(e.message)?.[3] === 'MISS';
  return attacks.sort((a, b) => Number(missed(a)) - Number(missed(b)));
}

// A weather change can coincide with a death. Prefer the urgent
// report in both the one-line caption and a speaker's reply.
export function urgentReport(lines: readonly Entry[]) {
  return lines.find(e => e.type === 'ATTACK' || e.type === 'ASSIMILATION')
    ?? lines.find(e => e.type === 'DEATH' || e.type === 'MUTINY')
    ?? lines.find(e => e.type === 'THERMAL')
    ?? lines.find(e => e.category === 'Alerts');
}

export function finalContact({ view, recent }: FieldReading) {
  if (!view.ended) return;
  const me = view.crew.find(m => m.isPlayer);
  const own = view.deathReports.find(d => d.victimId === me?.id);
  if (own?.witnessed && own.cause) return own.cause;
  const event = [...recent].reverse().find(e => {
    switch (view.endReason) {
      case 'MACREADY_DEAD': return (e.type === 'ATTACK' && e.subjectId === me?.id) || e.type === 'THERMAL';
      case 'MACREADY_ASSIMILATED': return e.type === 'ASSIMILATION';
      case 'MACREADY_RESTRAINED': return e.type === 'MUTINY';
      case 'FROZEN_OUTPOST': return e.type === 'THERMAL';
      default: return false;
    }
  });
  return event && reportText(event);
}

function fighters(data: FieldReading, live: boolean, target?: CrewDossier) {
  const meter = document.createElement('div');
  meter.className = 'fighters';
  function side(who: CrewDossier, life: number | null, full: number) {
    const group = document.createElement('div');
    group.dataset.side = who.isPlayer ? 'player' : 'contact';
    const face = document.createElement('span');
    face.className = 'photo';
    portrait(face, who.id);
    const label = document.createElement('strong');
    label.textContent = who.isPlayer ? 'You' : who.name;
    const injury = data.injuries.find(hit => hit.id === who.id);
    if (injury && life !== null) {
      // Net visible health change includes counters. Don't attribute
      // the entire change to a single attacker in a crowded room.
      const loss = document.createElement('small');
      loss.textContent = '−' + (injury.from - injury.to);
      loss.setAttribute('aria-label', 'Lost ' + (injury.from - injury.to) + ' HP in all');
      label.append(loss);
    }
    const value = document.createElement('span');
    value.textContent = life === null ? 'Out of reach' : life + '/' + full + ' HP';
    group.append(face, label, value);
    if (life !== null) {
      const strip = document.createElement('i');
      strip.style.setProperty('--health', 100 * life / full + '%');
      strip.style.setProperty('--hearts', String(full));
      if (live && injury) {
        strip.className = 'impact';
        strip.style.setProperty('--loss', 100 * (injury.from - injury.to) / full + '%');
      }
      group.append(strip);
    }
    meter.append(group);
  }
  const { crew, player } = data.view;
  const me = crew.find(m => m.isPlayer);
  if (me) side(me, player.hp, player.maxHp);
  if (target) side(target, target.hp, target.maxHp);
  return meter;
}

// A route step or the adjacent tile just vacated is a concrete alternative
// to striking. Never suggest the destination is safe or continue a walk.
function singleStep(desk: FieldDesk, { view, walk, available }: FieldReading) {
  const routed = walk && !walk.arrived;
  const previous = !routed && desk.sighting(view.turn - 1)?.pos;
  const next = available.find(({ action }) => action.type === 'MOVE' &&
    (routed ? action.dir === walk.next?.dir :
      previous && tileIndex(stepCoord(view.player.pos, action.dir)) === tileIndex(previous)));
  if (!next || next.action.type !== 'MOVE') return;
  const dir = next.action.dir;
  if (stepBlocker(view.doors, view.player.pos, dir)) return;
  const sill = threshold(view, dir, true);
  const target = routed ? (walk.duct ? 'To vent' : 'To ' + walk.name) : 'Back one step';
  return desk.order('step', 'Step ' + bearings[dir] + ' ' + arrows[dir], next, sill || target);
}

// Only compress a pair of opposed public strikes. Don't infer who
// countered or treat an unreported strike as a miss.
function duel(lines: Entry[], player?: CrewDossier, target?: CrewDossier) {
  if (!player || !target || lines.length !== 2) return;
  const reports = lines.map(e => e.type === 'ATTACK' ? strike.exec(e.message) : null);
  const mine = reports.find(hit => hit && hit[1] === player.name && hit[2] === target.name);
  const theirs = reports.find(hit => hit && hit[1] === target.name && hit[2] === player.name);
  if (!mine || !theirs) return;
  const name = target.name;
  const iMiss = mine[3] === 'MISS', theyMiss = theirs[3] === 'MISS';
  const text = iMiss === theyMiss ? 'You and ' + name + (iMiss ? ' both miss.' : ' trade hits.')
    : iMiss ? 'You miss. ' + name + ' hits.' : 'You hit. ' + name + ' misses.';
  return { text, hint: iMiss || theyMiss ? 'A miss can draw a counterattack.' : 'Losses include any counterattacks.' };
}

export function encounter(desk: FieldDesk, talk: (id: CrewId) => void, id?: CrewId, live = false) {
  const { read, show, close, leave, order } = desk;
  const data = read();
  const { view, available, recent } = data;
  if (view.ended) return;
  const nearby = view.crew.filter(m => !m.isPlayer && m.inSight && m.exposed && m.alive && !m.restrained);
  const target = nearby.find(m => m.id === id) ?? nearby.find(m => m.inReach && m.id === data.selected?.id)
    ?? nearby.find(m => m.inReach) ?? nearby[0];
  const hit = target && available.find(o => o.action.type === 'ATTACK' && o.action.targetId === target.id);
  // Only an explicit choice of opponent changes the terminal target.
  // An automatic alert can frame a threat without switching an order.
  if (!live && id && target?.id === id && hit) desk.choose(id);
  const test = recent.find(e => e.type === 'BLOOD_TEST_RESULT');
  const positive = test && contact(view, test.subjectId)?.bloodTest?.verdict === 'THING';
  const scuffle = recent.filter(e => e.type === 'ATTACK' || e.type === 'ASSIMILATION');
  const personal = incoming(scuffle, view);
  const player = view.crew.find(m => m.isPlayer);
  // Keep the player's exchange together. An unrelated fight can
  // otherwise fill a phone screen before you see your own attacker.
  const own = scuffle.filter(e => personal.includes(e) ||
    (player && e.type === 'ATTACK' && strike.exec(e.message)?.[1] === player.name));
  const shown = own.length ? own : scuffle.slice(0, 1);
  const other = scuffle.length - shown.length;
  const ambush = shown.some(e => e.type === 'ASSIMILATION' && (!target || target.id === e.subjectId));
  // A counterattack and a separate emergency can arrive with the result.
  const alert = urgentReport(recent.filter(e => !scuffle.includes(e)));
  const extra = alert && bulletinText(view, alert);
  const power = alert?.type === 'SABOTAGE' && extra?.startsWith('Power cuts out');
  const reaction = positive ? test.message.replace(/^POSITIVE! /, '') : test?.message;
  // A reported strike and the change on the HP strip are different
  // readings. Keep totals on the strips and individual hits in Timeline.
  const exchange = duel(own, player, target);
  const blows = exchange ? [exchange.text] : shown.map(reportText);
  const words = [reaction, ...blows, power ? 'Power cuts out.' : extra].filter(Boolean);
  const step = singleStep(desk, data);
  const alone = hit && target && !seenCrew(view).some(m => m.id !== target.id && m.inReach);
  show({
    kind: 'fight', title: positive ? 'Positive test' : ambush ? 'Ambush' : target ? target.name + ' exposed' : 'Combat',
    tag: nearby.length > 1 ? nearby.length + ' threats in sight'
      : alone ? 'No one else in reach' : 'Danger',
    alert: true, opponent: target?.id, extra: fighters(data, live, target),
    sub: exchange?.hint,
    message: words.join('\n') || (hit ? 'Close enough to strike.' : 'Out of reach. Look before moving closer.'),
    tip: step ? 'One step takes time. You can still be hit.' : undefined,
    choices: [
      target && order('fight', 'Attack ' + target.name, hit, 'They can hit back', 'risk'),
      step,
      ...nearby.filter(m => m !== target).map(m => link('face-' + m.id, 'Face ' + m.name,
        () => encounter(desk, talk, m.id), m.inReach ? 'In reach' : 'Out of reach')),
      link('move', 'Back to map', close, 'Pick a step'),
      target?.inReach && link('speak', 'Talk', () => talk(target.id)),
      link('record', 'Full report', leave(() => desk.review(view.turn)),
        other ? other === 1 ? '1 more exchange' : other + ' more exchanges' : undefined),
    ],
  });
}
