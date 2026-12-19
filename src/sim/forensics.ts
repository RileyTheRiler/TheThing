import { disciplinedLie } from './adversary';
import { isSnowyRoom, playerVisibleTiles } from './environment';
import { DIR_DELTAS, getLocalTemperature, getRoomIdAt, inSameRoomOrAdjacent, ROOM_BY_ID, tileIndex } from './map';
import { resolve2d6, type SeededRng } from './rng';
import type {
  Contradiction,
  CrewId,
  CrewMember,
  CrewStatement,
  ForensicsState,
  PhysicalClue,
  PhysicalClueKind,
  Roll2d6Result,
  RoomId,
  SimState,
  WhereaboutsSnapshot,
} from './types';

/** Local air temperature (°C) at or below which human breath condenses into visible vapor. */
export const BREATH_VAPOR_THRESHOLD = 0;
/** How many past turns of whereabouts the station "remembers" for interrogation. */
export const WHEREABOUTS_WINDOW = 12;
/** How far back (in recorded turns) an interrogation can ask about. */
export const INTERROGATION_LOOKBACK = 5;

export const SUSPICION_BREATH_ANOMALY = 25;
export const SUSPICION_BREATH_CLEAR = 10;
export const SUSPICION_SLIP = 15;
export const SUSPICION_SOLO_CONTRADICTION = 25;
export const SUSPICION_TESTIMONY_CONTRADICTION = 12;
export const SUSPICION_CONSISTENT = 5;

export function createEmptyForensics(): ForensicsState {
  return {
    whereabouts: [],
    statements: [],
    contradictions: [],
    tells: [],
    lastInterrogatedTurn: {},
    physical: [],
  };
}

function clampSuspicion(value: number): number {
  return Math.max(0, Math.min(100, value));
}

function roomLabel(room: RoomId | null): string {
  return room ? ROOM_BY_ID[room].name : 'the corridors';
}

// ---------------------------------------------------------------------------
// Whereabouts ledger
// ---------------------------------------------------------------------------

/** Records the end-of-turn room of every living crew member. Consumes no RNG. */
export function recordWhereabouts(state: SimState): void {
  const rooms: Partial<Record<CrewId, RoomId | null>> = {};
  for (const id of state.crewOrder) {
    const member = state.crew[id];
    if (member.alive) {
      rooms[id] = getRoomIdAt(member.pos);
    }
  }
  const ledger = state.forensics.whereabouts;
  const last = ledger[ledger.length - 1];
  if (last && last.turn === state.turn) {
    last.rooms = rooms;
  } else {
    ledger.push({ turn: state.turn, rooms });
  }
  while (ledger.length > WHEREABOUTS_WINDOW) {
    ledger.shift();
  }
}

function findSnapshot(state: SimState, turn: number): WhereaboutsSnapshot | null {
  return state.forensics.whereabouts.find((s) => s.turn === turn) ?? null;
}

// ---------------------------------------------------------------------------
// Biological tells: breath vapor
// ---------------------------------------------------------------------------

export interface BreathVaporResult {
  targetId: CrewId;
  localTemp: number;
  /** True when the room is cold enough for breath to show at all. */
  applicable: boolean;
  /** True when visible vapor was seen. A cold room with no vapor is an anomaly. */
  vaporVisible: boolean;
}

/**
 * Pure, RNG-free breath-vapor check. In rooms at or below BREATH_VAPOR_THRESHOLD,
 * a warm human lung fogs the air; an imitation running cold does not.
 */
export function checkBreathVapor(state: SimState, targetId: CrewId): BreathVaporResult {
  const target = state.crew[targetId];
  const localTemp = getLocalTemperature(state.stationTemp, target.pos);
  const applicable = target.alive && localTemp <= BREATH_VAPOR_THRESHOLD;
  return {
    targetId,
    localTemp,
    applicable,
    vaporVisible: applicable && !target.infected,
  };
}

// ---------------------------------------------------------------------------
// Linguistic forensics: slip tells
// ---------------------------------------------------------------------------

export const SLIP_TELLS: readonly string[] = [
  '{name} answers to their own name half a beat late.',
  "{name} retells last night's card game, but gets who won wrong.",
  '{name} speaks in complete, tidy sentences with no "uh" or "y\'know".',
  '{name} repeats your question back word for word before answering.',
  "{name} can't recall the name of the dog they fed that morning.",
  '{name} laughs at the joke a moment after everyone else stops.',
  '{name} uses the station call sign nobody has said out loud in weeks.',
  '{name} describes the cold outside without once mentioning being cold.',
];

