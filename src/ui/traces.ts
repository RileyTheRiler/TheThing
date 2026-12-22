import type { EnvironmentView, EvidenceKind, EvidenceView, FootprintView } from '../sim/environment';
import { tileIndex } from '../sim/map';
import type { PlayerView } from '../sim/perception';
import type { Direction } from '../sim/types';
import { center, paintDoor, station, tile } from './station';

const heading: Record<Direction, number> = { N: 0, E: Math.PI/2, S: Math.PI, W: -Math.PI/2 };
const ink = { BOOT: '#c6a378', SNOW: '#e0fbff', BLOOD: '#ff5e55' };

type Print = FootprintView & { mine: boolean };

function print(ctx: CanvasRenderingContext2D, mark: Print) {
  ctx.save();
  ctx.translate(center(mark.x), center(mark.y));
  ctx.rotate(heading[mark.dir]);
  ctx.globalAlpha = mark.freshness;
  if (mark.mine) {
    ctx.strokeStyle = '#94ffb5';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(0, 0, 29, 0, 2*Math.PI);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    // Staggered soles with toes pointing in the travel direction.
    const x = side*10, y = side*9;
    ctx.fillStyle = '#020a11';
    ctx.fillRect(x-7,y-12,14,23);
    ctx.fillStyle = ink[mark.tread];
    ctx.fillRect(x-3,y-11,6,3);
    ctx.fillRect(x-5,y-8,10,9);
    ctx.fillRect(x-4,y+4,8,6);
    ctx.fillStyle = '#060b14';
    ctx.fillRect(x-5,y-5,10,2);
  }
  ctx.restore();
}

// Use the very same tread, colour and bearing in the field report.
// This is a key to the mark. On the map its age still controls opacity.
export function imprint(mark: PlayerView['tracks'][number]) {
  const card = document.createElement('canvas');
  card.width = card.height = 64;
  card.setAttribute('aria-hidden', 'true');
  try {
    const ctx = card.getContext('2d');
    if (!ctx) return;
    ctx.translate(32 - center(mark.x), 32 - center(mark.y));
    print(ctx, { ...mark, freshness: 1 });
    return card;
  } catch { return; }
}

const marks: Record<EvidenceKind, string> = {
  BLOOD: '#ff6559', BODY: '#ffaf8f', VENT_DISTURBED: '#7ee9ff',
  TAMPERING: '#ffe090', BROKEN_DOOR: '#cbd5e0',
};

// Pixel glyphs distinguish clues even without colour.
const glyphs: Record<EvidenceKind, string> = {
  BLOOD: 'M0 -9 L6 1 V5 L3 8 H-3 L-6 5 V1 Z',
  BODY: 'M-2 -8 H2 V-3 H7 V1 H2 V8 H-2 V1 H-7 V-3 H-2 Z',
  VENT_DISTURBED: 'M-7 -6 H7 V-3 H-7 Z M-7 -1 H7 V2 H-7 Z M-7 4 H7 V7 H-7 Z',
  TAMPERING: 'M0 -9 H6 L1 -2 H7 L-4 10 L-1 2 H-7 Z',
  BROKEN_DOOR: 'M-7 -6 H-3 L0 -2 L3 -6 H7 L2 0 L7 6 H3 L0 2 L-3 6 H-7 L-2 0 Z',
};
const symbols = new Map<EvidenceKind, Path2D>();

// The discovery itself is public. A field cover has no face, uniform,
// cause or association with anyone passing through the same square.
function cover(ctx: CanvasRenderingContext2D, item: EvidenceView) {
  ctx.save();
  ctx.translate(center(item.x), center(item.y)+9);
  ctx.rotate(-.32);
  ctx.fillStyle = '#000b';
  ctx.fillRect(-36, -15, 72, 30);
  ctx.fillStyle = '#919994';
  ctx.fillRect(-33,-11,66,22);
  ctx.fillRect(-26,-13,42,26);
  ctx.fillStyle = '#566169';
  ctx.fillRect(-32,5,63,6);
  ctx.fillRect(-28,-4,57,3);
  ctx.fillStyle = '#c3cbc3';
  ctx.fillRect(-24,-11,39,3);
  ctx.fillRect(-28,-1,38,3);
  for (const x of [-17, 13]) {
    ctx.fillStyle = '#2c3135';
    ctx.fillRect(x,-14,6,28);
    ctx.fillStyle = '#d9b06b';
    ctx.fillRect(x,-6,6,4);
  }
  ctx.restore();
}

