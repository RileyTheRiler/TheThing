import { getRoomCenter, getRoomIdAt, MAP_HEIGHT, MAP_WIDTH, ROOM_BY_ID } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Coord } from '../sim/types';
import { station } from './station';
import { pad, type Entry } from './watch';

export type TrendDirection = 'up' | 'down' | 'flat';

export interface TempTrend {
  direction: TrendDirection;
  delta: number;
  arrow: '▲' | '▼' | '─';
  text: string;
  ariaLabel: string;
  urgent: boolean;
}

export interface EquipmentActivity {
  turn: number;
  stamp: string;
  tag: string;
  detail: string;
  urgent: boolean;
}

export interface AcousticReport {
  turn: number;
  stamp: string;
  signal: string;
  source: string;
  urgent: boolean;
  cue?: 'impact' | 'ping';
}

export interface AmbientAudioHooks {
  onPowerFailure?: (detail: { turn: number; stationTemp: number }) => void;
  onAcousticReport?: (detail: AcousticReport) => void;
  onEquipmentActivity?: (detail: EquipmentActivity) => void;
  onAudioToggle?: (enabled: boolean) => void;
}

export interface AmbientSnapshot {
  stationTrend: TempTrend;
  localTrend: TempTrend;
  equipment: EquipmentActivity;
  acoustic: AcousticReport;
  powerFailureTriggered: boolean;
}

export interface AmbientPrefs {
  crtEffects: boolean;
  reducedMotion: boolean;
}

const PREFS_KEY = 'rose.ambient.v1';
const GENERATOR_CENTER = getRoomCenter('generator');

const audioHookRegistry = new Set<AmbientAudioHooks>();

/**
 * Registers external audio hook listeners without bundling or guessing audio
 * assets. Returns an unsubscribe callback.
 */
export function registerAmbientAudioHooks(hooks: AmbientAudioHooks): () => void {
  audioHookRegistry.add(hooks);
  return () => {
    audioHookRegistry.delete(hooks);
  };
}

export function isReducedMotionActive(): boolean {
  return document.body.classList.contains('reduced-motion')
    || document.body.classList.contains('plain')
    || matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function isCrtEffectsActive(): boolean {
  return !document.body.classList.contains('no-crt')
    && !document.body.classList.contains('plain');
}

export function loadAmbientPrefs(): AmbientPrefs {
  const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { crtEffects: true, reducedMotion: systemReduced };
    const parsed = JSON.parse(raw) as Partial<AmbientPrefs>;
    return {
      crtEffects: typeof parsed.crtEffects === 'boolean' ? parsed.crtEffects : true,
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : systemReduced,
    };
  } catch {
    return { crtEffects: true, reducedMotion: systemReduced };
  }
}

export function saveAmbientPrefs(prefs: AmbientPrefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* session only */
  }
}

export function computeTempTrend(
  previous: number | null,
  current: number,
  label: string,
  powerOn: boolean,
): TempTrend {
  const delta = previous === null ? 0 : current - previous;
  if (delta < 0) {
    const mag = Math.abs(delta);
    const unit = mag === 1 ? 'degree' : 'degrees';
    return {
      direction: 'down',
      delta,
      arrow: '▼',
      text: `▼ ${delta}°C`,
      ariaLabel: `${label} temperature falling ${mag} ${unit} Celsius`,
      urgent: !powerOn || current <= -15,
    };
  }
  if (delta > 0) {
    const unit = delta === 1 ? 'degree' : 'degrees';
    return {
      direction: 'up',
      delta,
      arrow: '▲',
      text: `▲ +${delta}°C`,
      ariaLabel: `${label} temperature rising ${delta} ${unit} Celsius`,
      urgent: false,
    };
  }
  return {
    direction: 'flat',
    delta: 0,
    arrow: '─',
    text: '─ STEADY',
    ariaLabel: `${label} temperature steady`,
    urgent: !powerOn && current <= -15,
  };
}

function compassBearing(from: Coord, to: Coord): string {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (Math.abs(dx) + Math.abs(dy) <= 2) return 'LOCAL';
  const vertical = dy < -1 ? 'N' : dy > 1 ? 'S' : '';
  const horizontal = dx < -1 ? 'W' : dx > 1 ? 'E' : '';
  return vertical + horizontal || (Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'E' : 'W') : (dy > 0 ? 'S' : 'N'));
}

