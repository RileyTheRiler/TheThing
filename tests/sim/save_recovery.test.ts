import { describe, expect, it } from 'vitest';
import {
  chooseFairBotStep,
  createGame,
  deserializeState,
  getActiveTriggers,
  getActorOrder,
  getContractEvents,
  MAX_SAVED_TURNS,
  observe,
  getPlayerView,
  SAVE_SCHEMA_VERSION,
  SaveValidationError,
  serializeState,
  step,
  type SimConfig,
  type SimState,
} from '../../src/sim';

const MODES: SimConfig[] = [{}, { adversary: 'adaptive' }];
type Json = Record<string, any>;

const botStep = (s: SimState): void => {
  step(s, chooseFairBotStep(getPlayerView(s), { social: true, rescue: true }));
};

/** Everything derived from a state that a shell or port reads. */
const derived = (s: SimState) => ({
  frame: observe(s),
  events: getContractEvents(s),
  triggers: getActiveTriggers(s),
  order: getActorOrder(s),
});

/** A save of `s` as schema `version` wrote it: every later field removed. */
function saveAs(s: SimState, version: number): Json {
  const env = JSON.parse(serializeState(s)) as Json;
  const st = env.state;
  env.version = version;
  if (version < 10) delete st.social.checkIns;
  if (version < 9) {
    delete st.forensics.physical;
    st.forensics.contradictions = st.forensics.contradictions.filter((c: Json) => c.kind !== 'PHYSICAL');
  }
  if (version < 8) delete st.environment;
  if (version < 7) delete st.perception.deathReports;
  if (version < 6) {
    delete st.endDetail;
    delete st.station.rescueEta;
  }
  if (version < 5) {
    delete st.station;
    delete st.perception.readings;
  }
  if (version < 4) delete st.adversary;
  if (version < 3) delete st.social;
  if (version < 2) delete st.perception;
  return env;
}

/** A running game with some history: deaths, statements, traces and a check-in. */
function midGame(config: SimConfig = {}): SimState {
  for (let seed = 1; ; seed++) {
    const s = createGame(seed, config);
    while (!s.ended && s.turn < 18) botStep(s);
    const rich = s.events.some((e) => e.type === 'DEATH') && s.forensics.statements.length > 0;
    if (!s.ended && rich && s.environment.discovered.length > 0) return s;
  }
}

/** Loads `json`; returns the state, or null for a clean rejection. Anything else throws. */
function tryLoad(json: string): SimState | null {
  try {
    return deserializeState(json);
  } catch (err) {
    if (err instanceof SaveValidationError && err.path.startsWith('$')) return null;
    throw err;
  }
}

function rejects(edit: (state: Json) => void, path: string, version = SAVE_SCHEMA_VERSION): void {
  const env = saveAs(midGame(), version);
  edit(env.state);
  let error: unknown;
  try {
    deserializeState(JSON.stringify(env));
  } catch (err) {
    error = err;
  }
  expect(error, path).toBeInstanceOf(SaveValidationError);
  expect((error as SaveValidationError).path).toBe(path);
}

describe('Reloading a healthy game', () => {
  for (const config of MODES) {
    it(`${config.adversary ?? 'classic'}: every turn of 30 games restores the same views, events, triggers and order`, () => {
      for (let seed = 1; seed <= 30; seed++) {
        const s = createGame(seed, config);
        for (;;) {
          const text = serializeState(s);
          const loaded = deserializeState(text);
          expect(serializeState(loaded)).toBe(text);
          // Compared as text: it is much faster than a deep comparison and just as strict.
          expect(JSON.stringify(derived(loaded))).toBe(JSON.stringify(derived(s)));
          if (s.ended) break;
          botStep(s);
        }
      }
    }, 30_000);
  }

  it('every older version loads at every turn, and plays on to an ending', () => {
    for (let version = 1; version < SAVE_SCHEMA_VERSION; version++) {
      for (const config of MODES) {
        const s = createGame(version, config);
        while (!s.ended) {
          botStep(s);
          // Before v3 there was no mutiny to end a game with.
          if (version < 3 && s.endReason === 'MACREADY_RESTRAINED') break;
          const loaded = deserializeState(JSON.stringify(saveAs(s, version)));
          expect([loaded.turn, loaded.rngState]).toEqual([s.turn, s.rngState]);
          if (s.turn % 10 !== 0) continue;
          while (!loaded.ended) botStep(loaded);
          expect(loaded.endReason).not.toBe('TURN_LIMIT');
        }
      }
    }
  });
});

