import { createGame, getCrewInSameRoom, getLivingCrew, step } from './engine';
import { checkBreathVapor } from './forensics';
import { getAvailableActions, rescueCallDeadline, type EndDetail } from './gameloop';
import { SeededRng } from './rng';
import {
  canStep,
  getDoorActions,
  isBesideDoor,
  nextStep,
  pathDistance,
  type DoorAction,
  type DoorState,
  type PlayerAction,
} from './environment';
import { SOLO_RESTRAIN_EVIDENCE } from './social';
import { getPlayerView, type CrewDossier, type PlayerView } from './perception';
import {
  DIR_DELTAS,
  directionToward,
  DOOR_BY_ID,
  getLocalTemperature,
  getRoomCenter,
  getRoomIdAt,
  getVentAt,
  inSameRoomOrAdjacent,
  isWalkable,
  VENT_BY_ID,
} from './map';
import type { Action, Coord, CrewMember, EndReason, RoomId, SimConfig, SimState } from './types';

/** Walking distance around walls (capped so unreachable spots still sort). */
function walkDistance(doors: Readonly<Record<string, DoorState>>, from: Coord, to: Coord): number {
  return Math.min(999, pathDistance(doors, from, to));
}

/**
 * One move toward `target` from public information only (walls, furniture and the
 * door board). Crawls to a neighbouring vent when that saves more than three steps
 * of walking. A locked door on the only way is a WAIT (bots never lock doors, and
 * NPCs unlock any they need, so it clears).
 */
function moveActionToward(doors: Readonly<Record<string, DoorState>>, player: { pos: Coord }, target: Coord): Action {
  const vent = getVentAt(player.pos);
  if (vent) {
    let bestId: string | null = null;
    let bestDist = pathDistance(doors, player.pos, target);
    for (const nId of vent.neighbors) {
      const n = VENT_BY_ID[nId];
      if (!n) continue;
      const d = pathDistance(doors, n.coord, target);
      if (d + 3 < bestDist) {
        bestDist = d;
        bestId = n.id;
      }
    }
    if (bestId) {
      return { type: 'VENT_MOVE', destVentId: bestId };
    }
  }

  const next = nextStep(doors, player.pos, target);
  if (next) return next.locked ? { type: 'WAIT' } : { type: 'MOVE', dir: next.dir };
  const dir = directionToward(player.pos, target);
  if (dir && canStep(doors, player.pos, dir)) return { type: 'MOVE', dir };
  return { type: 'WAIT' };
}

export interface BotOptions {
  /** Use Milestone 2 forensics (INTERROGATE / OBSERVE) before blood-testing. */
  forensics?: boolean;
  /**
   * Milestone 3: decide from `getPlayerView` only (no ground truth at all).
   * Implies forensics. Takes precedence over `forensics`.
   */
  fair?: boolean;
  /** Milestone 4: let the fair bot ACCUSE strong suspects and RELEASE cleared crew. */
  social?: boolean;
  /** Milestone 7: the fair bot radios for rescue once the watch drags on. */
  rescue?: boolean;
  /**
   * Milestone 9: buddy system. The fair bot will not linger alone with crew it has
   * not cleared; it regroups with the crowd or a cleared human first.
   */
  cautious?: boolean;
  /**
   * Milestone 9: skill floor. Picks uniformly among the legal actions in the
   * PlayerView, from its own RNG stream (the game's RNG is never touched).
   */
  random?: boolean;
  /**
   * Environmental Forensics: also follow other people's fresh footprints when there
   * are no other leads. Off by default: chasing every set of prints walks the bot
   * into isolation (classic / fair 272 -> 235 wins per 1,000 in A/B runs). Fresh
   * evidence leads (vent grates, tool marks, blood) are always on for the fair bot.
   */
  trails?: boolean;
}

/** Seed salt for the random bot's private RNG stream. */
const RANDOM_BOT_SALT = 0x7a2d0b07;

