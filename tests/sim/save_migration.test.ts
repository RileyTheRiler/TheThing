import { describe, expect, it } from 'vitest';
import {
  chooseFairBotAction,
  createGame,
  createHiveMemory,
  createInitialSocial,
  CREW_IDS,
  deserializeState,
  FUEL_DRUMS_START,
  FUEL_START,
  getEndgameReport,
  getPlayerView,
  getRoomCenter,
  SAVE_SCHEMA_VERSION,
  createEnvironment,
  SaveValidationError,
  serializeState,
  step,
  type BotOptions,
  type SimConfig,
  type SimState,
} from '../../src/sim';

/**
 * Milestones 6–10 + Environmental Simulation + Environmental Forensics save coverage:
 * every older schema (v1–v8) migrates into a playable v9 game, and current saves round-trip exactly, mid-game and after both helicopter endings.
 */

const BOT: BotOptions = { fair: true, social: true, rescue: true };
const botStep = (s: SimState): void => {
  step(s, chooseFairBotAction(getPlayerView(s), BOT));
};

/** A deterministic mid-game: the first seed from `from` still running at `turns`. */
function midGame(turns: number, config: SimConfig = {}, from = 1): SimState {
  for (let seed = from; seed < from + 500; seed++) {
    const s = createGame(seed, config);
    while (!s.ended && s.turn < turns) botStep(s);
    if (!s.ended) return s;
  }
  throw new Error('no running mid-game found');
}

function playOut(s: SimState): SimState {
  let guard = 0;
  while (!s.ended) {
    if (guard++ > s.maxTurns + 5) throw new Error('stalled');
    botStep(s);
  }
  return s;
}

type Env = { schema: string; version: number; state: Record<string, any> };

/** Downgrades a current save to `version` by stripping every field added after it. */
function downgrade(state: SimState, version: number): string {
  const env = JSON.parse(serializeState(state)) as Env;
  env.version = version;
  const st = env.state;
  if (version < 10 && st.social) delete st.social.checkIns;
  if (version < 9) {
    delete st.forensics.physical;
    st.forensics.contradictions = st.forensics.contradictions.filter((c: { kind: string }) => c.kind !== 'PHYSICAL');
  }
  if (version < 8) delete st.environment;
  if (version < 7 && st.perception) delete st.perception.deathReports;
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
  return JSON.stringify(env);
}

function rejectPath(json: string): string {
  try {
    deserializeState(json);
  } catch (err) {
    expect(err).toBeInstanceOf(SaveValidationError);
    return (err as SaveValidationError).path;
  }
  throw new Error('save was accepted');
}

/** Forensics as a pre-v9 save holds it: no physical clues or PHYSICAL contradictions. */
function preV9Forensics(s: SimState): SimState['forensics'] {
  return {
    ...s.forensics,
    contradictions: s.forensics.contradictions.filter((c) => c.kind !== 'PHYSICAL'),
    physical: [],
  };
}