function wingOf(coord: Coord): string {
  const col = coord.x < MAP_WIDTH / 3 ? 'W' : coord.x >= (MAP_WIDTH * 2) / 3 ? 'E' : '';
  const row = coord.y < MAP_HEIGHT / 3 ? 'N' : coord.y >= (MAP_HEIGHT * 2) / 3 ? 'S' : '';
  const quadrant = row + col;
  return quadrant ? `${quadrant} SECTOR` : 'CENTRAL SECTOR';
}

/**
 * Derives a turn-stamped radio/equipment activity readout strictly from
 * PlayerView station state and public log entries.
 */
export function deriveEquipmentActivity(view: PlayerView, lines: readonly Entry[]): EquipmentActivity {
  const { readings, rescueEta, stormActive } = view.station;

  if (!view.powerOn && rescueEta === null) {
    const outage = [...lines].reverse().find(
      e => e.type === 'SABOTAGE' && !e.message.toLowerCase().includes('radio'),
    );
    const turn = outage?.turn ?? view.turn;
    return {
      turn,
      stamp: `T${pad(turn)}`,
      tag: 'GEN FAULT',
      detail: stormActive ? 'POWER BUS DEAD · BLIZZARD' : 'GENERATOR OFFLINE',
      urgent: true,
    };
  }

  if (rescueEta !== null) {
    return {
      turn: view.turn,
      stamp: `T${pad(view.turn)}`,
      tag: 'RADIO TX',
      detail: stormActive
        ? `MCMURDO LINK · STORM DELAY (ETA T${pad(rescueEta)})`
        : `MCMURDO CARRIER LOCKED · ETA T${pad(rescueEta)}`,
      urgent: stormActive,
    };
  }

  // REPAIR also covers failed attempts, fuel handling and calls. An event
  // code alone cannot establish that the work succeeded.
  const latestEquipEvent = [...lines].reverse().find(
    e => e.type === 'REPAIR' || e.type === 'SABOTAGE',
  );

  const candidates: Array<{ turn: number; tag: string; detail: string; urgent: boolean }> = [];
  if (latestEquipEvent) {
    const lower = latestEquipEvent.message.toLowerCase();
    const isRadio = lower.includes('radio') || lower.includes('torn wiring');
    candidates.push({
      turn: latestEquipEvent.turn,
      tag: isRadio ? 'RADIO' : 'STATION',
      detail: latestEquipEvent.message,
      urgent: latestEquipEvent.type === 'SABOTAGE',
    });
  }
  if (readings.radio) {
    candidates.push({
      turn: readings.radio.turn,
      tag: 'RADIO',
      detail: `STATUS ${readings.radio.value}`,
      urgent: readings.radio.value !== 'ONLINE',
    });
  }
  if (readings.fuel) {
    candidates.push({
      turn: readings.fuel.turn,
      tag: 'GEN TANK',
      detail: `FUEL ${readings.fuel.value}${readings.fuel.value <= 2 ? ' · LOW' : ''}`,
      urgent: readings.fuel.value <= 2,
    });
  }
  if (readings.fuelDrums) {
    candidates.push({
      turn: readings.fuelDrums.turn,
      tag: 'STORAGE',
      detail: `${readings.fuelDrums.value} FUEL DRUMS LOGGED`,
      urgent: readings.fuelDrums.value === 0,
    });
  }

  candidates.sort((a, b) => b.turn - a.turn);
  const top = candidates[0];
  if (top) {
    return {
      turn: top.turn,
      stamp: `T${pad(top.turn)}`,
      tag: top.tag,
      detail: top.detail,
      urgent: top.urgent,
    };
  }

  return {
    turn: view.turn,
    stamp: `T${pad(view.turn)}`,
    tag: 'TELEMETRY',
    detail: stormActive ? 'GEN ONLINE · BLIZZARD' : 'GEN ONLINE · RADIO UNREAD',
    urgent: false,
  };
}

/**
 * Derives an approximate-location acoustic report strictly from permitted
 * PlayerView & EnvironmentView public events. Never inspects hidden crew state.
 */