/** Uniform pick from getAvailableActions(view). WAIT if nothing is listed. */
export function chooseRandomBotAction(view: PlayerView, rng: SeededRng): Action {
  const options = getAvailableActions(view);
  if (options.length === 0) return { type: 'WAIT' };
  return options[rng.nextInt(0, options.length - 1)]!.action;
}

/** Turn before which the rescue-minded fair bot never radios. */
const RESCUE_CALL_TURN = 25;

/** Evidence score at which the social fair bot accuses before testing. */
const ACCUSE_SCORE = 45;

/** Turns before the forensic bot will re-question the same crew member. */
const REINTERROGATE_AFTER = 8;

/**
 * Deterministic heuristic MacReady bot used by the Monte Carlo balance harness.
 * Never peeks at hidden `.infected` state — uses only information available to the player.
 */
export function chooseBotAction(state: SimState, options: BotOptions = {}): Action {
  const player = state.crew.macready;
  const roomMates = getCrewInSameRoom(state, player);

  // 1. Immediately fight any exposed Thing in the same room.
  const exposedHere = roomMates.find((c) => c.exposed);
  if (exposedHere) {
    return { type: 'ATTACK', targetId: exposedHere.id };
  }

  // 2. Finish an in-progress blood test if target is still present.
  if (state.bloodTest.phase !== 'IDLE' && state.bloodTest.targetId) {
    const btTarget = state.crew[state.bloodTest.targetId];
    if (btTarget.alive && inSameRoomOrAdjacent(player.pos, btTarget.pos)) {
      if (state.bloodTest.phase === 'READY') {
        return { type: 'BLOOD_TEST_APPLY' };
      }
      return { type: 'BLOOD_TEST_HEAT' };
    }
  }

  // 3. Hunt exposed Things elsewhere before they assimilate others.
  const exposedElsewhere = getLivingCrew(state)
    .filter((c) => !c.isPlayer && c.exposed)
    .sort((a, b) => walkDistance(state.environment.doors, player.pos, a.pos) - walkDistance(state.environment.doors, player.pos, b.pos))[0];
  if (exposedElsewhere) {
    return moveActionToward(state.environment.doors, player, exposedElsewhere.pos);
  }

  // 4. Emergency generator repair if Outpost 31 is getting dangerously cold.
  if (!state.powerOn && state.stationTemp <= -4) {
    const station = state.station;
    const room = getRoomIdAt(player.pos);
    if (station.fuel === 0 && !station.carryingFuel) {
      if (station.fuelDrums > 0) {
        if (room === 'storage') return { type: 'FETCH_FUEL' };
        return moveActionToward(state.environment.doors, player, getRoomCenter('storage'));
      }
      // No fuel anywhere: nothing to repair. Fall through to the hunt.
    } else {
      if (room === 'generator') {
        return station.carryingFuel && station.fuel < 60 ? { type: 'REFUEL' } : { type: 'REPAIR_GENERATOR' };
      }
      return moveActionToward(state.environment.doors, player, getRoomCenter('generator'));
    }
  }

  // 5. Blood-test untested or stale-tested (>18 turns ago) crew in the same room.
  const isStale = (c: CrewMember): boolean =>
    !c.testedHuman || c.testedTurn === null || state.turn - c.testedTurn > 18;

  if (options.forensics) {
    // 5a. Question untested room-mates first; contradictions reorder the test queue.
    const toQuestion = roomMates.find((c) => {
      if (c.exposed || !isStale(c)) return false;
      const last = state.forensics.lastInterrogatedTurn[c.id];
      return last === undefined || state.turn - last > REINTERROGATE_AFTER;
    });
    if (toQuestion) {
      return { type: 'INTERROGATE', targetId: toQuestion.id };
    }
    // 5b. In cold rooms, a glance for breath vapor is cheap evidence.
    const coldTarget = roomMates.find(
      (c) =>
        !c.exposed &&
        isStale(c) &&
        checkBreathVapor(state, c.id).applicable &&
        !state.events.some(
          (e) => e.type === 'TELL' && e.targetId === c.id && state.turn - e.turn <= REINTERROGATE_AFTER,
        ),
    );
    if (coldTarget) {
      return { type: 'OBSERVE', targetId: coldTarget.id };
    }
  }

  const testableHere = roomMates
    .filter((c) => !c.exposed && isStale(c))
    .sort((a, b) => b.suspicion - a.suspicion)[0];
  if (testableHere) {
    return { type: 'BLOOD_TEST_START', targetId: testableHere.id };
  }

  // 6. Navigate toward the nearest untested / stale-tested living crew member.
  const others = getLivingCrew(state).filter((c) => !c.isPlayer);
  const candidates = others.filter(isStale);
  const pool = candidates.length > 0 ? candidates : others;

  if (pool.length > 0) {
    pool.sort((a, b) => {
      const scoreA = walkDistance(state.environment.doors, player.pos, a.pos) - a.suspicion * 0.15;
      const scoreB = walkDistance(state.environment.doors, player.pos, b.pos) - b.suspicion * 0.15;
      return scoreA - scoreB;
    });
    return moveActionToward(state.environment.doors, player, pool[0]!.pos);
  }

  return { type: 'WAIT' };
}

