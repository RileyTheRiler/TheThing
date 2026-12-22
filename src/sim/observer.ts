import { getEnvironmentView, type EnvironmentView } from './environment';
import { getPlayerView, type PlayerView } from './perception';
import type { CrewId, SimState } from './types';

/**
 * The observer boundary: everything a shell may show, in one object.
 *
 * SimState and contracts.ts are the authoritative side. A shell that draws only from
 * ObserverFrame cannot reveal who is infected, what happened out of sight, or what
 * the crew privately think of each other. MacReady is the only observer today.
 */
export interface ObserverFrame {
  observerId: 'macready';
  /** Whole-number tick (see contracts.ts). */
  tick: number;
  view: PlayerView;
  environment: EnvironmentView;
  /** Everything MacReady has learned, oldest first, with where he got it. */
  evidence: EvidenceRecord[];
}

/**
 * How MacReady came by a piece of evidence.
 * - WITNESSED: he saw it himself.
 * - FOUND: he came across a trace; he does not know who left it.
 * - TESTED: a blood test he ran.
 * - TOLD: someone said so. It may be a lie.
 * - DEDUCED: he compared what he already had.
 */
export type EvidenceSource = 'WITNESSED' | 'FOUND' | 'TESTED' | 'TOLD' | 'DEDUCED';

export type EvidenceRecordKind =
  | 'STATEMENT'
  | 'CONTRADICTION'
  | 'TELL'
  | 'VAPOR_CLEAR'
  | 'PHYSICAL_CLUE'
  | 'BLOOD_TEST'
  | 'DEATH'
  | 'TRACE';

export interface EvidenceRecord {
  /** Unique within a frame, and the same in later frames while the evidence is unchanged. */
  id: string;
  kind: EvidenceRecordKind;
  source: EvidenceSource;
  /** Who told him, for TOLD only; null if it came from the head count. */
  informantId: CrewId | null;
  /** Turn he learned it; null once a trace's discovery has aged out of the log. */
  learnedTurn: number | null;
  /** Turn it is about: when it happened, or the turn an account describes. */
  aboutTurn: number;
  /** Crew it is about, as far as he knows. */
  subjectIds: CrewId[];
  text: string;
}

/**
 * Evidence with its provenance, oldest first. Takes the two public views and not
 * SimState, so it cannot read anything hidden.
 */
export function buildEvidenceRecords(view: PlayerView, environment: EnvironmentView): EvidenceRecord[] {
  const out: EvidenceRecord[] = [];
  const used = new Map<string, number>();
  const add = (key: string, record: Omit<EvidenceRecord, 'id' | 'informantId'>, informantId: CrewId | null = null): void => {
    const n = (used.get(key) ?? 0) + 1;
    used.set(key, n);
    out.push({ id: n === 1 ? key : `${key}#${n}`, informantId, ...record });
  };

  const contradictions = new Set<string>();
  for (const c of view.crew) {
    const subjectIds = [c.id];
    for (const s of c.statements) {
      add(
        `statement:${s.turn}:${c.id}:${s.aboutTurn}`,
        { kind: 'STATEMENT', source: 'TOLD', learnedTurn: s.turn, aboutTurn: s.aboutTurn, subjectIds, text: s.text },
        c.id,
      );
    }
    for (const x of c.contradictions) {
      const key = `contradiction:${x.turn}:${x.kind}:${x.aboutTurn}:${x.crewIds.join('+')}`;
      // A clash between two people is in both their files.
      const identity = `${key}:${x.message}`;
      if (contradictions.has(identity)) continue;
      contradictions.add(identity);
      add(key, {
        kind: 'CONTRADICTION',
        source: 'DEDUCED',
        learnedTurn: x.turn,
        aboutTurn: x.aboutTurn,
        subjectIds: [...x.crewIds],
        text: x.message,
      });
    }
    for (const t of c.tells) {
      add(`tell:${t.turn}:${c.id}:${t.kind}`, {
        kind: 'TELL',
        source: 'WITNESSED',
        learnedTurn: t.turn,
        aboutTurn: t.turn,
        subjectIds,
        text: t.detail,
      });
    }
    for (const turn of c.vaporClears) {
      add(`vapor:${turn}:${c.id}`, {
        kind: 'VAPOR_CLEAR',
        source: 'WITNESSED',
        learnedTurn: turn,
        aboutTurn: turn,
        subjectIds,
        text: `${c.name}'s breath fogged in the cold.`,
      });
    }
    for (const p of c.physicalClues) {
      add(`clue:${p.turn}:${c.id}:${p.kind}`, {
        kind: 'PHYSICAL_CLUE',
        source: 'WITNESSED',
        learnedTurn: p.turn,
        aboutTurn: p.placedTurn,
        subjectIds,
        text: p.detail,
      });
    }
    if (c.bloodTest) {
      const { turn, verdict } = c.bloodTest;
      add(`test:${turn}:${c.id}`, {
        kind: 'BLOOD_TEST',
        source: 'TESTED',
        learnedTurn: turn,
        aboutTurn: turn,
        subjectIds,
        text: verdict === 'THING' ? `${c.name}'s blood test was positive.` : `${c.name}'s blood test was negative.`,
      });
    }
  }

  for (const d of view.deathReports) {
    add(
      `death:${d.victimId}`,
      {
        kind: 'DEATH',
        source: d.witnessed ? 'WITNESSED' : 'TOLD',
        learnedTurn: d.turn,
        aboutTurn: d.turn,
        subjectIds: [d.victimId],
        text: d.message,
      },
      d.witnessed ? null : d.discovererId,
    );
  }

  const foundOn = new Map<number, number>();
  for (const e of environment.events) {
    if (e.kind === 'EVIDENCE_FOUND' && e.evidenceId !== undefined) foundOn.set(e.evidenceId, e.turn);
  }
  for (const e of view.evidence) {
    add(`trace:${e.turn}:${e.kind}:${e.x},${e.y}`, {
      kind: 'TRACE',
      source: 'FOUND',
      learnedTurn: foundOn.get(e.id) ?? null,
      aboutTurn: e.turn,
      subjectIds: [],
      text: e.detail,
    });
  }

  // Stable sort: records from the same turn keep the order above.
  const when = (r: EvidenceRecord): number => r.learnedTurn ?? r.aboutTurn;
  return out.sort((a, b) => when(a) - when(b));
}

/** What MacReady knows right now. A fresh object: changing it cannot affect the game. */
export function observe(state: SimState): ObserverFrame {
  const view = getPlayerView(state);
  const environment = getEnvironmentView(state);
  return {
    observerId: 'macready',
    tick: state.turn,
    view,
    environment,
    evidence: buildEvidenceRecords(view, environment),
  };
}