describe('Damaged saves', () => {
  it('are rejected at any length short of the whole text', () => {
    const text = serializeState(midGame());
    for (let length = 0; length < text.length; length += 97) expect(tryLoad(text.slice(0, length))).toBeNull();
    expect(tryLoad(text.slice(0, -1))).toBeNull();
    expect(tryLoad(`${text}x`)).toBeNull();
    for (const other of ['null', '[]', '"save"', '{}', '7']) expect(tryLoad(other)).toBeNull();
  });

  it('either fail cleanly or load as a game that plays to an ending, whichever field is wrong', () => {
    const wrong = [null, -1, 0, 3.5, 1e9, 1e300, '', 'macready', true, [], {}, undefined];
    let rejected = 0;
    for (let version = 1; version <= SAVE_SCHEMA_VERSION; version++) {
      const env = saveAs(midGame(MODES[version % 2]), version);
      // Two entries of each list stand in for the rest.
      const fields: [Json, string][] = [];
      const collect = (node: Json): void => {
        const keys = Object.keys(node);
        for (const key of Array.isArray(node) ? keys.slice(-2) : keys) {
          fields.push([node, key]);
          if (node[key] && typeof node[key] === 'object') collect(node[key]);
        }
      };
      collect(env);
      fields.forEach(([node, key], i) => {
        const original = node[key];
        // Rotate through the wrong values; ten versions between them cover each field well.
        for (const offset of [0, 5]) {
          node[key] = wrong[(i + version + offset) % wrong.length];
          const loaded = tryLoad(JSON.stringify(env));
          if (!loaded) rejected += 1;
          else {
            derived(loaded);
            let turns = 0;
            while (!loaded.ended && turns++ <= 130) botStep(loaded);
            expect(loaded.ended, `v${version} ${key}`).toBe(true);
            deserializeState(serializeState(loaded));
          }
        }
        node[key] = original;
      });
    }
    expect(rejected).toBeGreaterThan(1000);
  }, 30_000);

  it('leave a running game untouched when a load fails', () => {
    const live = midGame();
    const before = serializeState(live);
    const broken = JSON.parse(before) as Json;
    // The last section read, so everything before it has already been built.
    broken.state.environment.events = 'gone';
    const input = JSON.stringify(broken);
    expect(tryLoad(input)).toBeNull();
    expect(serializeState(live)).toBe(before);
    expect(serializeState(deserializeState(before))).toBe(before);
  });
});

describe('Tampered saves', () => {
  it('cannot use a turn so large that loading or playing never finishes', () => {
    // Before v5 the storm schedule is replayed up to the saved turn.
    for (const version of [1, 4, 10]) {
      rejects((s) => (s.turn = s.maxTurns = 1e300), '$.state.maxTurns', version);
      rejects((s) => (s.turn = s.maxTurns = MAX_SAVED_TURNS + 1), '$.state.maxTurns', version);
    }
    rejects((s) => (s.turn = s.maxTurns + 1), '$.state.turn');
    rejects((s) => (s.environment.nextEvidenceId = 1e300), '$.state.environment.nextEvidenceId');
  });

  it('cannot put anything on record after the saved turn', () => {
    rejects((s) => (s.events[0].turn = s.turn + 1), '$.state.events[0].turn');
    rejects((s) => (s.forensics.statements[0].aboutTurn = 99), '$.state.forensics.statements[0].aboutTurn');
    rejects((s) => (s.perception.log[0].turn = 99), '$.state.perception.log[0].turn');
    rejects((s) => (s.perception.lastSeen.garry.turn = 99), '$.state.perception.lastSeen.garry.turn');
    rejects((s) => (s.crew.garry.testedTurn = 99), '$.state.crew.garry.testedTurn');
    rejects((s) => (s.environment.evidence[0].turn = 99), '$.state.environment.evidence[0].turn');
  });

  it('cannot contradict themselves about people or evidence', () => {
    rejects((s) => (s.crew.garry.isPlayer = true), '$.state.crew.garry.isPlayer');
    rejects((s) => Object.assign(s.crew.macready, { alive: true, hp: 0 }), '$.state.crew.macready.alive');
    rejects((s) => {
      Object.assign(s.crew.garry, { alive: true, hp: 1 });
      s.perception.knownDead.garry = 1;
    }, '$.state.perception.knownDead.garry');
    rejects((s) => (s.crew.macready.stats.prowess = 99), '$.state.crew.macready.stats.prowess');
    rejects((s) => (s.crew.macready.maxHp = 1e6), '$.state.crew.macready.maxHp');
    rejects((s) => (s.stationTemp = 1e6), '$.state.stationTemp');
    rejects((s) => (s.bloodTest.targetId = 'macready'), '$.state.bloodTest.targetId');
    rejects((s) => s.environment.discovered.push(s.environment.nextEvidenceId), '$.state.environment.discovered');
    rejects((s) => s.environment.evidence.push(s.environment.evidence[0]), '$.state.environment.evidence');
  });
});
