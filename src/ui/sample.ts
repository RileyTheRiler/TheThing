import type { BloodVerdict, PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import type { Entry } from './watch';

export interface SampleChange {
  kind: 'draw' | 'heat' | 'ready' | 'cooled' | 'interrupted' | 'result';
  subject: CrewId;
  verdict?: BloodVerdict;
}

// The meter and contact sounds share the same public transitions. An idle
// meter alone is never a negative result, and the current target may differ
// from the sample. Require a stamped lab entry for a verdict.
export function sampleChange(before: PlayerView, after: PlayerView, lines: readonly Entry[]): SampleChange | undefined {
  const old = before.bloodTest, test = after.bloodTest;
  const report = lines.find(e => e.type === 'BLOOD_TEST_RESULT' && e.turn === after.turn);
  if (report?.subjectId) {
    const record = after.crew.find(m => m.id === report.subjectId)?.bloodTest;
    return { kind: 'result', subject: report.subjectId, verdict: record?.turn === report.turn ? record.verdict : undefined };
  }
  const subject = test.targetId;
  if (!subject) {
    if (old.targetId) return { kind: 'interrupted', subject: old.targetId };
    return;
  }
  if (lines.some(e => e.type === 'BLOOD_TEST_START')) return { kind: 'draw', subject };
  if (test.phase === 'READY' && old.phase !== 'READY') return { kind: 'ready', subject };
  if (lines.some(e => e.type === 'BLOOD_TEST_HEAT')) return { kind: 'heat', subject };
  if (old.phase === 'READY' && test.phase === 'HEATING') return { kind: 'cooled', subject };
}
