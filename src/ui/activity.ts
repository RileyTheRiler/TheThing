import type { EnvironmentEventKind } from '../sim/environment';
import { tileIndex } from '../sim/map';
import type { Coord, CrewId } from '../sim/types';
import { center, tile } from './station';
import type { Camera } from './camera';
import type { Field } from './traces';
import type { Entry, Injury } from './watch';
import type { Box } from './nameplates';

interface Signal {
  label: string;
  color: string;
  anchor: Coord | CrewId;
  partner?: CrewId;
}

const amber = '#ffbf54', red = '#ff887b', ice = '#a1ffef';
const doors: Record<Exclude<EnvironmentEventKind, 'EVIDENCE_FOUND'>, string> = {
  DOOR_OPENED: 'OPEN', DOOR_CLOSED: 'CLOSED', DOOR_LOCKED: 'LOCKED',
  DOOR_UNLOCKED: 'UNLOCKED', DOOR_BROKEN: 'BROKEN', DOOR_BLOCKED: 'BLOCKED',
};

// The watch supplies only this step's additions. A restored watch never replays
// its history. Anonymous broadcasts stay on the radio, without a map position.
export function signalsFor(entries: readonly Entry[], field: Field, injuries: readonly Injury[], ink: string): Signal[] {
  const signals = new Map<string, Signal>();
  for (const line of entries) {
    if (line.turn !== field.view.turn) continue;
    const { event, subjectId, type } = line;
    if (event) {
      if (event.kind === 'EVIDENCE_FOUND') {
        const clue = field.view.evidence.find(c => c.id === event.evidenceId && c.visibleNow);
        if (clue) signals.set('tile-' + tileIndex(clue), { anchor: clue, label: 'EVIDENCE', color: ice });
        continue;
      }
      const door = field.view.doors.find(d => d.id === event.doorId);
      if (!door || !(field.lit.has(tileIndex(door.a)) || field.lit.has(tileIndex(door.b)))) continue;
      const { a, b } = door;
      const color = event.kind === 'DOOR_BROKEN' || event.kind === 'DOOR_BLOCKED' ? red
        : event.kind === 'DOOR_CLOSED' || event.kind === 'DOOR_LOCKED' ? amber : ink;
      // A second operation on the same doorway replaces the first tag.
      signals.set(door.id, {
        anchor: { x: (a.x+b.x)/2, y: (a.y+b.y)/2 }, label: doors[event.kind], color,
      });
    } else if (subjectId) {
      if (type === 'RESTRAIN') {
        const held = field.restrained.has(subjectId);
        signals.set(subjectId, { anchor: subjectId, label: held ? 'BOUND' : 'FREE', color: held ? amber : ice });
      } else if (type === 'CONTRADICTION') {
        signals.set(subjectId, { anchor: subjectId, label: 'CONFLICT', color: red });
      } else if (type === 'TELL' || type === 'INTERROGATE') {
        if (type === 'TELL' || !signals.has(subjectId)) {
          signals.set(subjectId, { anchor: subjectId, label: type === 'TELL' ? 'TELL' : 'ASKED', color: amber });
        }
      } else if (type === 'OBSERVE' && line.channel === 'PHYSICAL' && !signals.has(subjectId)) {
        signals.set(subjectId, { anchor: subjectId, label: 'TRACE', color: ice });
      } else if (type === 'OBSERVE') {
        // A direct observation and a public check-in can name the same
        // person on one turn. Keep the two-name report over a routine tag.
        const existing = signals.get(subjectId);
        if (!existing || (line.partnerId && (existing.label === 'OBSERVED' || existing.label === 'ASKED'))) {
          signals.set(subjectId, { anchor: subjectId, partner: line.partnerId,
            label: line.partnerId ? 'CHECK-IN' : 'OBSERVED', color: ink });
        }
      } else if (type === 'ACCUSE' || type === 'REPAIR' || type === 'SABOTAGE') {
        signals.set(subjectId, {
          anchor: subjectId, label: type === 'ACCUSE' ? 'ACCUSED' : type,
          color: type === 'SABOTAGE' ? red : type === 'ACCUSE' ? amber : ice,
        });
      }
    }
  }
  // Give an injury the first clear space. Never point to an attacker from
  // a health difference or label the same coat twice on a crowded turn.
  const losses = injuries.map(({ id, from, to }) => {
    signals.delete(id);
    return { anchor: id, label: '−' + (from - to) + ' HP', color: red };
  });
  const scene = [...signals.values()].sort((a, b) => Number(typeof a.anchor === 'string') - Number(typeof b.anchor === 'string'));
  return [...losses, ...scene];
}

type Sprite = Coord & { actor: { id: CrewId } };

// Only an explicitly overheard pair with both coats on screen can
// turn towards each other. Use the actual offsets on a shared tile.
export function exchangeLook(signals: Signal[], sprites: Sprite[], camera: Camera) {
  const facing = new Map<CrewId, number>();
  const onStage = (id: CrewId) => sprites.find(s => s.actor.id === id &&
    s.x >= 0 && s.x < camera.width && s.y >= 0 && s.y < camera.height);
  for (const { anchor, partner } of signals) {
    if (!partner || typeof anchor !== 'string' || facing.has(anchor) || facing.has(partner)) continue;
    const a = onStage(anchor), b = onStage(partner);
    if (!a || !b || a === b) continue;
    facing.set(anchor, Math.atan2(b.y - a.y, b.x - a.x));
    facing.set(partner, Math.atan2(a.y - b.y, a.x - b.x));
  }
  return facing;
}