export function deriveAcousticReport(view: PlayerView, lines: readonly Entry[]): AcousticReport {
  const origin = view.player.pos;
  const recentWindow = Math.max(0, view.turn - 2);

  // Scan newest public events first within the recent acoustic window.
  for (let i = lines.length - 1; i >= 0; i--) {
    const entry = lines[i]!;
    if (entry.turn < recentWindow) break;

    if (entry.event && entry.event.kind !== 'EVIDENCE_FOUND') {
      const door = station.doors.find(d => d.id === entry.event!.doorId);
      const midpoint = door
        ? { x: Math.round((door.a.x + door.b.x) / 2), y: Math.round((door.a.y + door.b.y) / 2) }
        : entry.event.pos;
      const bearing = midpoint ? compassBearing(origin, midpoint) : 'NEAR';
      const sector = midpoint ? wingOf(midpoint) : 'CORRIDOR';
      const doorName = door ? door.name.toUpperCase() : 'DOORWAY';
      const kind = entry.event.kind;
      const signal = kind === 'DOOR_BROKEN'
        ? 'HEAVY IMPACT'
        : kind === 'DOOR_LOCKED' || kind === 'DOOR_UNLOCKED'
          ? 'BOLT LATCH'
          : kind === 'DOOR_BLOCKED'
            ? 'FRAME RATTLE'
            : 'HINGE CREAK';
      return {
        turn: entry.turn,
        stamp: `T${pad(entry.turn)}`,
        signal,
        source: `${bearing} · ${sector} (${doorName})`,
        urgent: kind === 'DOOR_BROKEN',
        cue: kind === 'DOOR_BROKEN' ? 'impact' : 'ping',
      };
    }

    if (entry.type === 'DEATH') {
      const report = view.deathReports.find(r => r.turn === entry.turn && r.victimId === entry.subjectId);
      if (report && report.method !== 'ROLL_CALL') {
        const bearing = compassBearing(origin, report.location.pos);
        const signal = report.method === 'INTERCOM'
          ? 'INTERCOM DISTRESS'
          : report.method === 'RUNNER'
            ? 'URGENT FOOTSTEPS'
            : 'COMMOTION';
        return {
          turn: entry.turn,
          stamp: `T${pad(entry.turn)}`,
          signal,
          source: `${bearing} · ${report.location.roomName.toUpperCase()}`,
          urgent: true,
          cue: 'impact',
        };
      }
    }

    if (entry.type === 'SABOTAGE' && !entry.message.toLowerCase().includes('radio')) {
      const bearing = compassBearing(origin, GENERATOR_CENTER);
      return {
        turn: entry.turn,
        stamp: `T${pad(entry.turn)}`,
        signal: 'TURBINE SHUTDOWN',
        source: `${bearing} · SE SECTOR (${ROOM_BY_ID.generator.name.toUpperCase()})`,
        urgent: true,
      };
    }

    if (entry.type === 'REPAIR' && entry.message.toLowerCase().includes('restores')) {
      const bearing = compassBearing(origin, GENERATOR_CENTER);
      return {
        turn: entry.turn,
        stamp: `T${pad(entry.turn)}`,
        signal: 'ENGINE IGNITION',
        source: `${bearing} · SE SECTOR (${ROOM_BY_ID.generator.name.toUpperCase()})`,
        urgent: false,
      };
    }

    if (entry.type === 'VENT') {
      const room = getRoomIdAt(origin);
      const area = room ? ROOM_BY_ID[room].name.toUpperCase() : wingOf(origin);
      return {
        turn: entry.turn,
        stamp: `T${pad(entry.turn)}`,
        signal: 'DUCT METALLIC CLANG',
        source: `LOCAL · ${area}`,
        urgent: false,
        cue: 'ping',
      };
    }

    if (entry.type === 'ATTACK') {
      const room = getRoomIdAt(origin);
      const area = room ? ROOM_BY_ID[room].name.toUpperCase() : wingOf(origin);
      return {
        turn: entry.turn,
        stamp: `T${pad(entry.turn)}`,
        signal: 'STRUGGLE / IMPACT',
        source: `LOCAL · ${area}`,
        urgent: true,
        cue: 'impact',
      };
    }
  }

  // Ambient baseline derived strictly from public station conditions.
  if (view.station.stormActive) {
    return {
      turn: view.turn,
      stamp: `T${pad(view.turn)}`,
      signal: 'WIND SHEAR',
      source: 'EXTERIOR PERIMETER',
      urgent: false,
    };
  }
  if (!view.powerOn) {
    return {
      turn: view.turn,
      stamp: `T${pad(view.turn)}`,
      signal: 'THERMAL CREAK',
      source: 'STATION-WIDE · DEAD BUS',
      urgent: false,
    };
  }
  const genBearing = compassBearing(origin, GENERATOR_CENTER);
  return {
    turn: view.turn,
    stamp: `T${pad(view.turn)}`,
    signal: 'GENERATOR HUM',
    source: `${genBearing} · SE SECTOR`,
    urgent: false,
  };
}

