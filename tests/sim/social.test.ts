import { describe, expect, it } from 'vitest';
import {
  computeEvidenceScore,
  SOLO_RESTRAIN_EVIDENCE,
  accuse,
  checkInKey,
  averageTrustInPlayer,
  chooseFairBotAction,
  createGame,
  CREW_IDS,
  getPlayerView,
  getRoomCenter,
  getTrust,
  isRestrained,
  release,
  resolve2d6,
  SeededRng,
  step,
  TRUST_ACCUSE_BACKFIRE,
  TRUST_ACCUSE_CLEARED_BACKFIRE,
  TRUST_ATTACK_HEARD,
  TRUST_ATTACK_WITNESSED,
  TRUST_DEFAULT,
  updateSocial,
  type CrewId,
  type SimState,
} from '../../src/sim';

/**
 * MacReady in the Rec Room with `nearby`; everyone else parked in Storage. Nobody infected.
 * Every pair has just checked in, so the exact trust deltas below are not blurred by
 * M12 check-ins (covered in checkins.test.ts).
 */
function staged(nearby: CrewId[]): SimState {
  const state = createGame(1982, { maxTurns: 500 });
  const c = getRoomCenter('rec_room');
  let offset = 1;
  for (const id of CREW_IDS) {
    const m = state.crew[id];
    m.infected = false;
    m.infectedOnTurn = null;
    if (id === 'macready') m.pos = { ...c };
    else if (nearby.includes(id)) m.pos = { x: c.x + offset++, y: c.y };
    else m.pos = { x: 17, y: 2 };
  }
  for (const a of CREW_IDS) for (const b of CREW_IDS) if (a !== b) state.social.checkIns[checkInKey(a, b)] = state.turn;
  return state;
}

/** Strong public evidence on `id`: a vaporless breath tell and a WITNESS contradiction (score 75). */
function incriminate(state: SimState, id: CrewId): void {
  state.forensics.tells.push({ turn: 0, targetId: id, kind: 'BREATH_VAPOR', detail: 'x' });
  state.forensics.contradictions.push({ turn: 0, kind: 'WITNESS', aboutTurn: 0, crewIds: [id], message: 'x' });
}

function rngWhere(mod: number, pred: (total: number, outcome: string) => boolean): SeededRng {
  for (let s = 1; s < 100_000; s++) {
    const r = resolve2d6(new SeededRng(s), mod, 8);
    if (pred(r.total, r.outcome)) return new SeededRng(s);
  }
  throw new Error('no seed');
}

describe('Trust matrix', () => {
  it('starts at the default with deterministic station biases and no self-trust', () => {
    const a = createGame(1);
    const b = createGame(2);
    expect(a.social).toEqual(b.social);
    expect(getTrust(a, 'blair', 'copper')).toBe(TRUST_DEFAULT);
    expect(getTrust(a, 'garry', 'macready')).toBe(40);
    expect(a.social.trust.macready.macready).toBeUndefined();
    expect(a.social.mutiny).toBe('NONE');
  });

  it('a negative blood test raises everyone\'s trust in the subject and credits MacReady', () => {
    const state = staged(['garry']);
    const from = state.events.length;
    state.events.push({ turn: 1, type: 'BLOOD_TEST_RESULT', actorId: 'macready', targetId: 'garry', message: 'NEGATIVE. Garry is human.' });
    updateSocial(state, from);
    expect(getTrust(state, 'blair', 'garry')).toBe(TRUST_DEFAULT + 15);
    expect(getTrust(state, 'blair', 'macready')).toBe(TRUST_DEFAULT + 5);
  });

  it('attacking someone who looks human costs trust: more from witnesses than from hearsay', () => {
    const state = staged(['garry', 'blair']);
    const from = state.events.length;
    state.events.push({ turn: 1, type: 'ATTACK', actorId: 'macready', targetId: 'garry', message: 'x' });
    updateSocial(state, from);
    expect(getTrust(state, 'blair', 'macready')).toBe(TRUST_DEFAULT - TRUST_ATTACK_WITNESSED);
    expect(getTrust(state, 'fuchs', 'macready')).toBe(TRUST_DEFAULT - TRUST_ATTACK_HEARD);
    expect(getTrust(state, 'garry', 'macready')).toBe(40 - TRUST_ATTACK_WITNESSED);
  });
});