/** Evidence score at which the fair bot treats someone as a blood-test priority. */
const FAIR_PRIORITY_SCORE = 45;

/**
 * Milestone 3 fair bot: identical in spirit to the forensic bot, but reads only the
 * player-observable `PlayerView`. It cannot see crew out of sight (it walks to where
 * it last saw them) and ranks targets by public evidence, not hidden suspicion.
 */
export function chooseFairBotAction(view: PlayerView, options: BotOptions = {}): Action {
  const me = view.player;
  const others = view.crew.filter((c) => !c.isPlayer && c.alive);
  const here = others.filter((c) => c.inReach);

  const exposedHere = here.find((c) => c.exposed);
  if (exposedHere) return { type: 'ATTACK', targetId: exposedHere.id };

  if (view.bloodTest.phase !== 'IDLE' && view.bloodTest.targetId) {
    const target = here.find((c) => c.id === view.bloodTest.targetId);
    if (target) return { type: view.bloodTest.phase === 'READY' ? 'BLOOD_TEST_APPLY' : 'BLOOD_TEST_HEAT' };
  }

  const exposedKnown = others
    .filter((c) => c.exposed && c.lastSeen)
    .sort((a, b) => walkDistance(view.doors, me.pos, a.lastSeen!.pos) - walkDistance(view.doors, me.pos, b.lastSeen!.pos))[0];
  if (exposedKnown) return moveActionToward(view.doors, me, exposedKnown.lastSeen!.pos);

  if (options.rescue) {
    const rescueAction = chooseRescueStep(view);
    if (rescueAction) return rescueAction;
  }

  if (!view.powerOn && view.stationTemp <= -4) {
    const st = view.station;
    const knownDry = st.readings.fuel !== null && st.readings.fuel.value === 0;
    const drumsGone = st.readings.fuelDrums !== null && st.readings.fuelDrums.value === 0;
    if (knownDry && !st.carryingFuel) {
      if (!drumsGone) {
        if (me.room === 'storage') return { type: 'FETCH_FUEL' };
        return moveActionToward(view.doors, me, getRoomCenter('storage'));
      }
      // Dry tank and no drums: nothing to fix.
    } else {
      if (me.room === 'generator') {
        return st.carryingFuel && (knownDry || (st.readings.fuel?.value ?? 100) < 60)
          ? { type: 'REFUEL' }
          : { type: 'REPAIR_GENERATOR' };
      }
      return moveActionToward(view.doors, me, getRoomCenter('generator'));
    }
  }

  // Power first, then safety in numbers.
  if (options.cautious) {
    const regroup = chooseCautiousStep(view);
    if (regroup) return regroup;
  }

  const isStale = (c: CrewDossier): boolean =>
    c.bloodTest === null || c.bloodTest.verdict !== 'HUMAN' || view.turn - c.bloodTest.turn > 18;

  if (options.social) {
    // Untie anyone the wire has cleared.
    const cleared = here.find(
      (c) => c.restrained && c.bloodTest?.verdict === 'HUMAN' && view.turn - c.bloodTest.turn <= 1,
    );
    if (cleared) return { type: 'RELEASE', targetId: cleared.id };
    // A restrained suspect is the safest blood test on the station.
    // (Rescue mode keeps them tied for the helicopter instead.)
    const tied = options.rescue ? undefined : here.find((c) => c.restrained && !c.exposed && isStale(c));
    if (tied) return { type: 'BLOOD_TEST_START', targetId: tied.id };
    // Get a strong suspect tied up before they can slip away.
    const others_ = here.filter((c) => !c.restrained);
    const suspect = others_
      .filter((c) => !c.exposed && isStale(c) && c.evidenceScore >= ACCUSE_SCORE)
      .sort((a, b) => b.evidenceScore - a.evidenceScore)[0];
    const canTie = (c: CrewDossier): boolean => others_.length >= 2 || c.evidenceScore >= SOLO_RESTRAIN_EVIDENCE;
    if (suspect && canTie(suspect) && view.crewMood !== 'hostile' && view.crewMood !== 'wary') {
      return { type: 'ACCUSE', targetId: suspect.id };
    }
    // Helicopter inbound: tie up anyone not freshly cleared, so nothing loose boards it.
    if (options.rescue && view.station.rescueEta !== null && others_.length >= 2 && view.crewMood !== 'hostile') {
      const holdout = others_
        .filter(
          (c) =>
            !c.exposed &&
            c.evidenceScore >= RESCUE_ACCUSE_SCORE &&
            !(c.bloodTest?.verdict === 'HUMAN' && view.turn - c.bloodTest.turn <= RESCUE_CLEAR_AGE),
        )
        .sort((a, b) => b.evidenceScore - a.evidenceScore)[0];
      if (holdout) return { type: 'ACCUSE', targetId: holdout.id };
    }
  }

  // Strong public evidence: test immediately, skip the questioning.
  const priority = here
    .filter((c) => !c.exposed && isStale(c) && c.evidenceScore >= FAIR_PRIORITY_SCORE)
    .sort((a, b) => b.evidenceScore - a.evidenceScore)[0];
  if (priority) return { type: 'BLOOD_TEST_START', targetId: priority.id };

  const toQuestion = here.find(
    (c) =>
      !c.exposed &&
      isStale(c) &&
      (c.lastInterrogatedTurn === null || view.turn - c.lastInterrogatedTurn > REINTERROGATE_AFTER),
  );
  if (toQuestion) return { type: 'INTERROGATE', targetId: toQuestion.id };

  const coldTarget = here.find(
    (c) =>
      !c.exposed &&
      isStale(c) &&
      c.pos !== null &&
      getLocalTemperature(view.stationTemp, c.pos) <= 0 &&
      !view.log.some((l) => l.type === 'TELL' && l.subjectId === c.id && view.turn - l.turn <= REINTERROGATE_AFTER),
  );
  if (coldTarget) return { type: 'OBSERVE', targetId: coldTarget.id };

  // Never-tested crew outrank anyone merely due a re-test.
  const neverTested = (c: CrewDossier): number => (c.bloodTest === null ? 1 : 0);
  const testable = here
    .filter((c) => !c.exposed && isStale(c))
    .sort((a, b) => neverTested(b) - neverTested(a) || b.evidenceScore - a.evidenceScore)[0];
  if (testable) return { type: 'BLOOD_TEST_START', targetId: testable.id };

  // Walk toward the most worrying crew member whose last-known spot is somewhere else.
  // A sighting in MacReady's own room, or in one he has checked since, is stale.
  // Old sightings and spots MacReady has since looked at are dead ends; the patrol handles those.
  const fresh = (c: CrewDossier): boolean =>
    c.lastSeen !== null &&
    view.turn - c.lastSeen.turn <= LEAD_MAX_AGE &&
    !c.lastSeen.searched &&
    // Someone at a vent grate will crawl off before MacReady gets there: not worth chasing.
    getVentAt(c.lastSeen.pos) === null &&
    (c.lastSeen.room === null || c.lastSeen.room !== me.room) &&
    // Already searched that room since the sighting (walls mean the patrol can lead
    // back out past it; without this the bot would bounce in and out of a doorway).
    (c.lastSeen.room === null || (view.roomVisits[c.lastSeen.room] ?? -1) < c.lastSeen.turn);
  const leads = others.filter((c) => isStale(c) && fresh(c));
  if (leads.length > 0) {
    leads.sort((a, b) => {
      const sa = walkDistance(view.doors, me.pos, a.lastSeen!.pos) - a.evidenceScore * 0.15;
      const sb = walkDistance(view.doors, me.pos, b.lastSeen!.pos) - b.evidenceScore * 0.15;
      return sa - sb;
    });
    return moveActionToward(view.doors, me, leads[0]!.lastSeen!.pos);
  }

  // No crew leads: follow fresh physical traces before falling back to the patrol.
  const trace = traceLead(view, options.trails === true);
  if (trace) return moveActionToward(view.doors, me, trace);

  // No leads: patrol to the room MacReady has gone longest without checking.
  return moveActionToward(view.doors, me, getRoomCenter(patrolRoom(view)));
}

