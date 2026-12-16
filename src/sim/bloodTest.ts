import { getLocalTemperature, inSameRoomOrAdjacent } from './map';
import { resolve2d6, type SeededRng } from './rng';
import type { BloodTestState, CrewId, SimState } from './types';

export const WIRE_READY_TEMP = 90;
export const WIRE_COOL_RATE = 10;

export function createIdleBloodTest(): BloodTestState {
  return {
    phase: 'IDLE',
    targetId: null,
    wireTemp: 20,
    startedTurn: null,
  };
}

export function startBloodTest(state: SimState, targetId: CrewId): boolean {
  const player = state.crew.macready;
  const target = state.crew[targetId];
  if (!player.alive || !target || !target.alive || target.isPlayer) {
    return false;
  }
  if (!inSameRoomOrAdjacent(player.pos, target.pos)) {
    return false;
  }

  const localTemp = getLocalTemperature(state.stationTemp, player.pos);
  const startTemp = Math.max(0, Math.min(25, Math.round(localTemp)));

  state.bloodTest = {
    phase: 'HEATING',
    targetId,
    wireTemp: startTemp,
    startedTurn: state.turn,
  };

  state.events.push({
    turn: state.turn,
    type: 'BLOOD_TEST_START',
    actorId: 'macready',
    targetId,
    message: `MacReady draws a blood sample from ${target.name} (wire ${startTemp}°C).`,
  });
  return true;
}

export function heatBloodTestWire(state: SimState, rng: SeededRng): boolean {
  const bt = state.bloodTest;
  if (bt.phase === 'IDLE' || !bt.targetId) {
    return false;
  }
  const target = state.crew[bt.targetId];
  if (!target.alive || !inSameRoomOrAdjacent(state.crew.macready.pos, target.pos)) {
    state.bloodTest = createIdleBloodTest();
    return false;
  }

  const delta = rng.nextInt(30, 45);
  bt.wireTemp += delta;
  if (bt.wireTemp >= WIRE_READY_TEMP) {
    bt.phase = 'READY';
  }

  state.events.push({
    turn: state.turn,
    type: 'BLOOD_TEST_HEAT',
    actorId: 'macready',
    targetId: bt.targetId,
    message:
      bt.phase === 'READY'
        ? `Copper wire glows cherry-red (${bt.wireTemp}°C) — READY.`
        : `Heating copper wire (${bt.wireTemp}°C)...`,
  });
  return true;
}

export function coolBloodTestWire(state: SimState): void {
  const bt = state.bloodTest;
  if (bt.phase === 'IDLE') return;
  const localTemp = Math.max(
    0,
    Math.min(20, Math.round(getLocalTemperature(state.stationTemp, state.crew.macready.pos))),
  );
  bt.wireTemp = Math.max(localTemp, bt.wireTemp - WIRE_COOL_RATE);
  if (bt.phase === 'READY' && bt.wireTemp < WIRE_READY_TEMP) {
    bt.phase = 'HEATING';
  }
}

export interface BloodTestOutcome {
  applied: boolean;
  infected: boolean;
  targetId: CrewId | null;
}

export function applyBloodTestWire(state: SimState, rng: SeededRng): BloodTestOutcome {
  const bt = state.bloodTest;
  if (bt.phase !== 'READY' || !bt.targetId || bt.wireTemp < WIRE_READY_TEMP) {
    return { applied: false, infected: false, targetId: bt.targetId };
  }

  const targetId = bt.targetId;
  const target = state.crew[targetId];
  const player = state.crew.macready;

  if (!target.alive || !inSameRoomOrAdjacent(player.pos, target.pos)) {
    state.bloodTest = createIdleBloodTest();
    return { applied: false, infected: false, targetId: null };
  }

  state.bloodTest = createIdleBloodTest();

  if (target.infected) {
    target.exposed = true;
    target.testedHuman = false;
    target.suspicion = 100;
    state.paranoia = Math.min(100, state.paranoia + 15);

    state.events.push({
      turn: state.turn,
      type: 'BLOOD_TEST_RESULT',
      actorId: 'macready',
      targetId,
      message: `POSITIVE! ${target.name}'s blood shrieks and leaps from the petri dish!`,
    });

    // Desperate reflex lunge when exposed by the wire.
    const lunge = resolve2d6(rng, target.stats.prowess - player.stats.prowess, 10);
    if (lunge.passed) {
      player.hp = Math.max(0, player.hp - 1);
      state.events.push({
        turn: state.turn,
        type: 'ATTACK',
        actorId: targetId,
        targetId: 'macready',
        message: `Exposed ${target.name} lashes out during the test for 1 damage!`,
      });
      if (player.hp <= 0) {
        player.alive = false;
        state.events.push({
          turn: state.turn,
          type: 'DEATH',
          targetId: 'macready',
          message: 'MacReady is killed in the blood-test ambush.',
        });
      }
    }

    return { applied: true, infected: true, targetId };
  }

  target.testedHuman = true;
  target.testedTurn = state.turn;
  target.suspicion = 0;
  state.paranoia = Math.max(0, state.paranoia - 5);

  state.events.push({
    turn: state.turn,
    type: 'BLOOD_TEST_RESULT',
    actorId: 'macready',
    targetId,
    message: `NEGATIVE. ${target.name}'s blood hisses normally. Confirmed human.`,
  });

  return { applied: true, infected: false, targetId };
}
