import { describe, expect, it } from 'vitest';
import {
  buildEvidenceReceipt,
  chooseFairBotAction,
  chooseFairBotDoorAction,
  chooseFairBotStep,
  computeEvidenceScore,
  createGame,
  CREW_IDS,
  deserializeState,
  detectContradictions,
  EVIDENCE_UNTESTED_BASE,
  EVIDENCE_VENT_EXIT,
  getPlayerView,
  perceiveEvent,
  recordPhysicalClues,
  serializeState,
  step,
  traceLead,
  type Coord,
  type CrewId,
  type CrewStatement,
  type SimState,
} from '../../src/sim';

/**
 * Environmental Forensics: physical traces (tracks, vent grates, tool marks) tied
 * to crew only from what MacReady could see, feeding contradictions, the evidence
 * receipt and the fair bot. Nothing here may reveal who is infected.
 */

const T = 6;

/**
 * A quiet scene on turn T: MacReady at `me`, Childs (human) and Norris (a Thing) at
 * the given spots, everyone else dead in the Kennel corner, no prints or evidence.
 */
function scene(me: Coord, childs: Coord, norris: Coord = { x: 19, y: 1 }): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = id === 'norris';
    m.infectedOnTurn = m.infected ? 0 : null;
    m.pos = id === 'macready' ? { ...me } : id === 'childs' ? { ...childs } : id === 'norris' ? { ...norris } : { x: 1, y: 18 };
    if (!['macready', 'childs', 'norris'].includes(id)) m.alive = false;
  }
  state.turn = T;
  state.environment.footprints = [];
  state.environment.evidence = [];
  state.environment.discovered = [];
  return state;
}

function print(state: SimState, at: Coord, dir: 'N' | 'E' | 'S' | 'W', tread: 'BOOT' | 'SNOW' | 'BLOOD', makerId: CrewId, turn = T): void {
  state.environment.footprints.push({ x: at.x, y: at.y, turn, dir, tread, makerId });
}

function evidence(state: SimState, kind: 'VENT_DISTURBED' | 'TAMPERING' | 'BLOOD', at: Coord, turn = T): number {
  const id = state.environment.nextEvidenceId++;
  state.environment.evidence.push({ id, kind, x: at.x, y: at.y, turn, expiresTurn: null, detail: `${kind} here` });
  state.environment.discovered.push(id);
  return id;
}

function statement(speakerId: CrewId, aboutTurn: number, claimedRoom: CrewStatement['claimedRoom']): CrewStatement {
  return { turn: T, speakerId, aboutTurn, claimedRoom, claimedCompanions: [], text: '"..."' };
}

/** Swaps which of Childs and Norris is the Thing, leaving everything else alone. */
function swapInfection(state: SimState): SimState {
  const b = deserializeState(serializeState(state));
  b.crew.childs.infected = true;
  b.crew.childs.infectedOnTurn = 0;
  b.crew.norris.infected = false;
  b.crew.norris.infectedOnTurn = null;
  return b;
}

const HANGAR_DOOR_CORRIDOR = { x: 11, y: 17 }; // hangar_e joins (10,17) | (11,17)
const REC_VENT = { x: 7, y: 8 }; // v_cc