function recordSlip(state: SimState, rng: SeededRng, target: CrewMember, context: string): void {
  const detail = rng.pick(SLIP_TELLS).replace('{name}', target.name);
  target.suspicion = clampSuspicion(target.suspicion + SUSPICION_SLIP);
  state.forensics.tells.push({
    turn: state.turn,
    targetId: target.id,
    kind: 'LINGUISTIC_SLIP',
    detail,
  });
  state.events.push({
    turn: state.turn,
    type: 'TELL',
    actorId: 'macready',
    targetId: target.id,
    message: `${context}: ${detail}`,
  });
}

/**
 * Forensic layer applied on top of the base OBSERVE roll.
 * - Breath vapor is checked every time (no roll needed; it's physics).
 * - A passed observation of a Thing also yields a deterministic linguistic slip.
 */
export function applyObserveForensics(
  state: SimState,
  rng: SeededRng,
  target: CrewMember,
  roll: Roll2d6Result,
): void {
  const vapor = checkBreathVapor(state, target.id);
  if (vapor.applicable) {
    const temp = vapor.localTemp.toFixed(1);
    if (vapor.vaporVisible) {
      target.suspicion = clampSuspicion(target.suspicion - SUSPICION_BREATH_CLEAR);
      state.events.push({
        turn: state.turn,
        type: 'TELL',
        actorId: 'macready',
        targetId: target.id,
        message: `${target.name}'s breath fogs in the ${temp}°C air.`,
      });
    } else {
      target.suspicion = clampSuspicion(target.suspicion + SUSPICION_BREATH_ANOMALY);
      const detail = `No vapor from ${target.name}'s breath at ${temp}°C.`;
      state.forensics.tells.push({
        turn: state.turn,
        targetId: target.id,
        kind: 'BREATH_VAPOR',
        detail,
      });
      state.events.push({
        turn: state.turn,
        type: 'TELL',
        actorId: 'macready',
        targetId: target.id,
        message: detail,
      });
    }
  }

  if (roll.passed && target.infected) {
    recordSlip(state, rng, target, 'Observed');
  }
}

// ---------------------------------------------------------------------------
// Interrogation
// ---------------------------------------------------------------------------

/** True when the speaker's real whereabouts on that turn would draw attention. */
function isIncriminating(state: SimState, speaker: CrewId, snapshot: WhereaboutsSnapshot): boolean {
  const room = snapshot.rooms[speaker];
  if (room === undefined || room === null || room === 'generator') return true;
  const withOthers = (Object.keys(snapshot.rooms) as CrewId[]).some(
    (id) => id !== speaker && snapshot.rooms[id] === room,
  );
  if (!withOthers) return true;
  return state.events.some(
    (e) =>
      e.turn === snapshot.turn &&
      e.actorId === speaker &&
      (e.type === 'ASSIMILATION' || e.type === 'SABOTAGE'),
  );
}

function truthfulCompanions(speaker: CrewId, snapshot: WhereaboutsSnapshot): CrewId[] {
  const room = snapshot.rooms[speaker];
  if (room === undefined || room === null) return [];
  return (Object.keys(snapshot.rooms) as CrewId[]).filter(
    (id) => id !== speaker && snapshot.rooms[id] === room,
  );
}

const STATEMENT_OPENERS: readonly string[] = [
  'Look, I already went over this.',
  "I don't see what this has to do with anything.",
  'Fine. Ask me anything.',
  'You want to know where I was?',
  'Same as everybody else.',
];

function buildStatementText(
  rng: SeededRng,
  state: SimState,
  aboutTurn: number,
  room: RoomId | null,
  companions: CrewId[],
): string {
  const opener = rng.pick(STATEMENT_OPENERS);
  const ago = Math.max(1, state.turn - aboutTurn);
  const when = ago === 1 ? 'Last shift' : `${ago} shifts back`;
  const where = room ? `I was in the ${ROOM_BY_ID[room].name}` : 'I was walking the corridors';
  const who =
    companions.length === 0
      ? 'by myself'
      : `with ${companions.map((id) => state.crew[id].name).join(' and ')}`;
  return `"${opener} ${when} ${where}, ${who}."`;
}

