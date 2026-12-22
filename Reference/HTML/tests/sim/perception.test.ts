import { describe, expect, it } from 'vitest';
import {
  buildEvidenceReceipt,
  chooseFairBotAction,
  computeEvidenceScore,
  createGame,
  CREW_IDS,
  getPlayerView,
  getRoomCenter,
  perceiveEvent,
  step,
  type CrewId,
  type RoomId,
  type SimState,
} from '../../src/sim';

/** MacReady in `room`; listed crew beside him; everyone else parked in the Storage room. */
function staged(nearby: CrewId[], room: RoomId = 'rec_room'): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  const c = getRoomCenter(room);
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = false;
    if (id === 'macready') m.pos = { ...c };
    else if (nearby.includes(id)) m.pos = { x: c.x + 1, y: c.y };
    else m.pos = { x: 17, y: 2 };
  }
  return state;
}

const HIDDEN_KEYS = ['infected', 'infectedOnTurn', 'suspicion', 'testedHuman', 'rngState', 'seed'];

function keysDeep(v: unknown, out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) v.forEach((x) => keysDeep(x, out));
  else if (v && typeof v === 'object') {
    for (const [k, x] of Object.entries(v)) {
      out.add(k);
      keysDeep(x, out);
    }
  }
  return out;
}

describe('PlayerView never leaks ground truth', () => {
  it('contains none of the hidden engine fields, anywhere', () => {
    const state = createGame(7);
    for (let i = 0; i < 25 && !state.ended; i++) step(state, chooseFairBotAction(getPlayerView(state)));
    const keys = keysDeep(getPlayerView(state));
    for (const k of HIDDEN_KEYS) expect(keys.has(k)).toBe(false);
  });

  it('is identical whether an unseen or untested crew member is infected or not', () => {
    const a = staged(['garry']);
    const b = staged(['garry']);
    b.crew.norris.infected = true; // out of sight
    b.crew.norris.infectedOnTurn = 0;
    b.crew.garry.infected = true; // in sight, warm room, no evidence yet
    b.crew.garry.infectedOnTurn = 0;
    b.crew.garry.suspicion = 80; // engine-internal; must not surface
    expect(getPlayerView(b)).toEqual(getPlayerView(a));
  });

  it('hides positions and HP of crew out of sight but keeps last-known sightings', () => {
    const state = staged(['garry']);
    step(state, { type: 'WAIT' });
    let view = getPlayerView(state);
    const norris = view.crew.find((c) => c.id === 'norris')!;
    expect(norris.inSight).toBe(false);
    expect(norris.pos).toBeNull();
    expect(norris.hp).toBeNull();

    const garry = view.crew.find((c) => c.id === 'garry')!;
    if (garry.inSight) {
      expect(garry.pos).toEqual(state.crew.garry.pos);
      expect(garry.lastSeen?.turn).toBe(state.turn);
    }

    // Walk MacReady away; Garry's dossier keeps where he was last seen.
    state.crew.macready.pos = { x: 2, y: 17 };
    const lastTurn = state.perception.lastSeen.garry?.turn;
    step(state, { type: 'WAIT' });
    view = getPlayerView(state);
    const after = view.crew.find((c) => c.id === 'garry')!;
    expect(after.inSight).toBe(false);
    expect(after.lastSeen?.turn).toBe(lastTurn);
  });

  it('returns a fresh object: mutating the view cannot alter the simulation', () => {
    const state = staged(['garry']);
    const view = getPlayerView(state);
    view.player.pos.x = 0;
    view.crew[1]!.maxHp = 99;
    view.bloodTest.wireTemp = 999;
    expect(state.crew.macready.pos.x).not.toBe(0);
    expect(state.crew.childs.maxHp).not.toBe(99);
    expect(state.bloodTest.wireTemp).not.toBe(999);
  });
});

describe('Player log redaction', () => {
  it('never logs a silent assimilation', () => {
    const state = staged(['garry']);
    state.turn = 4;
    state.crew.norris.infected = true;
    state.crew.norris.infectedOnTurn = 4;
    const e = { turn: 4, type: 'ASSIMILATION' as const, actorId: 'fuchs' as CrewId, targetId: 'norris' as CrewId, message: 'Norris was silently assimilated in Storage.' };
    expect(perceiveEvent(state, e)).toBeNull();
  });

  it('redacts unseen sabotage, repairs and deaths to public facts without names', () => {
    const state = staged([]);
    const sab = perceiveEvent(state, { turn: 3, type: 'SABOTAGE', actorId: 'norris', message: 'Power cuts out across Outpost 31! The generator has been sabotaged.' })!;
    expect(sab.subjectId).toBeUndefined();
    expect(sab.message).not.toContain('Norris');

    const fix = perceiveEvent(state, { turn: 3, type: 'REPAIR', actorId: 'norris', message: 'Norris restores generator power.' })!;
    expect(fix.message).not.toContain('Norris');

    state.crew.childs.pos = { x: 2, y: 17 }; // the killer has left the scene
    const death = perceiveEvent(state, { turn: 3, type: 'DEATH', targetId: 'norris', message: "Norris was killed by Childs's counterattack." })!;
    expect(death.message).toContain('Norris is found dead');
    expect(death.message).not.toContain('Childs');
    expect(death.message).not.toContain('killed by');
  });

  it('shows the full event when MacReady witnessed it', () => {
    const state = staged(['norris']);
    const msg = 'Norris attacks Garry (2d6+1=9, PARTIAL) for 1 dmg.';
    expect(perceiveEvent(state, { turn: 3, type: 'ATTACK', actorId: 'norris', targetId: 'garry', message: msg })?.message).toBe(msg);
    // Same fight, out of sight: nothing.
    state.crew.norris.pos = { x: 17, y: 2 };
    expect(perceiveEvent(state, { turn: 3, type: 'ATTACK', actorId: 'norris', targetId: 'garry', message: msg })).toBeNull();
  });

  it('over full games, the log holds only redacted text and records deaths and blood results', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const state = createGame(seed);
      while (!state.ended) step(state, chooseFairBotAction(getPlayerView(state)));
      const log = state.perception.log;
      expect(log.some((l) => l.message.includes('silently assimilated'))).toBe(false);
      expect(log.at(-1)!.type).toBe('GAME_END');
      for (const id of CREW_IDS) {
        if (!state.crew[id].alive && id !== 'macready') {
          expect(state.perception.knownDead[id]).toBeDefined();
          expect(getPlayerView(state).crew.find((c) => c.id === id)!.alive).toBe(false);
        }
        if (state.crew[id].testedHuman && id !== 'macready') {
          expect(state.perception.bloodResults[id]?.verdict).toBe('HUMAN');
        }
      }
    }
  });
});