/** Evidence this fresh (turns since it was left) is worth a detour. */
const EVIDENCE_LEAD_AGE = 6;
/** Someone else's tracks this fresh are worth following. */
const TRACK_LEAD_AGE = 2;

/**
 * Environmental Forensics: where fresh physical traces point, from the PlayerView only.
 * 1. Found evidence of something happening (a vent grate pushed ajar, tool marks,
 *    fresh blood) in a room MacReady has not set foot in since: go and look.
 * 2. With `followTracks`, someone else's fresh tracks in sight: go to where they
 *    lead (one step past the freshest print, along its heading).
 * Returns null when nothing fresh is in view, or MacReady already stands on it.
 */
export function traceLead(view: PlayerView, followTracks = false): Coord | null {
  const me = view.player;
  const evidence = view.evidence
    .filter((e) => e.kind === 'VENT_DISTURBED' || e.kind === 'TAMPERING' || e.kind === 'BLOOD')
    .filter((e) => view.turn - e.turn <= EVIDENCE_LEAD_AGE && !(e.x === me.pos.x && e.y === me.pos.y))
    .filter((e) => {
      const room = getRoomIdAt(e);
      if (room === null) return !e.visibleNow;
      return room !== me.room && (view.roomVisits[room] ?? -1) < e.turn;
    })
    .sort((a, b) => b.turn - a.turn || walkDistance(view.doors, me.pos, a) - walkDistance(view.doors, me.pos, b))[0];
  if (evidence) return { x: evidence.x, y: evidence.y };
  if (!followTracks) return null;

  const track = view.tracks
    .filter((t) => !t.mine && t.age <= TRACK_LEAD_AGE && !(t.x === me.pos.x && t.y === me.pos.y))
    .sort((a, b) => a.age - b.age || walkDistance(view.doors, me.pos, a) - walkDistance(view.doors, me.pos, b))[0];
  if (!track) return null;
  const d = DIR_DELTAS[track.dir];
  const ahead = { x: track.x + d.x, y: track.y + d.y };
  const target = canStep(view.doors, track, track.dir) && isWalkable(ahead) ? ahead : { x: track.x, y: track.y };
  return target.x === me.pos.x && target.y === me.pos.y ? null : target;
}

