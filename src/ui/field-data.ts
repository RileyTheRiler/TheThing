import type { ActionOption, DifficultyName } from '../sim/gameloop';
import type { AdversaryMode } from '../sim/adversary';
import type { DoorAction, EnvironmentView, PlayerAction } from '../sim/environment';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId, RoomId } from '../sim/types';
import type { Goal, Walk } from './navigation';
import type { Moment } from './playback';
import type { Choice, Page } from './sheet';
import type { Entry, Hunch, Injury, Sighting } from './watch';
import type { reviewHunches } from './hunches';

// The field interface has no tape, random source, or simulation handle.
// These are the same live readings and deliberate orders as the terminal.
export interface FieldReading {
  view: PlayerView;
  environment: EnvironmentView;
  available: ActionOption[];
  selected?: CrewDossier;
  recent: Entry[];
  injuries: readonly Injury[];
  walk?: Walk;
  powerGoal?: RoomId;
  walking: boolean;
  passing?: readonly CrewId[];
  inspecting: boolean;
  observed: boolean;
  questioned: boolean;
  seed: number;
  preset: DifficultyName;
  mode: AdversaryMode;
}

export interface FieldControls {
  read(): FieldReading;
  choose(id: CrewId): void;
  attend(id?: CrewId, listening?: boolean): void;
  file(id: CrewId): void;
  sighting(turn: number): Sighting | undefined;
  review(turn: number): void;
  compare(turn: number): void;
  overheard(id: CrewId): Entry | undefined;
  hunches(): Hunch[];
  reviewHunches(): ReturnType<typeof reviewHunches>;
  playback(): Moment[];
  replayAt(turn: number): void;
  route(goal?: Goal, depart?: boolean): void;
  plan(room?: RoomId): void;
  issue(action: PlayerAction, label: string): void;
  setup(seed: number, preset: DifficultyName, mode: AdversaryMode): void;
  previewTapes(): void;
  passGroup(ids: readonly CrewId[]): (() => void) | undefined;
  resetStride(): void;
}

export interface FieldDesk extends FieldControls {
  show(page: Page): void;
  destination(room: RoomId): void;
  profile(id: CrewId, back?: () => void): void;
  approach(goal: Goal, id: CrewId): void;
  close(): void;
  leave(run: () => void): () => void;
  order(key: string, label: string, item: ActionOption | { action: DoorAction; label: string } | undefined,
    detail?: string, tone?: Choice['tone']): Choice | undefined;
}

export const stations = [
  { id: 1158, preset: 'easy', mode: 'classic', title: 'First watch',
    brief: 'Someone at the station is copying the crew. Start by talking to Garry.' },
  { id: 1719, preset: 'easy', mode: 'classic', title: 'The radio',
    brief: 'Check the Radio Room. You decide when to call for help.' },
  { id: 2167, preset: 'normal', mode: 'classic', title: 'Deep winter',
    brief: 'Check the Generator. Keep power on and look for the imitations.' },
] as const;
export function chapter(data: FieldReading) {
  return stations.findIndex(s => s.id === data.seed && s.preset === data.preset && s.mode === data.mode);
}

export const contact = (view: PlayerView, id?: string | null) => view.crew.find(m => m.id === id);
export function seenCrew(view: PlayerView) {
  return view.crew.filter(m => !m.isPlayer && m.inSight && m.alive && m.pos);
}

export function persons({ available, view }: FieldReading) {
  return view.crew.filter(m => !m.isPlayer && m.inSight && m.inReach &&
    available.some(o => 'targetId' in o.action && o.action.targetId === m.id));
}

export function introText(data: FieldReading) {
  const part = stations[chapter(data)];
  return part?.brief ?? 'Look for the imitations. Talk to nearby crew or head to another room.';
}