// Small tags sit near the corners so a print, a vent and a person can coexist.
// An outline is a remembered location, never a report of current activity.
function tag(ctx: CanvasRenderingContext2D, item: EvidenceView, x: number, y: number) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.PI/4);
  ctx.fillStyle = '#07121d';
  ctx.fillRect(-12,-12,24,24);
  ctx.lineWidth = 3;
  ctx.strokeStyle = item.visibleNow ? marks[item.kind] : '#738897';
  ctx.strokeRect(-10,-10,20,20);
  ctx.rotate(-Math.PI/4);
  if (item.visibleNow) {
    ctx.fillStyle = marks[item.kind];
    if (!symbols.has(item.kind)) symbols.set(item.kind, new Path2D(glyphs[item.kind]));
    ctx.fill(symbols.get(item.kind)!);
  }
  ctx.restore();
}

// Project just the public snapshot. Only the overhead renderer requests
// canvas paths. Cache them for this turn, including while the camera moves.
export function projectField(env: EnvironmentView, player: PlayerView) {
  const view = {
    ...env,
    doors: env.doors.map(door => ({ ...door, state: player.doors[door.id]! })),
    evidence: player.evidence,
  };
  const lit = new Set(view.visibleTiles.map(tileIndex));
  let vision: Path2D | undefined, fog: Path2D | undefined;
  function sight() {
    if (!vision) {
      vision = new Path2D();
      for (const { x, y } of view.visibleTiles) vision.rect(x * tile, y * tile, tile, tile);
    }
    return vision;
  }
  const clues = new Map<number, EvidenceView[]>();
  for (const item of view.evidence) {
    const key = tileIndex(item);
    if (!clues.has(key)) clues.set(key, []);
    clues.get(key)!.push(item);
  }
  // Match opacity by age so overlapping prints never inherit another boot's ownership.
  const opacity = new Map(env.footprints.map(f => [f.age, f.freshness]));
  const tracks = new Map<number, Print>();
  for (const mark of player.tracks) {
    tracks.set(tileIndex(mark), { ...mark, freshness: opacity.get(mark.age) ?? 1 });
  }

  // Show one tag per kind on a tile. The report keeps every discovery.
  const tags = [...clues.values()].flatMap(items =>
    [...new Map(items.map(item => [item.kind, item])).values()].map((item, i) => ({
      item, x: center(item.x) + (i%2 ? -26 : 26), y: center(item.y) - 26 + Math.floor(i/2)*28,
    })));
  function draw(ctx: CanvasRenderingContext2D, crossing?: { id: string; angle: number }) {
    ctx.save();
    for (const door of view.doors) {
      ctx.globalAlpha = lit.has(tileIndex(door.a)) || lit.has(tileIndex(door.b)) ? 1 : .38;
      paintDoor(ctx, door, crossing?.id === door.id ? crossing.angle : 0);
    }
    ctx.globalAlpha = 1;
    // The view is oldest first. Show the most recent tread on an overlapping tile;
    // the field report retains all visible impressions and their directions.
    for (const mark of tracks.values()) print(ctx, mark);
    for (const { item } of tags) if (item.kind === 'BODY' && item.visibleNow) cover(ctx, item);
    for (const { item, x, y } of tags) tag(ctx, item, x, y);
    ctx.restore();
  }
  const radio = player.station.readings.radio;
  return { view, lit, clues, tracks, tags, draw, doors: player.doors, ended: player.ended,
    get vision() { return sight(); },
    get fog() {
      if (!fog) {
        fog = new Path2D(sight());
        fog.rect(0, 0, station.width*tile, station.height*tile);
      }
      return fog;
    },
    storm: player.station.stormActive, localTemp: player.localTemp, room: player.player.room,
    radio: radio?.turn === player.turn ? radio.value : undefined,
    restrained: new Set(player.crew.filter(m => m.inSight && m.restrained).map(m => m.id)) };
}

export type Field = ReturnType<typeof projectField>;