describe('ACCUSE', () => {
  it('a convincing accusation in front of witnesses gets the suspect restrained', () => {
    const state = staged(['garry', 'blair', 'norris']);
    incriminate(state, 'garry');
    // influence 3 - 2, evidence 75 → +1: total modifier +2.
    expect(accuse(state, rngWhere(2, (t, o) => t >= 8 && o !== 'CRITICAL'), 'garry')).toBe(true);
    expect(getTrust(state, 'blair', 'garry')).toBe(TRUST_DEFAULT - 25);
    expect(isRestrained(state, 'garry')).toBe(true);
    expect(state.events.map((e) => e.type)).toEqual(expect.arrayContaining(['ACCUSE', 'RESTRAIN']));
  });

  it('with nobody else present, only damning evidence lets MacReady tie someone up himself', () => {
    const weak = staged(['garry']);
    accuse(weak, rngWhere(2, (t) => t >= 12), 'garry');
    expect(computeEvidenceScore(weak, 'garry')).toBeLessThan(SOLO_RESTRAIN_EVIDENCE);
    expect(isRestrained(weak, 'garry')).toBe(false);

    const damning = staged(['garry']);
    incriminate(damning, 'garry');
    expect(computeEvidenceScore(damning, 'garry')).toBeGreaterThanOrEqual(SOLO_RESTRAIN_EVIDENCE);
    accuse(damning, rngWhere(2, (t) => t >= 8 && t < 12), 'garry');
    expect(isRestrained(damning, 'garry')).toBe(true);
    expect(damning.events.some((e) => e.type === 'ACCUSE' && e.message.includes('flamethrower'))).toBe(true);
  });

  it('a failed accusation costs MacReady trust, more if the target was just cleared', () => {
    const state = staged(['garry', 'blair']);
    accuse(state, rngWhere(-1, (t) => t < 8), 'garry');
    expect(getTrust(state, 'blair', 'macready')).toBe(TRUST_DEFAULT - TRUST_ACCUSE_BACKFIRE);
    expect(isRestrained(state, 'garry')).toBe(false);

    const cleared = staged(['garry', 'blair']);
    cleared.perception.bloodResults.garry = { turn: 0, verdict: 'HUMAN' };
    accuse(cleared, rngWhere(-4, (t) => t < 8), 'garry');
    expect(getTrust(cleared, 'blair', 'macready')).toBe(TRUST_DEFAULT - TRUST_ACCUSE_CLEARED_BACKFIRE);
  });

  it('refuses targets out of reach, already restrained, exposed, or MacReady himself', () => {
    const state = staged(['garry']);
    expect(accuse(state, new SeededRng(1), 'norris')).toBe(false);
    expect(accuse(state, new SeededRng(1), 'macready')).toBe(false);
    state.social.restrained.garry = 0;
    expect(accuse(state, new SeededRng(1), 'garry')).toBe(false);
  });
});

describe('Restraint', () => {
  it('a restrained crew member does not move, and a restrained Thing cannot assimilate', () => {
    const state = staged(['garry']);
    state.crew.garry.infected = true;
    state.crew.garry.infectedOnTurn = 0;
    state.social.restrained.garry = 0;
    // Leave Garry alone with Blair: a prime assimilation chance he cannot take.
    state.crew.macready.pos = { x: 2, y: 17 };
    state.crew.blair.pos = { ...state.crew.garry.pos };
    const pos = { ...state.crew.garry.pos };
    for (let i = 0; i < 10; i++) step(state, { type: 'WAIT' });
    expect(state.crew.garry.pos).toEqual(pos);
    expect(state.events.some((e) => e.type === 'ASSIMILATION' && e.actorId === 'garry')).toBe(false);
  });

  it('RELEASE unties a crew member MacReady can reach', () => {
    const state = staged(['garry']);
    state.social.restrained.garry = 0;
    expect(release(state, 'garry')).toBe(true);
    expect(isRestrained(state, 'garry')).toBe(false);
    expect(release(state, 'garry')).toBe(false);
  });

  it('an exposed Thing tears free of its bonds', () => {
    const state = staged(['garry', 'blair']);
    state.crew.garry.infected = true;
    state.social.restrained.garry = 0;
    state.crew.garry.exposed = true;
    updateSocial(state, state.events.length);
    expect(isRestrained(state, 'garry')).toBe(false);
    expect(state.events.at(-1)!.message).toContain('tears free');
  });
});

describe('Mutiny', () => {
  it('warns as trust slides, then ends the game when the crew ties MacReady up', () => {
    const state = staged(['garry', 'blair']);
    state.crew.norris.infected = true; // keep a Thing alive so the game can't end in a human win
    for (const id of CREW_IDS) if (id !== 'macready') state.social.trust[id].macready = 30;
    updateSocial(state, state.events.length);
    expect(state.social.mutiny).toBe('WARNING');
    expect(getPlayerView(state).crewMood).toBe('wary');

    for (const id of CREW_IDS) if (id !== 'macready') state.social.trust[id].macready = 10;
    expect(averageTrustInPlayer(state)).toBe(10);
    step(state, { type: 'WAIT' });
    expect(state.ended).toBe(true);
    expect(state.endReason).toBe('MACREADY_RESTRAINED');
    expect(state.social.mutiny).toBe('MUTINY');
    expect(getPlayerView(state).log.some((l) => l.type === 'MUTINY')).toBe(true);
  });
});

describe('Player view of the social layer', () => {
  it('shows restraint and crew mood, never the raw trust matrix', () => {
    const state = staged(['garry']);
    state.social.restrained.garry = 0;
    const view = getPlayerView(state);
    expect(view.crew.find((c) => c.id === 'garry')!.restrained).toBe(true);
    expect(view.crewMood).toBe('guarded');
    expect(view.mutiny).toBe('NONE');
    expect(JSON.stringify(view)).not.toContain('"trust"');
  });
});

describe('Social fair bot', () => {
  it('uses ACCUSE in real games, deterministically', () => {
    let accusations = 0;
    let restraints = 0;
    for (let seed = 1; seed <= 150; seed++) {
      const s = createGame(seed);
      while (!s.ended) step(s, chooseFairBotAction(getPlayerView(s), { social: true }));
      accusations += s.events.filter((e) => e.type === 'ACCUSE').length;
      restraints += s.events.filter((e) => e.type === 'RESTRAIN' && e.message.includes('tied')).length;
    }
    expect(accusations).toBeGreaterThan(0);
    expect(restraints).toBeGreaterThan(0);

    const play = (): SimState => {
      const s = createGame(77);
      while (!s.ended) step(s, chooseFairBotAction(getPlayerView(s), { social: true }));
      return s;
    };
    expect(play()).toEqual(play());
  });
});