describe('Evidence score (public information only)', () => {
  it('starts at the untested base, jumps on tells and contradictions, and resets on a negative test', () => {
    const state = staged(['garry']);
    state.turn = 10;
    expect(computeEvidenceScore(state, 'garry')).toBe(20);

    state.forensics.tells.push({ turn: 8, targetId: 'garry', kind: 'BREATH_VAPOR', detail: 'x' });
    state.forensics.contradictions.push({ turn: 9, kind: 'WITNESS', aboutTurn: 5, crewIds: ['garry'], message: 'x' });
    expect(computeEvidenceScore(state, 'garry')).toBe(20 + 30 + 25);

    state.perception.bloodResults.garry = { turn: 9, verdict: 'HUMAN' };
    expect(computeEvidenceScore(state, 'garry')).toBe(2); // 1 turn stale × 2
    state.turn = 60;
    expect(computeEvidenceScore(state, 'garry')).toBe(40); // staleness cap

    state.perception.bloodResults.garry = { turn: 59, verdict: 'THING' };
    expect(computeEvidenceScore(state, 'garry')).toBe(100);
  });

  it('breath seen fogging lowers the score; an exposed Thing is 100', () => {
    const state = staged(['garry'], 'kennel');
    state.stationTemp = 8; // Kennel runs 10°C colder: -2°C
    step(state, { type: 'OBSERVE', targetId: 'garry' });
    expect(state.perception.vaporClears.garry).toEqual([state.turn]);
    expect(computeEvidenceScore(state, 'garry')).toBe(10);
    state.crew.garry.exposed = true;
    expect(computeEvidenceScore(state, 'garry')).toBe(100);
  });
});

describe('Fog-of-war room memory', () => {
  it('records the last turn MacReady stood in each room', () => {
    const state = createGame(3);
    expect(state.perception.roomVisits.rec_room).toBe(0);
    state.crew.macready.pos = getRoomCenter('lab');
    step(state, { type: 'WAIT' });
    expect(getPlayerView(state).roomVisits.lab).toBe(1);
  });
});

describe('Fair bot', () => {
  it('plays a whole game from the view alone, deterministically', () => {
    const play = (): SimState => {
      const s = createGame(1982);
      while (!s.ended) step(s, chooseFairBotAction(getPlayerView(s)));
      return s;
    };
    const a = play();
    const b = play();
    expect(a.endReason).not.toBe('TURN_LIMIT');
    expect(a).toEqual(b);
  });
});

describe('Evidence receipt', () => {
  it('ranks CONTRADICTION, then TELL, then BLOOD_TEST_RESULT, then the rest; newest first within a rank', () => {
    const state = staged(['garry']);
    state.turn = 12;
    state.forensics.tells.push({ turn: 3, targetId: 'garry', kind: 'LINGUISTIC_SLIP', detail: 'slip' });
    state.forensics.tells.push({ turn: 7, targetId: 'garry', kind: 'BREATH_VAPOR', detail: 'no vapor' });
    state.forensics.contradictions.push({ turn: 5, kind: 'TESTIMONY', aboutTurn: 2, crewIds: ['garry', 'blair'], message: 'disagree' });
    state.forensics.statements.push({ turn: 9, speakerId: 'garry', aboutTurn: 8, claimedRoom: 'lab', claimedCompanions: [], text: '"I was in the lab."' });
    state.perception.bloodResults.garry = { turn: 2, verdict: 'HUMAN' };
    state.perception.vaporClears.garry = [10];

    const dossier = getPlayerView(state).crew.find((c) => c.id === 'garry')!;
    const receipt = buildEvidenceReceipt(dossier);
    expect(receipt.map((r) => r.kind)).toEqual([
      'CONTRADICTION',
      'TELL',
      'TELL',
      'BLOOD_TEST_RESULT',
      'VAPOR_CLEAR',
      'STATEMENT',
    ]);
    expect(receipt[1]!.turn).toBe(7);
    expect(receipt[1]!.weight).toBe(30);
    expect(receipt[0]!.weight).toBe(12);
    // Blair's dossier shows the shared TESTIMONY contradiction too.
    const blair = getPlayerView(state).crew.find((c) => c.id === 'blair')!;
    expect(buildEvidenceReceipt(blair).map((r) => r.kind)).toEqual(['CONTRADICTION']);
  });

  it('is empty for a crew member with no evidence', () => {
    const view = getPlayerView(staged(['garry']));
    expect(buildEvidenceReceipt(view.crew.find((c) => c.id === 'norris')!)).toEqual([]);
  });
});