// Use the renderer's actual sprite offsets and the camera's pixel coordinates.
// Reserve both the parka and its nameplate before trying a space above or below.
export function paintSignals(ctx: CanvasRenderingContext2D, signals: Signal[], sprites: Sprite[], reserved: Box[],
  camera: Camera, scale: number, opacity: number, pulse: number) {
  const { x: ox, y: oy, width, height } = camera;
  const busy: Box[] = sprites.map(s => ({ left: s.x-46, right: s.x+46, top: s.y-88, bottom: s.y+39 }));
  busy.push(...reserved);
  const unit = Math.max(1, scale);
  const h = Math.ceil(22*unit);
  const cap = width / scale < 540 ? 2 : 3;
  ctx.save();
  ctx.font = 'bold ' + Math.round(12*unit) + 'px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.globalAlpha = opacity;
  let count = 0;
  for (const { anchor, partner, label, color } of signals) {
    const point = typeof anchor === 'string' ? sprites.find(s => s.actor.id === anchor)
      : { x: center(anchor.x)-ox, y: center(anchor.y)-oy };
    if (!point || point.x < 0 || point.x >= width || point.y < 0 || point.y >= height) continue;
    // The ellipse sits behind boots and names. Even when no label fits,
    // the source remains legible on a crowded tile.
    const crew = typeof anchor === 'string';
    const radius = (crew ? 40 : 21) + 28*pulse;
    ctx.save();
    ctx.globalAlpha *= .8 - .45*pulse;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2*unit;
    ctx.beginPath();
    ctx.ellipse(point.x, point.y + (crew ? 26 : 0), radius, radius*(crew ? .44 : .78), 0, 0, 2*Math.PI);
    ctx.stroke();
    ctx.restore();
    const other = partner && sprites.find(s => s.actor.id === partner);
    if (other) {
      // A matching pulse on the second visible coat, never a vector towards
      // an unseen speaker or a guessed conversation based on proximity.
      ctx.save();
      ctx.strokeStyle = color;
      ctx.globalAlpha *= .8 - .45*pulse;
      ctx.lineWidth = 2*unit;
      ctx.beginPath();
      ctx.ellipse(other.x, other.y+26, radius, radius*.44, 0, 0, 2*Math.PI);
      ctx.stroke();
      ctx.restore();
    }
    const marks = other ? 16*unit : 0;
    const w = Math.ceil(ctx.measureText(label).width + 19*unit + marks);
    // A new clue can be directly under one or more crew. Clear their coats
    // just as for a conversation, without attributing the clue to anyone.
    const occupied = sprites.some(s => Math.abs(s.x-point.x) < tile/2 && Math.abs(s.y-point.y) < tile/2);
    const lead = Math.round(8*unit);
    // Try the sides as well, e.g. a clue at the top of a narrow phone screen.
    for (const [dx, dy] of [[0,-1], [0,1], [1,0], [-1,0]] as const) {
      const x = Math.round(point.x + dx*(occupied ? 62 : 40));
      const y = Math.round(point.y + dy*(occupied ? (dy < 0 ? 90 : 70) : 35));
      const left = dx ? x+dx*lead-(dx < 0 ? w : 0) : Math.round(Math.max(4, Math.min(x-w/2, width-w-4)));
      const top = dy ? y+dy*lead-(dy < 0 ? h : 0) : Math.round(Math.max(4, Math.min(y-h/2, height-h-4)));
      const right = left+w, bottom = top+h;
      if (left < 4 || top < 4 || right > width-4 || bottom > height-4 || busy.some(b =>
        left < b.right && right > b.left && top < b.bottom && bottom > b.top)) continue;
      busy.push({ left: left-4, top: top-5, right: right+4, bottom: bottom+5 });
      ctx.fillStyle = '#020e0df5';
      ctx.fillRect(left, top, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = unit;
      ctx.strokeRect(left+.5, top+.5, w-1, h-1);
      ctx.fillStyle = color;
      ctx.fillRect(left, top, Math.ceil(3*unit), h);
      ctx.fillRect(x, y, dx*lead || Math.ceil(unit), dy*lead || Math.ceil(unit));
      ctx.fillRect(x-2*unit, y-2*unit, 4*unit, 4*unit);
      ctx.fillText(label, left+(w-marks)/2+unit, top+h/2+unit);
      if (marks) {
        // One meter for the exchange. Its shape has no game meaning.
        for (let i=0; i<3; i++) {
          const height = 3 + Math.round(7*Math.cos(i*1.35 - pulse*10)**2);
          ctx.fillRect(right - (16 - i*4)*unit, top + (h-height*unit)/2, 2*unit, height*unit);
        }
      }
      count++;
      break;
    }
    if (count >= cap) break;
  }
  ctx.restore();
}
