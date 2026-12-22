import { describe, expect, it } from 'vitest';
import {
  buildEvidenceRecords,
  chooseFairBotStep,
  createGame,
  CREW_IDS,
  getDirectedTrust,
  getEnvironmentView,
  getPlayerView,
  getTrust,
  isRestrained,
  isWalkable,
  observe,
  perceiveTurn,
  serializeState,
  step,
  tileAt,
  tileIndex,
  type CrewId,
  type EvidenceRecord,
  type SimState,
} from '../../src/sim';

/** Fair-bot games over both adversaries, calling `visit` on every turn. */
function playGames(seeds: number, visit: (s: SimState) => void): void {
  for (let seed = 1; seed <= seeds; seed++) {
    const s = createGame(seed, seed % 2 ? {} : { adversary: 'adaptive' });
    visit(s);
    while (!s.ended) {
      step(s, chooseFairBotStep(getPlayerView(s), { social: true }));
      visit(s);
    }
  }
}

const unseen = (s: SimState): CrewId[] => {
  const view = getPlayerView(s);
  return view.crew.filter((c) => !c.isPlayer && !c.inSight && s.crew[c.id].alive).map((c) => c.id);
};

/** Each entry changes one kind of hidden fact. Returns false if there was nothing to change. */
const HIDDEN_CHANGES: Record<string, (s: SimState) => boolean> = {
  'who is infected': (s) => {
    const ids = CREW_IDS.filter((id) => id !== 'macready' && !s.crew[id].exposed);
    for (const id of ids) {
      const m = s.crew[id];
      m.infected = !m.infected;
      m.infectedOnTurn = m.infected ? s.turn : null;
      m.suspicion = 100 - m.suspicion;
    }
    return ids.length > 0;
  },
  'random and weather streams': (s) => {
    s.rngState ^= 0x5eed;
    s.station.weatherRngState ^= 0x5eed;
    s.station.stormChangeTurn += 3;
    return true;
  },
  'what the crew think of each other': (s) => {
    for (const a of CREW_IDS) {
      for (const b of CREW_IDS) if (a !== b && a !== 'macready' && b !== 'macready') s.social.trust[a][b] = 7;
    }
    s.social.checkIns = {};
    return true;
  },
  'which crew member trusts MacReady': (s) => {
    // Swapping two opinions keeps the overall mood, which is public.
    const voters = CREW_IDS.filter((id) => {
      const m = s.crew[id];
      return !m.isPlayer && m.alive && !m.exposed && !isRestrained(s, id);
    });
    const low = voters.find((id) => getTrust(s, id, 'macready') !== getTrust(s, voters[0]!, 'macready'));
    if (!low) return false;
    const other = getTrust(s, voters[0]!, 'macready');
    s.social.trust[voters[0]!].macready = getTrust(s, low, 'macready');
    s.social.trust[low].macready = other;
    return true;
  },
  'where unseen crew are and how hurt': (s) => {
    const ids = unseen(s);
    const visible = new Set(getEnvironmentView(s).visibleTiles.map(tileIndex));
    const spot = Array.from({ length: 400 }, (_, i) => i).find((i) => !visible.has(i) && isWalkable(tileAt(i)))!;
    for (const id of ids) {
      s.crew[id].pos = tileAt(spot);
      s.crew[id].hp = 1;
    }
    return ids.length > 0;
  },
  'who left footprints, and undiscovered traces': (s) => {
    let changed = false;
    for (const f of s.environment.footprints) {
      if (f.makerId === 'macready') continue;
      f.makerId = f.makerId === 'blair' ? 'garry' : 'blair';
      changed = true;
    }
    for (const e of s.environment.evidence) {
      if (s.environment.discovered.includes(e.id)) continue;
      e.detail = 'SECRET';
      changed = true;
    }
    return changed;
  },
  'how many traces he has not found': (s) => {
    // As if five more things had happened out of sight before anything he found.
    const env = s.environment;
    for (const e of env.evidence) e.id += 5;
    for (const e of env.events) if (e.evidenceId !== undefined) e.evidenceId += 5;
    for (const c of s.forensics.physical) if (c.evidenceId !== null) c.evidenceId += 5;
    env.discovered = env.discovered.map((id) => id + 5);
    env.nextEvidenceId += 5;
    return env.discovered.length > 0;
  },
  'what the Things have learned and where everyone was': (s) => {
    s.adversary.alibiDiscipline = s.adversary.alibiDiscipline ? 0 : 1;
    s.forensics.whereabouts = [];
    return true;
  },
};