/** MacReady at or below this HP shuts doors on an exposed Thing rather than meet it. */
const LOCK_DOOR_HP = 1;
/** Only lock against a Thing this close (walking steps to MacReady). */
const LOCK_DOOR_RANGE = 6;

/**
 * Door tactics for the fair bot, from the PlayerView only: badly hurt, beside a door,
 * with an exposed Thing in sight on the far side whose shortest way to him runs
 * through that door, MacReady locks it. The Thing must spend a turn smashing it.
 * Never against a restrained or unexposed crew member, and never a door already broken.
 */
export function chooseFairBotDoorAction(view: PlayerView): DoorAction | null {
  const me = view.player;
  if (view.ended || me.hp > LOCK_DOOR_HP) return null;
  const threats = view.crew.filter((c) => !c.isPlayer && c.alive && c.exposed && c.inSight && !c.inReach && c.pos);
  if (threats.length === 0) return null;
  for (const option of getDoorActions(view)) {
    if (option.action.op !== 'LOCK') continue;
    const door = DOOR_BY_ID[option.action.doorId];
    if (!door || !isBesideDoor(me.pos, door)) continue;
    const far = door.a.x === me.pos.x && door.a.y === me.pos.y ? door.b : door.a;
    for (const t of threats) {
      const toMe = pathDistance(view.doors, t.pos!, me.pos);
      if (toMe > LOCK_DOOR_RANGE) continue;
      // The door lies on a shortest walk from the Thing to MacReady.
      if (pathDistance(view.doors, t.pos!, far) + 1 === toMe) return option.action;
    }
  }
  return null;
}