/** Finds contradictions that the new statement creates against what MacReady knows. */
export function detectContradictions(state: SimState, statement: CrewStatement): Contradiction[] {
  const found: Contradiction[] = [];
  const s = statement.speakerId;
  const speakerName = state.crew[s].name;
  const t = statement.aboutTurn;
  const R = statement.claimedRoom;

  // SELF: the speaker changed their story about the same turn.
  const priorSelf = state.forensics.statements.find(
    (p) => p !== statement && p.speakerId === s && p.aboutTurn === t && p.claimedRoom !== R,
  );
  if (priorSelf) {
    found.push({
      turn: state.turn,
      kind: 'SELF',
      aboutTurn: t,
      crewIds: [s],
      message: `${speakerName} first said ${roomLabel(priorSelf.claimedRoom)}, now says ${roomLabel(R)} (turn ${t}).`,
    });
  }

  // WITNESS: MacReady saw who was (and wasn't) in his own room on that turn.
  const snapshot = findSnapshot(state, t);
  if (snapshot) {
    const playerRoom = snapshot.rooms.macready;
    const actualRoom = snapshot.rooms[s];
    if (playerRoom !== undefined && playerRoom !== null) {
      const claimsPlayerRoom = R === playerRoom;
      const wasInPlayerRoom = actualRoom === playerRoom;
      if (claimsPlayerRoom !== wasInPlayerRoom) {
        found.push({
          turn: state.turn,
          kind: 'WITNESS',
          aboutTurn: t,
          crewIds: [s],
          message: wasInPlayerRoom
            ? `${speakerName} claims ${roomLabel(R)}, but MacReady saw them in the ${roomLabel(playerRoom)} (turn ${t}).`
            : `${speakerName} claims the ${roomLabel(R)}, but MacReady was there and they weren't (turn ${t}).`,
        });
      }
    }
    if (
      !found.some((c) => c.kind === 'WITNESS') &&
      statement.claimedCompanions.includes('macready') &&
      (playerRoom === undefined || playerRoom === null || playerRoom !== R)
    ) {
      found.push({
        turn: state.turn,
        kind: 'WITNESS',
        aboutTurn: t,
        crewIds: [s],
        message: `${speakerName} says MacReady was with them in ${roomLabel(R)}. He wasn't (turn ${t}).`,
      });
    }
  }

  // TESTIMONY: two crew accounts about the same turn that cannot both be true.
  const testimonyPartners = new Set<CrewId>();
  for (const prior of state.forensics.statements) {
    if (prior === statement || prior.speakerId === s || prior.aboutTurn !== t) continue;
    const speakerNamesPrior = statement.claimedCompanions.includes(prior.speakerId);
    const priorNamesSpeaker = prior.claimedCompanions.includes(s);
    if ((speakerNamesPrior || priorNamesSpeaker) && prior.claimedRoom !== R) {
      testimonyPartners.add(prior.speakerId);
    }
  }
  for (const other of testimonyPartners) {
    found.push({
      turn: state.turn,
      kind: 'TESTIMONY',
      aboutTurn: t,
      crewIds: [s, other],
      message: `${speakerName} and ${state.crew[other].name} disagree about where they were together (turn ${t}).`,
    });
  }

  // PHYSICAL: a trace MacReady watched them leave puts them somewhere else.
  const clue = physicalClash(state, statement);
  if (clue) found.push(physicalContradiction(state, clue, statement));

  return found;
}

/**
 * INTERROGATE: 2d6 + (influence - 2) vs 8.
 * - MISS: the target stonewalls; paranoia rises.
 * - PARTIAL+: the target gives a statement about a recent turn. Humans tell the truth;
 *   Things lie whenever the truth would incriminate them.
 * - CRITICAL against a Thing: it also lets a linguistic slip through.
 * Every new statement is cross-checked for contradictions, which drive suspicion.
 */