describe('Physical clues', () => {
  it('snowy tracks into a new area place the walker where they came from last turn', () => {
    const state = scene({ x: 12, y: 17 }, HANGAR_DOOR_CORRIDOR);
    print(state, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
    recordPhysicalClues(state);
    expect(state.forensics.physical).toEqual([
      {
        turn: T,
        crewId: 'childs',
        room: null,
        kind: 'SNOW_TRACKS',
        placedTurn: T - 1,
        placedRoom: 'hangar',
        evidenceId: null,
        detail: 'Childs tracks fresh Kennel/Hangar snow into the corridors from the Hangar.',
      },
    ]);
    // Logged for MacReady as an observation about Childs; neutral on its own.
    const event = state.events.at(-1)!;
    expect(event).toMatchObject({ type: 'OBSERVE', actorId: 'macready', targetId: 'childs' });
    expect(perceiveEvent(state, event)).toMatchObject({ type: 'OBSERVE', subjectId: 'childs' });
    expect(computeEvidenceScore(state, 'childs')).toBe(EVIDENCE_UNTESTED_BASE);
  });

  it('a bloody trail into a room is recorded; tracks that stay in one area are not', () => {
    const state = scene({ x: 8, y: 18 }, { x: 10, y: 17 });
    print(state, { x: 10, y: 17 }, 'W', 'BLOOD', 'childs');
    recordPhysicalClues(state);
    expect(state.forensics.physical.map((c) => [c.kind, c.room, c.placedRoom])).toEqual([['BLOOD_TRAIL', 'hangar', null]]);

    const still = scene({ x: 8, y: 18 }, { x: 9, y: 17 });
    print(still, { x: 9, y: 17 }, 'W', 'BLOOD', 'childs'); // from (10,17): still the Hangar
    recordPhysicalClues(still);
    expect(still.forensics.physical).toEqual([]);
  });

  it('someone alone on a freshly disturbed vent grate climbed out of it', () => {
    const state = scene({ x: 8, y: 9 }, { x: 1, y: 18 }, REC_VENT);
    const id = evidence(state, 'VENT_DISTURBED', REC_VENT);
    recordPhysicalClues(state);
    expect(state.forensics.physical).toMatchObject([{ crewId: 'norris', kind: 'VENT_EXIT', placedTurn: T, placedRoom: 'rec_room', evidenceId: id }]);
    expect(computeEvidenceScore(state, 'norris')).toBe(EVIDENCE_UNTESTED_BASE + EVIDENCE_VENT_EXIT);
    const dossier = getPlayerView(state).crew.find((c) => c.id === 'norris')!;
    expect(dossier.physicalClues).toHaveLength(1);
    expect(buildEvidenceReceipt(dossier)[0]).toMatchObject({ kind: 'PHYSICAL', weight: EVIDENCE_VENT_EXIT, text: 'Norris climbs out of the vent grate in the Rec Room.' });
  });

  it('someone alone over fresh tool marks is tied to the tampering', () => {
    const state = scene({ x: 17, y: 18 }, { x: 1, y: 18 }, { x: 18, y: 17 });
    evidence(state, 'TAMPERING', { x: 18, y: 17 });
    recordPhysicalClues(state);
    expect(state.forensics.physical.map((c) => [c.crewId, c.kind, c.placedRoom])).toEqual([['norris', 'TAMPERING_SCENE', 'generator']]);
  });

  it('takes nothing when the reading is ambiguous or out of sight', () => {
    // Two people on the grate: either could have come out of it.
    const crowded = scene({ x: 8, y: 9 }, REC_VENT, REC_VENT);
    evidence(crowded, 'VENT_DISTURBED', REC_VENT);
    recordPhysicalClues(crowded);
    expect(crowded.forensics.physical).toEqual([]);

    // A fresh print under them: they walked onto the grate, someone else vented.
    const walked = scene({ x: 8, y: 9 }, { x: 1, y: 18 }, REC_VENT);
    evidence(walked, 'VENT_DISTURBED', REC_VENT);
    print(walked, REC_VENT, 'E', 'BOOT', 'norris');
    recordPhysicalClues(walked);
    expect(walked.forensics.physical).toEqual([]);

    // Old disturbance: nothing ties it to whoever stands there now.
    const stale = scene({ x: 8, y: 9 }, { x: 1, y: 18 }, REC_VENT);
    evidence(stale, 'VENT_DISTURBED', REC_VENT, T - 2);
    recordPhysicalClues(stale);
    expect(stale.forensics.physical).toEqual([]);

    // Out of sight (MacReady in the Lab, walls between).
    const hidden = scene({ x: 12, y: 12 }, HANGAR_DOOR_CORRIDOR);
    hidden.environment.doors.lab_s = 'CLOSED';
    print(hidden, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
    recordPhysicalClues(hidden);
    expect(hidden.forensics.physical).toEqual([]);
  });
});

describe('PHYSICAL contradictions', () => {
  it('a statement made earlier is checked when the trace turns up', () => {
    const state = scene({ x: 12, y: 17 }, HANGAR_DOOR_CORRIDOR);
    state.forensics.statements.push(statement('childs', T - 1, 'lab'));
    print(state, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
    const before = state.crew.childs.suspicion;
    recordPhysicalClues(state);
    expect(state.forensics.contradictions).toEqual([
      {
        turn: T,
        kind: 'PHYSICAL',
        aboutTurn: T - 1,
        crewIds: ['childs'],
        message: `Childs claims the Lab on turn ${T - 1}, but their snowy tracks lead in from the Hangar.`,
      },
    ]);
    expect(state.crew.childs.suspicion).toBeGreaterThan(before);
    const dossier = getPlayerView(state).crew.find((c) => c.id === 'childs')!;
    expect(dossier.contradictionCount).toBe(1);
    expect(buildEvidenceReceipt(dossier)[0]!.kind).toBe('CONTRADICTION');
  });

  it('a statement made later is checked against traces already on file, once', () => {
    const state = scene({ x: 12, y: 17 }, HANGAR_DOOR_CORRIDOR);
    print(state, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
    recordPhysicalClues(state);
    const lie = statement('childs', T - 1, 'mess_hall');
    expect(detectContradictions(state, lie).map((c) => c.kind)).toEqual(['PHYSICAL']);
    // The truth (the Hangar) is consistent with the tracks.
    expect(detectContradictions(state, statement('childs', T - 1, 'hangar'))).toEqual([]);
    // Statements about other turns are not touched.
    expect(detectContradictions(state, statement('childs', T - 2, 'mess_hall'))).toEqual([]);
    state.forensics.contradictions.push(...detectContradictions(state, lie));
    expect(detectContradictions(state, statement('childs', T - 1, 'lab'))).toEqual([]);
  });

  it('never contradicts a human telling the truth, over many fair-bot games', () => {
    let clues = 0;
    for (let seed = 1; seed <= 120; seed++) {
      const s = createGame(seed);
      while (!s.ended) step(s, chooseFairBotStep(getPlayerView(s), { social: true, rescue: true }));
      clues += s.forensics.physical.length;
      // Infection is permanent, so anyone human at the end was human throughout.
      for (const c of s.forensics.contradictions) {
        if (c.kind === 'PHYSICAL') expect(s.crew[c.crewIds[0]!].infected).toBe(true);
      }
      for (const c of s.forensics.physical) {
        if (c.kind === 'VENT_EXIT' || c.kind === 'TAMPERING_SCENE') expect(s.crew[c.crewId].infected).toBe(true);
      }
    }
    expect(clues).toBeGreaterThan(0);
  });
});

describe('Spoiler safety', () => {
  it('swapping who is infected changes nothing MacReady can see', () => {
    const build = (): SimState => {
      const s = scene({ x: 12, y: 17 }, HANGAR_DOOR_CORRIDOR, REC_VENT);
      s.forensics.statements.push(statement('childs', T - 1, 'lab'));
      print(s, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
      evidence(s, 'VENT_DISTURBED', REC_VENT);
      return s;
    };
    const a = build();
    const b = swapInfection(build());
    recordPhysicalClues(a);
    recordPhysicalClues(b);
    expect(b.forensics.physical).toEqual(a.forensics.physical);
    expect(b.forensics.contradictions).toEqual(a.forensics.contradictions);
    expect(getPlayerView(b)).toEqual(getPlayerView(a));
  });

  it('public clue, track and evidence views never carry a maker or infection', () => {
    const state = createGame(55);
    for (let t = 0; t < 60 && !state.ended; t++) step(state, chooseFairBotStep(getPlayerView(state), { social: true }));
    const view = getPlayerView(state);
    const json = JSON.stringify({ tracks: view.tracks, evidence: view.evidence, clues: view.crew.map((c) => c.physicalClues) });
    expect(json).not.toContain('makerId');
    expect(json).not.toContain('infected');
    for (const t of view.tracks) expect(Object.keys(t).sort()).toEqual(['age', 'dir', 'mine', 'tread', 'x', 'y']);
  });
});

describe('Save v9', () => {
  it('round-trips physical clues and PHYSICAL contradictions exactly', () => {
    const vent = { x: 13, y: 17 }; // v_se_in, in the corridor beside MacReady
    const state = scene({ x: 12, y: 17 }, HANGAR_DOOR_CORRIDOR, vent);
    state.forensics.statements.push(statement('childs', T - 1, 'lab'));
    print(state, HANGAR_DOOR_CORRIDOR, 'E', 'SNOW', 'childs');
    evidence(state, 'VENT_DISTURBED', vent);
    recordPhysicalClues(state);
    expect(state.forensics.physical.map((c) => c.kind)).toEqual(['SNOW_TRACKS', 'VENT_EXIT']);
    expect(state.forensics.contradictions.map((c) => c.kind)).toEqual(['PHYSICAL']);
    const copy = deserializeState(serializeState(state));
    expect(copy).toEqual(state);
    expect(serializeState(copy)).toBe(serializeState(state));
  });
});

describe('Fair bot', () => {
  it('detours to fresh evidence in a room it has not checked since', () => {
    const state = scene({ x: 12, y: 12 }, { x: 1, y: 18 });
    const id = evidence(state, 'VENT_DISTURBED', REC_VENT, T - 1);
    expect(traceLead(getPlayerView(state))).toEqual(REC_VENT);
    // Been to the Rec Room since: no lead.
    state.perception.roomVisits.rec_room = T;
    expect(traceLead(getPlayerView(state))).toBeNull();
    // Too old to matter.
    delete state.perception.roomVisits.rec_room;
    state.environment.evidence.find((e) => e.id === id)!.turn = T - 20;
    expect(traceLead(getPlayerView(state))).toBeNull();
  });

  it('follows other people\'s fresh tracks only when asked to, never its own', () => {
    const state = scene({ x: 12, y: 17 }, { x: 1, y: 18 });
    print(state, { x: 13, y: 17 }, 'E', 'BOOT', 'childs', T - 1);
    print(state, { x: 12, y: 17 }, 'W', 'BOOT', 'macready', T);
    expect(traceLead(getPlayerView(state))).toBeNull();
    expect(traceLead(getPlayerView(state), true)).toEqual({ x: 14, y: 17 });
    expect(getPlayerView(state).tracks.map((t) => t.mine)).toEqual([false, true]);
  });

  it('locks the door on an exposed Thing coming through it when badly hurt', () => {
    // MacReady on the Hangar side of hangar_e, the Thing out in the corridor.
    const state = scene({ x: 10, y: 17 }, { x: 1, y: 18 }, { x: 13, y: 17 });
    state.environment.doors.hangar_e = 'OPEN';
    state.crew.norris.exposed = true;
    state.crew.macready.hp = 1;
    const view = getPlayerView(state);
    expect(view.crew.find((c) => c.id === 'norris')).toMatchObject({ inSight: true, inReach: false });
    expect(chooseFairBotDoorAction(view)).toEqual({ type: 'DOOR', doorId: 'hangar_e', op: 'LOCK' });
    expect(chooseFairBotStep(view)).toEqual({ type: 'DOOR', doorId: 'hangar_e', op: 'LOCK' });
    step(state, { type: 'DOOR', doorId: 'hangar_e', op: 'LOCK' });
    // Locked by MacReady; the Thing may already have smashed it on its own move.
    expect(['LOCKED', 'BROKEN']).toContain(state.environment.doors.hangar_e);

    // Healthy: it fights instead. Not exposed: never.
    const healthy = scene({ x: 10, y: 17 }, { x: 1, y: 18 }, { x: 13, y: 17 });
    healthy.environment.doors.hangar_e = 'OPEN';
    healthy.crew.norris.exposed = true;
    expect(chooseFairBotDoorAction(getPlayerView(healthy))).toBeNull();
    const hidden = scene({ x: 10, y: 17 }, { x: 1, y: 18 }, { x: 13, y: 17 });
    hidden.environment.doors.hangar_e = 'OPEN';
    hidden.crew.macready.hp = 1;
    expect(chooseFairBotDoorAction(getPlayerView(hidden))).toBeNull();
  });

  it('keeps chooseFairBotAction returning plain Actions', () => {
    const view = getPlayerView(createGame(3));
    expect(chooseFairBotAction(view).type).not.toBe('DOOR');
  });
});