describe('Hidden state never reaches the observer', () => {
  for (const [what, change] of Object.entries(HIDDEN_CHANGES)) {
    it(`the frame is identical whatever ${what} is`, () => {
      let changed = 0;
      playGames(12, (s) => {
        // A dead MacReady sees nothing, and an ended game has nothing left to hide.
        if (s.ended) return;
        const twin = structuredClone(s);
        if (!change(twin)) return;
        changed += 1;
        expect(observe(twin)).toEqual(observe(s));
      });
      expect(changed).toBeGreaterThan(20);
    });
  }

  it('acts out of sight leave no trace in the frame', () => {
    let checked = 0;
    playGames(12, (s) => {
      if (s.ended) return;
      const [a, b] = unseen(s);
      if (!a || !b) return;
      const quiet = structuredClone(s);
      const busy = structuredClone(s);
      const from = busy.events.length;
      const at = { turn: s.turn, actorId: a, targetId: b };
      busy.crew[b].infected = true;
      busy.crew[b].infectedOnTurn = s.turn;
      busy.events.push(
        { ...at, type: 'ASSIMILATION', message: 'SECRET silently assimilated' },
        { ...at, type: 'ATTACK', message: 'SECRET attack' },
        { ...at, type: 'OBSERVE', message: 'SECRET talk' },
        { turn: s.turn, type: 'SABOTAGE', actorId: a, message: 'SECRET radio smashed' },
      );
      perceiveTurn(quiet, from);
      perceiveTurn(busy, from);
      expect(observe(busy)).toEqual(observe(quiet));
      checked += 1;
    });
    expect(checked).toBeGreaterThan(20);
  });

  it('no hidden field name appears anywhere in a frame', () => {
    const hidden = ['infected', 'infectedOnTurn', 'suspicion', 'testedHuman', 'rngState', 'weatherRngState', 'seed'];
    hidden.push('trust', 'checkIns', 'makerId', 'whereabouts', 'adversary', 'snowSteps', 'stormChangeTurn');
    const pattern = new RegExp(`"(${hidden.join('|')})":`);
    playGames(6, (s) => {
      expect(JSON.stringify(observe(s))).not.toMatch(pattern);
    });
  });

  it('wraps the existing views unchanged and cannot alter the game', () => {
    const s = createGame(5);
    for (let i = 0; i < 15; i++) step(s, chooseFairBotStep(getPlayerView(s)));
    const before = serializeState(s);
    const frame = observe(s);
    expect(frame.tick).toBe(s.turn);
    expect(frame.view).toEqual(getPlayerView(s));
    expect(frame.environment).toEqual(getEnvironmentView(s));
    frame.view.crew[0]!.name = 'changed';
    frame.environment.doors[0]!.state = 'BROKEN';
    for (const e of frame.evidence) e.subjectIds.push('blair');
    expect(serializeState(s)).toBe(before);
  });
});

describe('Public evidence numbers', () => {
  it('match across the player view, the environment log and physical clues, and never change', () => {
    let clues = 0;
    let texts = new Map<number, string>();
    playGames(30, (s) => {
      if (s.turn === 0) texts = new Map();
      const { view, environment } = observe(s);
      expect(environment.evidence).toEqual(view.evidence);
      for (const e of environment.events) {
        if (e.kind !== 'EVIDENCE_FOUND') continue;
        expect(e.evidenceId).toBeGreaterThan(0);
        expect(texts.get(e.evidenceId!) ?? e.message).toBe(e.message);
        texts.set(e.evidenceId!, e.message);
      }
      // Found in order, so the numbers have no gaps to read anything into.
      expect([...texts.keys()].sort((a, b) => a - b)).toEqual([...texts.keys()].map((_, i) => i + 1));
      for (const e of view.evidence) expect(texts.has(e.id)).toBe(true);
      for (const c of view.crew.flatMap((m) => m.physicalClues)) {
        if (c.evidenceId === null) continue;
        expect(texts.has(c.evidenceId)).toBe(true);
        clues += 1;
      }
    });
    expect(clues).toBeGreaterThan(0);
  });
});

describe('Evidence provenance', () => {
  it('gives every record a source and turns, once each, and keeps ids between turns', () => {
    const kinds = new Set<string>();
    let previous = new Map<string, EvidenceRecord>();
    playGames(40, (s) => {
      const { view, environment, evidence } = observe(s);
      expect(buildEvidenceRecords(view, environment)).toEqual(evidence);
      const now = new Map(evidence.map((r) => [r.id, r]));
      expect(now.size).toBe(evidence.length);
      let last = -1;
      for (const r of evidence) {
        kinds.add(`${r.kind}:${r.source}`);
        const when = r.learnedTurn ?? r.aboutTurn;
        expect(when).toBeGreaterThanOrEqual(last);
        expect(when).toBeLessThanOrEqual(s.turn);
        last = when;
        if (r.source !== 'TOLD') expect(r.informantId).toBeNull();
        if (r.kind === 'STATEMENT') expect(r.informantId).toBe(r.subjectIds[0]);
        const before = previous.get(r.id);
        if (before && s.turn > 0) expect(r.kind).toBe(before.kind);
      }
      if (s.turn > 0) {
        // Nothing MacReady was told or worked out disappears from one turn to the next.
        for (const [id, r] of previous) {
          if (r.kind === 'STATEMENT' || r.kind === 'CONTRADICTION' || r.kind === 'DEATH') expect(now.get(id)).toEqual(r);
        }
      }
      previous = now;
    });
    expect([...kinds].sort()).toEqual([
      'BLOOD_TEST:TESTED',
      'CONTRADICTION:DEDUCED',
      'DEATH:TOLD',
      'DEATH:WITNESSED',
      'PHYSICAL_CLUE:WITNESSED',
      'STATEMENT:TOLD',
      'TELL:WITNESSED',
      'TRACE:FOUND',
      'VAPOR_CLEAR:WITNESSED',
    ]);
  });
});

describe('Directed trust (authoritative side)', () => {
  it('lists every ordered pair, and each direction separately', () => {
    const s = createGame(1);
    const edges = getDirectedTrust(s);
    expect(edges.length).toBe(CREW_IDS.length * (CREW_IDS.length - 1));
    const trust = (a: CrewId, b: CrewId) => edges.find((e) => e.observerId === a && e.subjectId === b)!.trust;
    expect(trust('palmer', 'macready')).toBe(60);
    expect(trust('macready', 'palmer')).toBe(50);
    for (const e of edges) expect(e.trust).toBe(getTrust(s, e.observerId, e.subjectId));
  });
});