export function interrogate(state: SimState, rng: SeededRng, targetId: CrewId): boolean {
  const player = state.crew.macready;
  const target = state.crew[targetId];
  if (!player.alive || !target || !target.alive || target.isPlayer) return false;
  if (!inSameRoomOrAdjacent(player.pos, target.pos)) return false;

  state.forensics.lastInterrogatedTurn[targetId] = state.turn;
  const roll = resolve2d6(rng, player.stats.influence - 2, 8);

  if (roll.outcome === 'MISS') {
    state.paranoia = Math.min(100, state.paranoia + 2);
    state.events.push({
      turn: state.turn,
      type: 'INTERROGATE',
      actorId: 'macready',
      targetId,
      message: `${target.name} won't talk (2d6+${roll.modifier}=${roll.total}).`,
    });
    return true;
  }

  const candidates = state.forensics.whereabouts
    .filter((snap) => snap.turn < state.turn && snap.rooms[targetId] !== undefined)
    .slice(-INTERROGATION_LOOKBACK);
  if (candidates.length === 0) {
    state.events.push({
      turn: state.turn,
      type: 'INTERROGATE',
      actorId: 'macready',
      targetId,
      message: `${target.name} shrugs. Nothing has happened yet worth accounting for.`,
    });
    return true;
  }

  const snapshot = rng.pick(candidates);
  let claimedRoom = snapshot.rooms[targetId] ?? null;
  let claimedCompanions = truthfulCompanions(targetId, snapshot);

  if (target.infected && isIncriminating(state, targetId, snapshot)) {
    // Classic mode: plan.rooms equals every room but the real one and the Generator.
    const plan = disciplinedLie(state, targetId, snapshot.turn, claimedRoom, snapshot.rooms.macready);
    claimedRoom = plan.fixedRoom ?? rng.pick(plan.rooms);
    const living = state.crewOrder.filter(
      (id) => id !== targetId && id !== 'macready' && state.crew[id].alive,
    );
    claimedCompanions =
      plan.allowCompanions && living.length > 0 && rng.nextFloat() < 0.5 ? [rng.pick(living)] : [];
  }

  const statement: CrewStatement = {
    turn: state.turn,
    speakerId: targetId,
    aboutTurn: snapshot.turn,
    claimedRoom,
    claimedCompanions,
    text: buildStatementText(rng, state, snapshot.turn, claimedRoom, claimedCompanions),
  };

  const contradictions = detectContradictions(state, statement);
  state.forensics.statements.push(statement);
  state.events.push({
    turn: state.turn,
    type: 'INTERROGATE',
    actorId: 'macready',
    targetId,
    message: `${target.name}: ${statement.text}`,
  });

  for (const c of contradictions) {
    state.forensics.contradictions.push(c);
    const bump = c.kind === 'TESTIMONY' ? SUSPICION_TESTIMONY_CONTRADICTION : SUSPICION_SOLO_CONTRADICTION;
    for (const id of c.crewIds) {
      state.crew[id].suspicion = clampSuspicion(state.crew[id].suspicion + bump);
    }
    state.events.push({
      turn: state.turn,
      type: 'CONTRADICTION',
      actorId: 'macready',
      targetId,
      message: c.message,
    });
  }

  if (contradictions.length === 0) {
    target.suspicion = clampSuspicion(target.suspicion - SUSPICION_CONSISTENT);
  }

  if (roll.outcome === 'CRITICAL' && target.infected) {
    recordSlip(state, rng, target, 'Under questioning');
  }

  return true;
}

// ---------------------------------------------------------------------------
// Environmental Forensics: physical traces tied to crew (save v9)
// ---------------------------------------------------------------------------

/** Hidden suspicion when MacReady sees someone climb out of a vent or stand over fresh sabotage. */
export const SUSPICION_PHYSICAL_ACT = 35;
/** Oldest physical clues are dropped past this many. */
export const MAX_PHYSICAL_CLUES = 120;

/** "the Rec Room" / "the corridors". */
function place(room: RoomId | null): string {
  return room ? `the ${ROOM_BY_ID[room].name}` : 'the corridors';
}

const TRACE_PHRASE: Record<PhysicalClueKind, string> = {
  SNOW_TRACKS: 'their snowy tracks lead in from',
  BLOOD_TRAIL: 'their blood trail leads in from',
  VENT_EXIT: 'MacReady watched them climb out of the vent in',
  TAMPERING_SCENE: 'MacReady found them over fresh tampering in',
};

/** A clue of the speaker's that their statement cannot stand next to, if any. */
function physicalClash(state: SimState, statement: CrewStatement): PhysicalClue | null {
  const already = state.forensics.contradictions.some(
    (c) => c.kind === 'PHYSICAL' && c.aboutTurn === statement.aboutTurn && c.crewIds[0] === statement.speakerId,
  );
  if (already) return null;
  return (
    state.forensics.physical.find(
      (p) =>
        p.crewId === statement.speakerId &&
        p.placedTurn === statement.aboutTurn &&
        p.placedRoom !== statement.claimedRoom,
    ) ?? null
  );
}

function physicalContradiction(state: SimState, clue: PhysicalClue, statement: CrewStatement): Contradiction {
  const name = state.crew[clue.crewId].name;
  return {
    turn: state.turn,
    kind: 'PHYSICAL',
    aboutTurn: statement.aboutTurn,
    crewIds: [clue.crewId],
    message: `${name} claims ${place(statement.claimedRoom)} on turn ${statement.aboutTurn}, but ${TRACE_PHRASE[clue.kind]} ${place(clue.placedRoom)}.`,
  };
}

function pushContradiction(state: SimState, c: Contradiction): void {
  state.forensics.contradictions.push(c);
  for (const id of c.crewIds) {
    state.crew[id].suspicion = clampSuspicion(state.crew[id].suspicion + SUSPICION_SOLO_CONTRADICTION);
  }
  state.events.push({ turn: state.turn, type: 'CONTRADICTION', actorId: 'macready', targetId: c.crewIds[0], message: c.message });
}

