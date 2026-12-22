import type { EnvironmentEventKind } from './environment';
import { DOOR_BY_ID } from './map';
import { getTrust, isRestrained } from './social';
import { getSpaceAt } from './topology';
import type { Coord, CrewId, SimEvent, SimState } from './types';

/**
 * Transfer contracts: a stable vocabulary over the existing engine, for shells and
 * ports that should not parse log messages.
 *
 * AUTHORITATIVE AND PRIVATE. These functions read ground truth, including silent
 * assimilations and moves MacReady never saw. Never send their output to a player
 * view; use getPlayerView for that.
 *
 * Everything is derived from SimState on demand. Nothing is stored, no RNG is drawn
 * and the state is never changed, so saves and seeded games are unaffected.
 */

// ---------------------------------------------------------------------------
// Ticks
// ---------------------------------------------------------------------------

/** A whole number of simulation steps. One tick is one engine turn; 0 is the start. */
export type Tick = number;

export function getTick(state: SimState): Tick {
  return state.turn;
}

// ---------------------------------------------------------------------------
// Events
// ---------------------------------------------------------------------------

export const CONTRACT_EVENT_TYPES = ['MOVE', 'NOISE', 'ASSIMILATE', 'ALERT', 'DISCOVER', 'TEST', 'ACCUSE'] as const;
export type ContractEventType = (typeof CONTRACT_EVENT_TYPES)[number];

export interface ContractEvent {
  /** Identity: the same for as long as the source record is kept, across saves. */
  id: string;
  tick: Tick;
  /** Order within the tick, from 0. Order only: use `id` to recognise an event. */
  seq: number;
  type: ContractEventType;
  /** The engine record this came from. */
  cause: SimEvent['type'] | EnvironmentEventKind | 'STEP';
  /** null when nobody did it, or the engine did not record who. */
  actorId: CrewId | null;
  targetId: CrewId | null;
  /** Topology space, or null when the engine did not record where. */
  spaceId: string | null;
  doorId: string | null;
  evidenceId: number | null;
  /** NOISE only: strength at the source (see getSoundReach). */
  loudness: number | null;
  /** ASSIMILATE only: true if the victim was taken, false if they fought it off. */
  succeeded: boolean | null;
}

export const LOUDNESS = { DUCT_CRAWL: 2, STRUGGLE: 4, SABOTAGE: 4, FIGHT: 6, DOOR_SMASHED: 6 } as const;

type Draft = Omit<ContractEvent, 'seq'>;

function draft(
  base: Pick<ContractEvent, 'id' | 'tick' | 'type' | 'cause'>,
  extra: Partial<Draft> = {},
): Draft {
  return {
    ...base,
    actorId: null,
    targetId: null,
    spaceId: null,
    doorId: null,
    evidenceId: null,
    loudness: null,
    succeeded: null,
    ...extra,
  };
}

const spaceIdAt = (c: Coord): string | null => getSpaceAt(c)?.id ?? null;

/**
 * Where an engine event happened. SimEvent has no position, so this uses the body
 * for a death and otherwise the whereabouts ledger, which names rooms but not
 * corridors and keeps recent turns only.
 */
function eventSpace(state: SimState, e: SimEvent): string | null {
  if (e.type === 'DEATH' && e.targetId) return spaceIdAt(state.crew[e.targetId].pos);
  const rooms = state.forensics.whereabouts.find((w) => w.turn === e.turn)?.rooms;
  if (!rooms || !e.actorId) return null;
  // A fighter killed by the counterattack is missing from the ledger; the other is not.
  const recorded = rooms[e.actorId];
  if (recorded !== undefined) return recorded;
  return (e.targetId && rooms[e.targetId]) ?? null;
}