describe('Save migration v1–v9 → v10', () => {
  // Turn 40 is past the first storm change (turn 14–24) for every seed.
  const original = midGame(40);

  it('the fixture is a running mid-game past the first storm change', () => {
    expect(original.ended).toBe(false);
    expect(original.turn).toBe(40);
    expect(original.station.stormChangeTurn).toBeGreaterThan(40);
  });

  for (const version of [1, 2, 3, 4, 5, 6, 7, 8, 9]) {
    describe(`v${version}`, () => {
      const json = downgrade(original, version);

      it('loads, keeps the core simulation, and defaults only what the version lacked', () => {
        const migrated = deserializeState(json);
        // Core simulation state is identical.
        for (const key of ['seed', 'rngState', 'turn', 'maxTurns', 'powerOn', 'stationTemp', 'crew', 'crewOrder', 'bloodTest', 'events', 'ended', 'endReason'] as const) {
          expect(migrated[key]).toEqual(original[key]);
        }
        // Pre-v9: forensics load whole, with no physical clues yet.
        expect(migrated.forensics).toEqual(version >= 9 ? original.forensics : preV9Forensics(original));
        // Older layers survive; newer ones get their defaults.
        if (version >= 2) {
          expect({ ...migrated.perception, readings: null, deathReports: null }).toEqual({
            ...original.perception,
            readings: null,
            deathReports: null,
          });
        } else {
          expect(migrated.perception.bloodResults).toEqual(original.perception.bloodResults);
          expect(migrated.perception.knownDead).toEqual(original.perception.knownDead);
        }
        expect(migrated.social).toEqual(version >= 3 ? { ...original.social, checkIns: {} } : createInitialSocial(CREW_IDS));
        expect(migrated.adversary).toEqual(version >= 4 ? original.adversary : createHiveMemory('classic'));
        if (version < 6) expect(migrated.endDetail).toBeNull();
        if (version < 6) expect(migrated.station.rescueEta).toBeNull();
        // Pre-v8: every door closed, no prints or evidence yet.
        expect(migrated.environment).toEqual(version >= 8 ? original.environment : createEnvironment());
        // Death reports are rebuilt blind: same victims, turns and body locations, no named finders.
        if (version >= 7) {
          expect(migrated.perception.deathReports).toEqual(original.perception.deathReports);
          return;
        }
        const blind = (rs: SimState['perception']['deathReports']) =>
          rs.map((r) => ({ victimId: r.victimId, turn: r.turn, location: r.location }));
        expect(blind(migrated.perception.deathReports)).toEqual(blind(original.perception.deathReports));
        for (const r of migrated.perception.deathReports) {
          if (r.victimId === 'macready') continue;
          expect(r).toMatchObject({ witnessed: false, witnesses: [], discovererId: null, method: 'ROLL_CALL', cause: null });
        }

        if (version >= 5) {
          expect({ ...migrated.station, rescueEta: original.station.rescueEta }).toEqual(original.station);
          expect(migrated.perception.readings).toEqual(original.perception.readings);
        } else {
          // No station history: fresh fuel, drums and radio, and no gauge readings...
          expect(migrated.station.fuel).toBe(FUEL_START);
          expect(migrated.station.fuelDrums).toBe(FUEL_DRUMS_START);
          expect(migrated.station.radio).toBe('ONLINE');
          expect(migrated.station.carryingFuel).toBe(false);
          expect(migrated.perception.readings).toEqual({ fuel: null, fuelDrums: null, radio: null });
          // ...but the seeded blizzard schedule is caught up to the saved turn exactly.
          const weather = (s: SimState) => ({
            stormActive: s.station.stormActive,
            stormChangeTurn: s.station.stormChangeTurn,
            weatherRngState: s.station.weatherRngState,
          });
          expect(weather(migrated)).toEqual(weather(original));
        }
      });

      it('re-saves as v10, round-trips exactly, and plays on deterministically to an ending', () => {
        const migrated = deserializeState(json);
        const resaved = serializeState(migrated);
        expect(JSON.parse(resaved).version).toBe(SAVE_SCHEMA_VERSION);
        expect(SAVE_SCHEMA_VERSION).toBe(10);
        expect(deserializeState(resaved)).toEqual(migrated);

        const a = playOut(deserializeState(json));
        const b = playOut(deserializeState(json));
        expect(a.ended).toBe(true);
        expect(a.endReason).not.toBe('TURN_LIMIT');
        expect(serializeState(a)).toBe(serializeState(b));
      });
    });
  }

  it('v4 keeps adaptive hive memory; v3 falls back to classic Things', () => {
    const adaptive = midGame(30, { adversary: 'adaptive' });
    expect(deserializeState(downgrade(adaptive, 4)).adversary).toEqual(adaptive.adversary);
    expect(deserializeState(downgrade(adaptive, 3)).adversary.mode).toBe('classic');
  });

  it('a pre-v5 save from turn 0 gets exactly the fresh station of its seed', () => {
    const fresh = createGame(44);
    expect(deserializeState(downgrade(fresh, 4)).station).toEqual(fresh.station);
  });

  it('the v9 fixture itself round-trips its physical clues exactly', () => {
    const copy = deserializeState(serializeState(original));
    expect(copy.forensics).toEqual(original.forensics);
    expect(serializeState(copy)).toBe(serializeState(original));
  });

  it('v9 requires forensics.physical and rejects corrupted clues', () => {
    const good = JSON.parse(serializeState(original)) as Env;
    const bad = (mutate: (st: Record<string, any>) => void): string => {
      const env = structuredClone(good);
      mutate(env.state);
      return rejectPath(JSON.stringify(env));
    };
    const clue = { turn: 3, crewId: 'childs', room: 'lab', kind: 'VENT_EXIT', placedTurn: 3, placedRoom: 'lab', evidenceId: 1, detail: 'x' };
    expect(bad((st) => delete st.forensics.physical)).toBe('$.state.forensics.physical');
    expect(bad((st) => (st.forensics.physical = [{ ...clue, kind: 'FINGERPRINT' }]))).toBe('$.state.forensics.physical[0].kind');
    expect(bad((st) => (st.forensics.physical = [{ ...clue, crewId: 'windows' }]))).toBe('$.state.forensics.physical[0].crewId');
    expect(bad((st) => (st.forensics.physical = [{ ...clue, placedRoom: 'attic' }]))).toBe('$.state.forensics.physical[0].placedRoom');
    expect(bad((st) => (st.forensics.contradictions = [{ turn: 1, kind: 'HUNCH', aboutTurn: 0, crewIds: ['childs'], message: '' }]))).toBe(
      '$.state.forensics.contradictions[0].kind',
    );
  });

  it('the v10 fixture round-trips its check-ins exactly', () => {
    expect(Object.keys(original.social.checkIns).length).toBeGreaterThan(0);
    expect(deserializeState(serializeState(original)).social.checkIns).toEqual(original.social.checkIns);
  });

  it('v10 requires social.checkIns and rejects corrupted pair keys', () => {
    const good = JSON.parse(serializeState(original)) as Env;
    const bad = (mutate: (st: Record<string, any>) => void): string => {
      const env = structuredClone(good);
      mutate(env.state);
      return rejectPath(JSON.stringify(env));
    };
    expect(bad((st) => delete st.social.checkIns)).toBe('$.state.social.checkIns');
    expect(bad((st) => (st.social.checkIns = { 'blair|childs': 3 }))).toBe('$.state.social.checkIns.blair|childs');
    expect(bad((st) => (st.social.checkIns = { 'childs|childs': 3 }))).toBe('$.state.social.checkIns.childs|childs');
    expect(bad((st) => (st.social.checkIns = { 'childs|windows': 3 }))).toBe('$.state.social.checkIns.childs|windows');
    expect(bad((st) => (st.social.checkIns = { childs: 3 }))).toBe('$.state.social.checkIns.childs');
    expect(bad((st) => (st.social.checkIns = { 'childs|blair': -1 }))).toBe('$.state.social.checkIns.childs|blair');
  });

  it('rejects versions outside v1–v10', () => {
    for (const version of [0, 11]) {
      const env = JSON.parse(serializeState(original)) as Env;
      env.version = version;
      expect(rejectPath(JSON.stringify(env))).toContain('version');
    }
  });
});