/** The fair bot's full move: door tactics first, then `chooseFairBotAction`. */
export function chooseFairBotStep(view: PlayerView, options: BotOptions = {}): PlayerAction {
  return chooseFairBotDoorAction(view) ?? chooseFairBotAction(view, options);
}

/** A HUMAN verdict this recent makes someone a trusted buddy. */
const BUDDY_CLEAR_AGE = 15;
/** Sightings older than this are no use for finding a crowd. */
const CROWD_SIGHTING_AGE = 6;

/**
 * Buddy system, from the PlayerView. Things strike when MacReady is the only human
 * in the room, so being alone with one or two uncleared crew (and no cleared human
 * or tied-up company to change the odds) is the risk. In that spot the bot walks to
 * the room where it most recently saw the most crew, or to the Rec Room. A blood test
 * already under way is finished first, and a crowd of three or more is safe enough.
 */
export function chooseCautiousStep(view: PlayerView): Action | null {
  const me = view.player;
  // Things are deadliest in the dark; with the lights on the bot keeps working.
  if (view.bloodTest.phase !== 'IDLE' || view.powerOn) return null;
  const here = view.crew.filter((c) => !c.isPlayer && c.alive && c.inReach && !c.restrained && !c.exposed);
  const cleared = (c: CrewDossier): boolean =>
    c.bloodTest !== null && c.bloodTest.verdict === 'HUMAN' && view.turn - c.bloodTest.turn <= BUDDY_CLEAR_AGE;
  const strangers = here.filter((c) => !cleared(c));
  if (strangers.length === 0 || strangers.length >= 3 || here.some(cleared)) return null;

  const crowd = new Map<RoomId, number>();
  for (const c of view.crew) {
    if (c.isPlayer || !c.alive || c.restrained || !c.lastSeen || c.lastSeen.room === null) continue;
    if (view.turn - c.lastSeen.turn > CROWD_SIGHTING_AGE || c.lastSeen.room === me.room) continue;
    crowd.set(c.lastSeen.room, (crowd.get(c.lastSeen.room) ?? 0) + (cleared(c) ? 2 : 1));
  }
  let best: RoomId = 'rec_room';
  let bestScore = 0;
  for (const [room, score] of crowd) {
    if (score > bestScore) {
      best = room;
      bestScore = score;
    }
  }
  if (best === me.room) return null;
  return moveActionToward(view.doors, me, getRoomCenter(best));
}

/** A HUMAN verdict this recent still counts as cleared for the rescue call. */
const RESCUE_CLEAR_AGE = 12;
/** Past this turn the rescue bot radios regardless of who is unaccounted for. */
const RESCUE_DESPERATE_TURN = 70;
/** How many unaccounted crew the bot will tolerate when it radios with a suspect tied up. */
const RESCUE_MAX_UNACCOUNTED = 3;
/** While the helicopter is inbound, accuse anyone unaccounted for at this evidence score. */
const RESCUE_ACCUSE_SCORE = 25;