/** Contract types for one engine event. Empty for events with no contract meaning. */
function translateSimEvent(state: SimState, e: SimEvent, index: number): Draft[] {
  const id = `sim:${index}`;
  const at = { actorId: e.actorId ?? null, targetId: e.targetId ?? null, spaceId: eventSpace(state, e) };
  const make = (type: ContractEventType, extra: Partial<Draft> = {}): Draft =>
    draft({ id: type === 'NOISE' ? `${id}:noise` : id, tick: e.turn, type, cause: e.type }, { ...at, ...extra });

  switch (e.type) {
    case 'MOVE':
      return [make('MOVE')];
    case 'VENT': {
      const noise = make('NOISE', { loudness: LOUDNESS.DUCT_CRAWL });
      // A snag in the duct makes a noise but goes nowhere.
      return e.message.includes('snags') ? [noise] : [make('MOVE'), noise];
    }
    case 'ASSIMILATION':
      return e.message.includes('silently assimilated')
        ? [make('ASSIMILATE', { succeeded: true })]
        : [make('ASSIMILATE', { succeeded: false }), make('NOISE', { loudness: LOUDNESS.STRUGGLE })];
    case 'ATTACK':
      return [make('NOISE', { loudness: LOUDNESS.FIGHT })];
    case 'SABOTAGE': {
      const noise = make('NOISE', { loudness: LOUDNESS.SABOTAGE });
      // A power cut alarms everyone; a wrecked radio is only found later.
      return e.message.includes('radio') ? [noise] : [make('ALERT'), noise];
    }
    case 'THERMAL':
    case 'DEATH':
    case 'MUTINY':
      return [make('ALERT')];
    case 'OBSERVE':
      // Crew check-ins are logged as OBSERVE too; only MacReady's are findings.
      return e.actorId === 'macready' ? [make('DISCOVER')] : [];
    case 'INTERROGATE':
    case 'TELL':
    case 'CONTRADICTION':
      return [make('DISCOVER')];
    case 'BLOOD_TEST_START':
    case 'BLOOD_TEST_HEAT':
    case 'BLOOD_TEST_RESULT':
      return [make('TEST')];
    case 'ACCUSE':
      return [make('ACCUSE')];
    case 'REPAIR':
    case 'RESTRAIN':
    case 'GAME_END':
      return [];
  }
}

export interface EventQuery {
  /** First tick to include (default 0). */
  fromTick?: Tick;
}

/**
 * The game so far as contract events, ordered by tick then `seq`.
 *
 * Within a tick, engine events keep their log order, then crew steps follow
 * `crewOrder`, then door and evidence events keep theirs. The engine keeps separate
 * logs, so the order between those three groups is fixed but not causal.
 *
 * How far back it reaches depends on the source: engine events last the whole game,
 * crew steps last FOOTPRINT_TTL turns, and door and evidence events are the most
 * recent MAX_ENVIRONMENT_EVENTS. Crew crawling through ducts are not recorded.
 */