export function detectObservablePowerFailure(
  previousPowerOn: boolean | null,
  view: PlayerView,
): boolean {
  return previousPowerOn === true && !view.powerOn;
}

/**
 * Coordinates Ambient Life telemetry readouts, power-failure signal
 * instability, Receiver display toggles, and file-free audio hooks.
 */
export function createAmbientLife(options: {
  plainToggle: HTMLInputElement;
  soundToggle: HTMLInputElement;
  stationValueEl: HTMLElement;
  localValueEl: HTMLElement;
  gaugesEl: HTMLElement;
  onDisplayChange: () => void;
  onAudioToggle?: (enabled: boolean) => void;
}) {
  const { plainToggle, soundToggle, stationValueEl, localValueEl, gaugesEl, onAudioToggle } = options;

  // 1. Mount directional temperature trend badges alongside #station and #local
  // without altering #station or #local textContent contracts.
  const stationTrendEl = document.createElement('span');
  stationTrendEl.id = 'station-trend';
  stationTrendEl.className = 'temp-trend';
  stationValueEl.insertAdjacentElement('afterend', stationTrendEl);

  const localTrendEl = document.createElement('span');
  localTrendEl.id = 'local-trend';
  localTrendEl.className = 'temp-trend';
  localValueEl.insertAdjacentElement('afterend', localTrendEl);

  // 2. Mount compact ruled Equipment/Radio Activity & Acoustic Monitor strip
  // inside the Telemetry section, directly below #gauges.
  const strip = document.createElement('div');
  strip.id = 'ambient-telemetry';
  strip.setAttribute('role', 'group');
  strip.setAttribute('aria-label', 'Equipment and acoustic telemetry');

  const equipRow = document.createElement('div');
  equipRow.className = 'ambient-row';
  const equipHead = document.createElement('span');
  equipHead.className = 'ambient-label';
  equipHead.textContent = 'Equipment';
  const equipValue = document.createElement('b');
  equipValue.id = 'equipment-activity';
  equipRow.append(equipHead, equipValue);

  const acousticRow = document.createElement('div');
  acousticRow.className = 'ambient-row';
  const acousticHead = document.createElement('span');
  acousticHead.className = 'ambient-label';
  acousticHead.textContent = 'Acoustic';
  const acousticValue = document.createElement('b');
  acousticValue.id = 'acoustic-report';
  acousticRow.append(acousticHead, acousticValue);

  strip.append(equipRow, acousticRow);
  gaugesEl.insertAdjacentElement('afterend', strip);

  // 3. Mount independent CRT-effects & Reduced-Motion toggles inside the
  // existing Receiver controls in #station-menu (preserving #plain and #sound).
  const crtToggle = document.createElement('input');
  crtToggle.type = 'checkbox';
  crtToggle.id = 'crt-effects';
  const crtLabel = document.createElement('label');
  crtLabel.append(crtToggle, ' CRT effects (scanlines & phosphor)');

  const motionToggle = document.createElement('input');
  motionToggle.type = 'checkbox';
  motionToggle.id = 'reduced-motion';
  const motionLabel = document.createElement('label');
  motionLabel.append(motionToggle, ' Reduced motion');

  const toggleGroup = document.createElement('div');
  toggleGroup.className = 'receiver-toggles';
  toggleGroup.append(crtLabel, motionLabel);
  plainToggle.closest('p')?.insertAdjacentElement('afterend', toggleGroup);

  let prefs = loadAmbientPrefs();
  let glitchTimer: number | undefined;
  let prevStationTemp: number | null = null;
  let prevLocalTemp: number | null = null;
  let prevPowerOn: boolean | null = null;
  let lastAcousticKey = '';
  let lastEquipKey = '';

  function applyPrefs(persist = true) {
    document.body.classList.toggle('no-crt', !prefs.crtEffects);
    document.body.classList.toggle('reduced-motion', prefs.reducedMotion);
    const plain = !prefs.crtEffects && prefs.reducedMotion;
    document.body.classList.toggle('plain', plain);
    plainToggle.checked = plain;
    crtToggle.checked = prefs.crtEffects;
    motionToggle.checked = prefs.reducedMotion;
    if (prefs.reducedMotion || !prefs.crtEffects) clearPowerGlitch();
    options.onDisplayChange();
    if (persist) saveAmbientPrefs(prefs);
  }

  function clearPowerGlitch() {
    if (glitchTimer !== undefined) {
      window.clearTimeout(glitchTimer);
      glitchTimer = undefined;
    }
    document.body.classList.remove('power-glitch');
  }

  function triggerPowerGlitch() {
    if (!isCrtEffectsActive() || isReducedMotionActive()) return;
    clearPowerGlitch();
    // Restart transient non-looping CSS keyframe cleanly.
    document.body.classList.add('power-glitch');
    glitchTimer = window.setTimeout(clearPowerGlitch, 480);
  }

  crtToggle.onchange = () => {
    prefs = { ...prefs, crtEffects: crtToggle.checked };
    applyPrefs();
  };
  motionToggle.onchange = () => {
    prefs = { ...prefs, reducedMotion: motionToggle.checked };
    applyPrefs();
  };
  plainToggle.onchange = () => {
    const plain = plainToggle.checked;
    prefs = { crtEffects: !plain, reducedMotion: plain };
    applyPrefs();
  };

  applyPrefs(false);
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => {
    if (isReducedMotionActive()) clearPowerGlitch();
    options.onDisplayChange();
  });

  function notifyAudioToggle(enabled: boolean) {
    onAudioToggle?.(enabled);
    for (const hooks of audioHookRegistry) hooks.onAudioToggle?.(enabled);
  }

  function renderTrend(el: HTMLElement, trend: TempTrend) {
    el.textContent = trend.text;
    el.dataset.trend = trend.direction;
    el.classList.toggle('urgent', trend.urgent);
    el.setAttribute('aria-label', trend.ariaLabel);
    el.title = trend.ariaLabel;
  }

  function reset(view: PlayerView) {
    clearPowerGlitch();
    prevStationTemp = view.stationTemp;
    prevLocalTemp = view.localTemp;
    prevPowerOn = view.powerOn;
    lastAcousticKey = '';
    lastEquipKey = '';
  }

  function update(view: PlayerView, lines: readonly Entry[], liveStep: boolean): AmbientSnapshot {
    const stationTrend = computeTempTrend(
      liveStep ? prevStationTemp : null,
      view.stationTemp,
      'Station',
      view.powerOn,
    );
    const localTrend = computeTempTrend(
      liveStep ? prevLocalTemp : null,
      view.localTemp,
      'Local',
      view.powerOn,
    );
    const equipment = deriveEquipmentActivity(view, lines);
    const acoustic = deriveAcousticReport(view, lines);
    const powerFailureTriggered = liveStep && detectObservablePowerFailure(prevPowerOn, view);

    renderTrend(stationTrendEl, stationTrend);
    renderTrend(localTrendEl, localTrend);

    equipValue.textContent = `${equipment.stamp} · ${equipment.tag} / ${equipment.detail}`;
    equipRow.classList.toggle('urgent', equipment.urgent);

    acousticValue.textContent = `${acoustic.stamp} · ${acoustic.signal} — ${acoustic.source}`;
    acousticRow.classList.toggle('urgent', acoustic.urgent);

    if (powerFailureTriggered) {
      triggerPowerGlitch();
      if (soundToggle.checked) {
        for (const hooks of audioHookRegistry) {
          hooks.onPowerFailure?.({ turn: view.turn, stationTemp: view.stationTemp });
        }
      }
    }

    // Deduplicate repeated readings and old sounds heard from a new bearing.
    // Restoring a tape only primes the keys.
    const equipKey = `${equipment.tag}:${equipment.detail}`;
    const acousticKey = `${acoustic.turn}:${acoustic.signal}:${acoustic.source}`;
    if (liveStep && soundToggle.checked) {
      if (equipment.turn === view.turn && equipKey !== lastEquipKey) {
        for (const hooks of audioHookRegistry) hooks.onEquipmentActivity?.(equipment);
      }
      if (acoustic.turn === view.turn && acousticKey !== lastAcousticKey) {
        for (const hooks of audioHookRegistry) hooks.onAcousticReport?.(acoustic);
      }
    }

    lastEquipKey = equipKey;
    lastAcousticKey = acousticKey;
    prevStationTemp = view.stationTemp;
    prevLocalTemp = view.localTemp;
    prevPowerOn = view.powerOn;

    return { stationTrend, localTrend, equipment, acoustic, powerFailureTriggered };
  }

  return {
    reset,
    update,
    notifyAudioToggle,
    registerAudioHooks: registerAmbientAudioHooks,
    getPrefs: () => ({ ...prefs }),
  };
}