/**
 * Rescue planning from the PlayerView. A crew member is "accounted for" when tied up
 * or freshly blood-tested HUMAN. The bot radios once everyone is accounted for, or
 * once a suspect is tied up and at most RESCUE_MAX_UNACCOUNTED crew are not (the
 * helicopter then has someone to fly out under guard, and the inbound window is spent
 * tying up the rest). A sabotaged radio (as last read) is repaired first. After
 * RESCUE_DESPERATE_TURN the bot calls anyway, until the rescue call deadline passes.
 */
function chooseRescueStep(view: PlayerView): Action | null {
  if (view.turn < RESCUE_CALL_TURN || view.station.rescueEta !== null) return null;
  // Too late for a helicopter to make it before the watch ends: McMurdo would refuse.
  if (view.turn + 1 > rescueCallDeadline(view.maxTurns)) return null;
  const me = view.player;
  const others = view.crew.filter((c) => !c.isPlayer && c.alive);
  const accounted = (c: CrewDossier): boolean =>
    c.restrained ||
    (c.bloodTest !== null && c.bloodTest.verdict === 'HUMAN' && view.turn - c.bloodTest.turn <= RESCUE_CLEAR_AGE);
  const unaccounted = others.filter((c) => !accounted(c)).length;
  const ready =
    (others.some((c) => c.restrained) && unaccounted <= RESCUE_MAX_UNACCOUNTED) ||
    unaccounted === 0 ||
    view.turn >= RESCUE_DESPERATE_TURN;
  if (!ready) return null;
  if (me.room !== 'radio_room') return moveActionToward(view.doors, me, getRoomCenter('radio_room'));
  return view.station.readings.radio?.value === 'SABOTAGED' ? { type: 'REPAIR_RADIO' } : { type: 'CALL_RESCUE' };
}

const PATROL_ROUTE: readonly RoomId[] = [
  'rec_room',
  'generator',
  'lab',
  'radio_room',
  'storage',
  'mess_hall',
  'infirmary',
  'sleeping_quarters',
  'kennel',
  'hangar',
];
const LEAD_MAX_AGE = 15;

function patrolRoom(view: PlayerView): RoomId {
  let best: RoomId = PATROL_ROUTE[0]!;
  let bestTurn = Infinity;
  for (const room of PATROL_ROUTE) {
    if (room === view.player.room) continue;
    const visited = view.roomVisits[room] ?? -1;
    if (visited < bestTurn) {
      bestTurn = visited;
      best = room;
    }
  }
  return best;
}

export interface BotRunSummary {
  seed: number;
  turns: number;
  endReason: EndReason;
  endDetail: EndDetail | null;
  humansAlive: number;
  thingsAlive: number;
  finalTemp: number;
}

export function runBotGame(
  seed: number,
  config: SimConfig = {},
  options: BotOptions = {},
): BotRunSummary {
  const state = createGame(seed, config);
  const hardGuard = state.maxTurns + 5;
  let iterations = 0;
  const botRng = options.random ? new SeededRng((seed ^ RANDOM_BOT_SALT) >>> 0) : null;

  while (!state.ended) {
    iterations += 1;
    if (iterations > hardGuard) {
      throw new Error(`Infinite loop detected on seed ${seed} at turn ${state.turn}`);
    }
    const action: PlayerAction = botRng
      ? chooseRandomBotAction(getPlayerView(state), botRng)
      : options.fair
        ? chooseFairBotStep(getPlayerView(state), options)
        : chooseBotAction(state, options);
    step(state, action);
  }

  const living = getLivingCrew(state);
  return {
    seed,
    turns: state.turn,
    endReason: state.endReason!,
    endDetail: state.endDetail,
    humansAlive: living.filter((c) => !c.infected).length,
    thingsAlive: living.filter((c) => c.infected).length,
    finalTemp: state.stationTemp,
  };
}