export function getContractEvents(state: SimState, query: EventQuery = {}): ContractEvent[] {
  const from = query.fromTick ?? 0;
  const drafts: Draft[] = [];

  state.events.forEach((e, index) => {
    if (e.turn >= from) drafts.push(...translateSimEvent(state, e, index));
  });

  const rank = new Map(state.crewOrder.map((id, i) => [id, i]));
  const steps = state.environment.footprints
    // MacReady's own steps are already MOVE events in the engine log.
    .filter((f) => f.makerId !== 'macready' && f.turn >= from)
    .sort((a, b) => a.turn - b.turn || rank.get(a.makerId)! - rank.get(b.makerId)!);
  for (const f of steps) {
    drafts.push(
      draft(
        { id: `step:${f.turn}:${f.makerId}`, tick: f.turn, type: 'MOVE', cause: 'STEP' },
        { actorId: f.makerId, spaceId: spaceIdAt(f) },
      ),
    );
  }

  for (const e of state.environment.events) {
    if (e.turn < from) continue;
    const type = e.kind === 'DOOR_BROKEN' ? 'NOISE' : e.kind === 'EVIDENCE_FOUND' ? 'DISCOVER' : null;
    if (!type) continue;
    // The log is trimmed from the front, so an index would not be a stable id.
    const subject = e.doorId ?? e.evidenceId;
    const door = e.doorId ? DOOR_BY_ID[e.doorId] : undefined;
    const pos = e.pos ?? door?.b;
    drafts.push(
      draft(
        { id: `env:${e.turn}:${e.kind}:${subject}`, tick: e.turn, type, cause: e.kind },
        {
          actorId: e.actorId ?? (type === 'DISCOVER' ? 'macready' : null),
          spaceId: pos ? spaceIdAt(pos) : null,
          doorId: e.doorId ?? null,
          evidenceId: e.evidenceId ?? null,
          loudness: type === 'NOISE' ? LOUDNESS.DOOR_SMASHED : null,
        },
      ),
    );
  }

  // Array.sort is stable, so each tick keeps the group order above.
  drafts.sort((a, b) => a.tick - b.tick);
  let tick = -1;
  let seq = 0;
  return drafts.map((d) => {
    seq = d.tick === tick ? seq + 1 : 0;
    tick = d.tick;
    return { ...d, seq };
  });
}

// ---------------------------------------------------------------------------
// Expiring triggers
// ---------------------------------------------------------------------------

/** Ticks each event type stays live as a trigger. Types not listed never trigger. */
export const TRIGGER_LIFETIME: Readonly<Partial<Record<ContractEventType, number>>> = {
  NOISE: 2,
  ALERT: 4,
  ACCUSE: 4,
};

/** A recent event something could still react to. Live while startTick <= tick < expiresTick. */
export interface ExpiringTrigger {
  /** The id of the event that raised it. */
  id: string;
  type: ContractEventType;
  startTick: Tick;
  expiresTick: Tick;
  event: ContractEvent;
}

/** Triggers live at the current tick, oldest first. Rebuilt from history, never saved. */
export function getActiveTriggers(state: SimState): ExpiringTrigger[] {
  const now = getTick(state);
  const longest = Math.max(...Object.values(TRIGGER_LIFETIME));
  const out: ExpiringTrigger[] = [];
  for (const event of getContractEvents(state, { fromTick: now - longest + 1 })) {
    const lifetime = TRIGGER_LIFETIME[event.type];
    if (lifetime === undefined) continue;
    const expiresTick = event.tick + lifetime;
    if (now < expiresTick) out.push({ id: event.id, type: event.type, startTick: event.tick, expiresTick, event });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Actor order
// ---------------------------------------------------------------------------

/**
 * Who the engine will call on next tick, in order: MacReady, then the crew in
 * `crewOrder`. The dead and the tied up are skipped, except an exposed Thing, whom
 * ropes do not hold. Someone killed earlier in the tick loses their turn.
 */
export function getActorOrder(state: SimState): CrewId[] {
  if (state.ended) return [];
  const crew = state.crewOrder.filter((id) => {
    const member = state.crew[id];
    return !member.isPlayer && member.alive && (member.exposed || !isRestrained(state, id));
  });
  return ['macready', ...crew];
}

// ---------------------------------------------------------------------------
// Directed trust
// ---------------------------------------------------------------------------

/** How far `observerId` trusts `subjectId`, 0–100. The reverse is a separate edge. */
export interface TrustEdge {
  observerId: CrewId;
  subjectId: CrewId;
  trust: number;
}

/**
 * Every pair's trust, both ways, in `crewOrder`. Private like the rest of this file:
 * MacReady reads only the crew's overall mood (PlayerView.crewMood).
 */
export function getDirectedTrust(state: SimState): TrustEdge[] {
  return state.crewOrder.flatMap((observerId) =>
    state.crewOrder
      .filter((subjectId) => subjectId !== observerId)
      .map((subjectId) => ({ observerId, subjectId, trust: getTrust(state, observerId, subjectId) })),
  );
}