function addClue(state: SimState, clue: PhysicalClue): void {
  const list = state.forensics.physical;
  list.push(clue);
  if (list.length > MAX_PHYSICAL_CLUES) list.splice(0, list.length - MAX_PHYSICAL_CLUES);
  state.events.push({ turn: state.turn, type: 'OBSERVE', actorId: 'macready', targetId: clue.crewId, message: clue.detail });
  if (clue.kind === 'VENT_EXIT' || clue.kind === 'TAMPERING_SCENE') {
    const m = state.crew[clue.crewId];
    m.suspicion = clampSuspicion(m.suspicion + SUSPICION_PHYSICAL_ACT);
  }
  // Anything they already told MacReady about that turn is now checked against it.
  for (const s of state.forensics.statements) {
    if (s.speakerId !== clue.crewId) continue;
    const hit = physicalClash(state, s);
    if (hit) pushContradiction(state, physicalContradiction(state, hit, s));
  }
}

/**
 * End-of-turn pass (RNG-free, after the environment update): for every crew member
 * standing on a tile MacReady can see, read the physical traces of their own turn.
 *
 * Only what he could observe is used: who stands where, the fresh print under their
 * boots (its tread and heading, never its hidden maker), and fresh vent or tampering
 * evidence on their tile. A clue is only taken when the reading is unambiguous: they
 * stand alone on the tile (no one else, living or dead) and there is exactly one
 * print from this turn under them. Everyone moves at most one step per turn, so:
 * - a fresh print heading `dir` means they spent last turn one tile back (`placedTurn`
 *   T-1); SNOW and BLOOD treads are recorded when that crosses into a new area;
 * - a vent grate disturbed this turn, with no print, means they came out of it;
 * - tool marks left this turn under someone alone means they made them.
 * Never reads `infected` or a print's `makerId`.
 */
export function recordPhysicalClues(state: SimState): void {
  const player = state.crew.macready;
  if (!player.alive) return;
  const env = state.environment;
  const seen = playerVisibleTiles(state);
  const T = state.turn;
  for (const id of state.crewOrder) {
    const m = state.crew[id];
    if (m.isPlayer || !m.alive || !seen.has(tileIndex(m.pos))) continue;
    const { x, y } = m.pos;
    const crowded = state.crewOrder.some((o) => o !== id && state.crew[o].pos.x === x && state.crew[o].pos.y === y);
    if (crowded) continue;
    const room = getRoomIdAt(m.pos);
    const prints = env.footprints.filter((f) => f.turn === T && f.x === x && f.y === y);
    const base = { turn: T, crewId: id, room };

    if (prints.length === 1) {
      const f = prints[0]!;
      const d = DIR_DELTAS[f.dir];
      const fromRoom = getRoomIdAt({ x: x - d.x, y: y - d.y });
      if (fromRoom !== room) {
        if (f.tread === 'BLOOD') {
          addClue(state, {
            ...base,
            kind: 'BLOOD_TRAIL',
            placedTurn: T - 1,
            placedRoom: fromRoom,
            evidenceId: null,
            detail: `${m.name} is bleeding, leaving a blood trail into ${place(room)} from ${place(fromRoom)}.`,
          });
        } else if (f.tread === 'SNOW' && !isSnowyRoom(room)) {
          addClue(state, {
            ...base,
            kind: 'SNOW_TRACKS',
            placedTurn: T - 1,
            placedRoom: fromRoom,
            evidenceId: null,
            detail: `${m.name} tracks fresh Kennel/Hangar snow into ${place(room)} from ${place(fromRoom)}.`,
          });
        }
      }
      continue;
    }
    if (prints.length > 0) continue;

    const fresh = (kind: 'VENT_DISTURBED' | 'TAMPERING') =>
      env.evidence.find((e) => e.kind === kind && e.turn === T && e.x === x && e.y === y);
    const vent = fresh('VENT_DISTURBED');
    if (vent) {
      addClue(state, {
        ...base,
        kind: 'VENT_EXIT',
        placedTurn: T,
        placedRoom: room,
        evidenceId: vent.id,
        detail: `${m.name} climbs out of the vent grate in ${place(room)}.`,
      });
    }
    const tamper = fresh('TAMPERING');
    if (tamper) {
      addClue(state, {
        ...base,
        kind: 'TAMPERING_SCENE',
        placedTurn: T,
        placedRoom: room,
        evidenceId: tamper.id,
        detail: `${m.name} stands alone over fresh tool marks and torn wiring in ${place(room)}.`,
      });
    }
  }
}