describe('Save v6 round trips', () => {
  it('a mid-game with a storm, an inbound helicopter, a drum in hand and a tied suspect', () => {
    const state = midGame(30);
    state.crew.macready.pos = getRoomCenter('generator');
    state.station.stormActive = true;
    state.station.rescueEta = state.turn + 12;
    state.station.carryingFuel = true;
    state.station.radio = 'SABOTAGED';
    const suspect = CREW_IDS.find((id) => id !== 'macready' && state.crew[id].alive)!;
    state.social.restrained[suspect] = state.turn;
    step(state, { type: 'WAIT' }); // take a fuel reading in the generator room
    expect(state.perception.readings.fuel).not.toBeNull();

    const copy = deserializeState(serializeState(state));
    expect(copy).toEqual(state);
    expect(serializeState(playOut(copy))).toBe(serializeState(playOut(deserializeState(serializeState(state)))));
  });

  for (const detail of ['RESCUED', 'RESCUE_CONTAMINATED'] as const) {
    it(`a finished ${detail} game, including its endgame report`, () => {
      const state = midGame(25);
      const things = CREW_IDS.filter((id) => state.crew[id].alive && state.crew[id].infected);
      expect(things.length).toBeGreaterThan(0);
      // Tie up every Thing for RESCUED; leave one loose for RESCUE_CONTAMINATED.
      for (const id of detail === 'RESCUED' ? things : things.slice(1)) state.social.restrained[id] = state.turn;
      state.station.rescueEta = state.turn + 1;
      state.station.stormActive = false;
      state.station.stormChangeTurn = 999;
      step(state, { type: 'WAIT' });
      expect(state.ended).toBe(true);
      expect(state.endDetail).toBe(detail);

      const copy = deserializeState(serializeState(state));
      expect(copy).toEqual(state);
      expect(getEndgameReport(copy)).toEqual(getEndgameReport(state));
      expect(getPlayerView(copy).endDetail).toBe(detail);
    });
  }

  describe('rejects saves missing or corrupting v5–v6 fields', () => {
    const json = serializeState(midGame(20));
    const mutated = (version: number, mutate: (st: Record<string, any>) => void): string => {
      const env = JSON.parse(json) as Env;
      env.version = version;
      mutate(env.state);
      return JSON.stringify(env);
    };

    it('v6 requires station.rescueEta and endDetail', () => {
      expect(rejectPath(mutated(6, (st) => delete st.station.rescueEta))).toBe('$.state.station.rescueEta');
      expect(rejectPath(mutated(6, (st) => delete st.endDetail))).toBe('$.state.endDetail');
      expect(rejectPath(mutated(6, (st) => (st.station.rescueEta = -1)))).toBe('$.state.station.rescueEta');
      expect(rejectPath(mutated(6, (st) => (st.endDetail = 'AIRLIFTED')))).toBe('$.state.endDetail');
      // An end detail on a game that has not ended.
      expect(rejectPath(mutated(6, (st) => (st.endDetail = 'RESCUED')))).toBe('$.state.endDetail');
    });

    it('v5+ requires perception.readings and a station', () => {
      expect(rejectPath(mutated(5, (st) => delete st.perception.readings))).toBe('$.state.perception.readings');
      expect(rejectPath(mutated(6, (st) => delete st.perception.readings))).toBe('$.state.perception.readings');
      expect(rejectPath(mutated(5, (st) => delete st.station))).toBe('$.state.station');
      expect(rejectPath(mutated(6, (st) => (st.station.weatherRngState = 2 ** 32)))).toBe('$.state.station.weatherRngState');
      expect(rejectPath(mutated(6, (st) => (st.station.carryingFuel = 'yes')))).toBe('$.state.station.carryingFuel');
    });
  });
});
