import type { CrewId, SimEvent } from '../sim/types';
import { quickFilters } from './channels';
import { labels } from './timeline';
import { station } from './station';
import { pad, position as coord, type Entry, type start } from './watch';

type Archive = NonNullable<ReturnType<typeof start>['reconstruction']>;
type RecordLine = { label: string; text: string; key: boolean };
type Frame = { known: RecordLine[]; truth: RecordLine[] };

const turningPoints = new Set<Entry['type']>([
  'VENT', 'BLOOD_TEST_START', 'BLOOD_TEST_RESULT', 'CONTRADICTION', 'TELL',
  'ACCUSE', 'RESTRAIN', 'MUTINY', 'ASSIMILATION', 'ATTACK', 'SABOTAGE',
  'REPAIR', 'DEATH', 'EVIDENCE_FOUND', 'GAME_END',
]);

// Index only recorded turns. A quiet turn needs no entry, even on a long
// imported tape. Keep engine order within each layer.
function indexArchive({ report, lines, events }: Archive) {
  const frames = new Map<number, Frame>();
  const keys = new Set([0, report.turns]);
  function add(turn: number, side: keyof Frame, label: string, text: string, key: boolean) {
    if (turn < 0 || turn > report.turns) return;
    if (key) keys.add(turn);
    if (!frames.has(turn)) frames.set(turn, { known: [], truth: [] });
    frames.get(turn)![side].push({ label, text, key });
  }
  for (const line of lines) {
    const label = line.partnerId ? 'Check-in' : line.type ? labels[line.type] : line.category;
    add(line.turn, 'known', label, line.message, turningPoints.has(line.type)
      || line.event?.kind === 'DOOR_BROKEN' || line.event?.kind === 'DOOR_BLOCKED');
  }
  // A pack can make several attempts against one target on the same turn.
  // Match the final report to just the last such event in engine order.
  // Earlier contacts remain ambushes, regardless of the attacker's name.
  const conversions = new Map<CrewId, SimEvent>();
  for (const event of events) {
    const { targetId, turn } = event;
    if (event.type !== 'ASSIMILATION' || !targetId) continue;
    const confirmed = targetId === 'macready'
      ? report.endReason === 'MACREADY_ASSIMILATED' && turn === report.turns
      : report.crew.some(m => m.id === targetId && m.wasThing && m.infectedOnTurn === turn);
    if (confirmed) conversions.set(targetId, event);
  }
  for (const member of report.crew) {
    if (!member.wasThing || member.infectedOnTurn === null) continue;
    if (member.infectedOnTurn === 0) {
      add(0, 'truth', 'Initial identity', member.name + ' · Thing', true);
    } else if (!conversions.has(member.id)) {
      add(member.infectedOnTurn, 'truth', 'Identity change', member.name + ' · Thing', true);
    }
  }
  for (const event of events) {
    const { type, turn, actorId, targetId, message } = event;
    const actor = actorId === 'macready' ? 'MacReady' : report.crew.find(m => m.id === actorId)?.name;
    const converted = targetId && conversions.get(targetId) === event;
    const label = converted ? 'Assimilation' : type === 'SABOTAGE' ? 'Sabotage' : labels[type];
    add(turn, 'truth', actor ? label + ' / ' + actor : label, message, turningPoints.has(type));
  }
  // Environment entries are on a separate public tape, not in SimEvent[].
  for (const line of lines) {
    if (line.event && line.type) {
      add(line.turn, 'truth', labels[line.type], line.message, line.event.kind === 'DOOR_BROKEN');
    }
  }
  const { stats } = report;
  add(report.turns, 'truth', report.outcome + ' · Score ' + report.score,
    `${stats.bloodTests} tests · ${stats.thingsExposed} exposed · ${stats.humansCleared} cleared · ` +
    `${stats.accusationsOnThings}/${stats.accusations} accusations on Things · ${stats.contradictionsFound} contradictions`, true);
  for (const member of report.crew) {
    const since = member.infectedOnTurn === null ? '' : ' T' + pad(member.infectedOnTurn);
    add(report.turns, 'truth', member.name, [
      member.wasThing ? 'Thing' + since : 'Human',
      member.alive ? 'Alive' : 'Dead', ...(member.restrained ? ['Bound'] : []),
    ].join(' · '), false);
  }
  return { frames, keys: [...keys].sort((a, b) => a - b) };
}

function paintLayer(panel: HTMLElement, title: string, lines?: RecordLine[]) {
  panel.replaceChildren();
  panel.hidden = !lines;
  if (!lines) return;
  const heading = document.createElement('h3');
  heading.textContent = title;
  panel.append(heading);
  if (!lines.length) {
    const empty = document.createElement('p');
    empty.textContent = 'No entries recorded this turn.';
    panel.append(empty);
  }
  for (const line of lines) {
    const row = document.createElement('div');
    row.classList.toggle('turning-point', line.key);
    const label = document.createElement('b');
    label.textContent = line.label;
    row.append(label, line.text);
    panel.append(row);
  }
}

// A location fix uses only the public end-of-turn reading. Never place
// declassified actors at guessed positions or interpolate across a vent.
function drawFix(figure: HTMLElement, archive: Archive, turn: number, visible: boolean) {
  const reading = archive.readings.get(turn);
  const plot = figure.querySelector('svg')!;
  const caption = figure.querySelector('figcaption')!;
  plot.replaceChildren();
  caption.replaceChildren();
  figure.hidden = !visible || !reading;
  if (!visible || !reading) return;
  const { pos, command, contacts, hp, maxHp } = reading;
  plot.setAttribute('viewBox', `0 0 ${station.width} ${station.height}`);
  function box(x: number, y: number, width: number, height: number, color: string) {
    const rect = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
    for (const [key, value] of Object.entries({ x, y, width, height })) rect.setAttribute(key, String(value));
    rect.setAttribute('fill', color);
    plot.append(rect);
  }
  for (const room of station.rooms) {
    box(room.x1 + .1, room.y1 + .1, room.x2 - room.x1 + .8, room.y2 - room.y1 + .8, 'var(--line)');
  }
  for (const m of contacts) box(m.pos.x + .1, m.pos.y + .1, .8, .8, 'var(--bright)');
  box(pos.x - .25, pos.y - .25, 1.5, 1.5, 'var(--bg)');
  box(pos.x, pos.y, 1, 1, '#ffae42');
  const shared = contacts.some(m => m.pos.x === pos.x && m.pos.y === pos.y);
  if (shared) {
    const ring = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ring.setAttribute('cx', String(pos.x + .5));
    ring.setAttribute('cy', String(pos.y + .5));
    ring.setAttribute('r', '.95');
    ring.setAttribute('fill', 'none');
    ring.setAttribute('stroke', 'var(--bright)');
    ring.setAttribute('stroke-width', '.32');
    plot.append(ring);
  }
  const heading = document.createElement('b');
  heading.textContent = command ?? (turn === 0 ? 'Watch opened' : 'Tape resumed');
  const player = document.createElement('span');
  player.textContent = `MacReady · ${coord(pos)} · ${hp}/${maxHp} HP`;
  const names = contacts.map(m => m.name + ' ' + coord(m.pos) +
    (m.pos.x === pos.x && m.pos.y === pos.y ? ' (with you)' : ''));
  caption.append(heading, player, names.length ? 'In sight · ' + names.join(' / ') : 'No other crew in sight');
}

export function createReplay() {
  const panel = document.querySelector<HTMLDialogElement>('#reconstruction')!;
  const slider = panel.querySelector<HTMLInputElement>('#recon-slider')!;
  const scope = panel.querySelector<HTMLSelectElement>('#recon-scope')!;
  const prev = panel.querySelector<HTMLButtonElement>('#recon-prev')!;
  const next = panel.querySelector<HTMLButtonElement>('#recon-next')!;
  const content = panel.querySelector<HTMLElement>('#recon-content')!;
  const fix = panel.querySelector<HTMLElement>('#recon-fix')!;
  const lessons = panel.querySelector<HTMLDetailsElement>('#recon-lessons')!;
  const marks = panel.querySelector<HTMLElement>('#recon-marks')!;
  const known = panel.querySelector<HTMLElement>('#recon-known')!;
  const truth = panel.querySelector<HTMLElement>('#recon-truth')!;
  const stamp = panel.querySelector('#recon-turn')!;
  const position = panel.querySelector('#recon-position')!;
  const incident = panel.querySelector('#recon-id')!;
  let archive: Archive | undefined;
  let index: ReturnType<typeof indexArchive> | undefined;
  let turn = 0;
  let layer = 'both';
  const sync = quickFilters(panel.querySelector('#recon-layers')!, content, {
    both: 'Both', known: 'What you knew', truth: 'Ground truth',
  }, value => {
    layer = value;
    draw();
  });

  function draw() {
    if (!archive || !index) return;
    const frame = index.frames.get(turn);
    const end = archive.report.turns;
    const label = 'T' + pad(turn) + ' / ' + pad(end);
    stamp.textContent = label;
    slider.setAttribute('aria-valuetext', `Turn ${turn} of ${end}`);
    // Move focus before disabling the focused button. Some browsers
    // otherwise drop the next transport key on the document.
    if ((turn === 0 && document.activeElement === prev) || (turn === end && document.activeElement === next)) {
      slider.focus();
    }
    prev.disabled = turn === 0;
    next.disabled = turn === end;
    drawFix(fix, archive, turn, layer !== 'truth');
    position.textContent = archive.readings.get(turn)?.stamp ?? 'Position not recorded on this tape';
    sync(layer);
    paintLayer(known, 'What you knew', layer === 'truth' ? undefined : frame?.known ?? []);
    paintLayer(truth, 'What actually happened', layer === 'known' ? undefined : frame?.truth ?? []);
    const hive = layer !== 'known' && archive.lessons;
    lessons.hidden = !hive;
    lessons.querySelector('p')!.textContent = hive
      ? `Blood tests witnessed · ${hive.testsSeen} / Vapor learned · ${hive.vaporLearned ? 'Yes' : 'No'} / Alibi discipline · ${hive.alibiDiscipline}`
      : '';
    content.scrollTop = 0;
  }

  function seek(value: number) {
    if (!index) return;
    slider.valueAsNumber = Math.max(0, Math.min(value, Number(slider.max)));
    turn = scope.value === 'key' ? index.keys[slider.valueAsNumber]! : slider.valueAsNumber;
    draw();
  }

  function setScope() {
    if (!archive || !index) return;
    const key = scope.value === 'key';
    const max = key ? index.keys.length - 1 : archive.report.turns;
    slider.max = String(max);
    marks.replaceChildren();
    index.keys.forEach((t, i) => {
      const mark = document.createElement('i');
      mark.style.left = 100 * (key ? i : t) / (max || 1) + '%';
      marks.append(mark);
    });
    seek(key ? index.keys.findIndex(t => t >= turn) : turn);
  }
  scope.onchange = setScope;
  slider.oninput = () => seek(slider.valueAsNumber);
  prev.onclick = () => seek(slider.valueAsNumber - 1);
  next.onclick = () => seek(slider.valueAsNumber + 1);
  panel.onkeydown = event => {
    if (event.target === scope || event.target === slider || event.altKey || event.ctrlKey || event.metaKey) return;
    const steps: Record<string, number> = {
      ArrowLeft: slider.valueAsNumber - 1, ArrowRight: slider.valueAsNumber + 1, Home: 0, End: Number(slider.max),
    };
    if (Object.hasOwn(steps, event.key)) {
      event.preventDefault();
      seek(steps[event.key]!);
    }
  };

  function clear() {
    archive = index = undefined;
    turn = 0;
    incident.textContent = stamp.textContent = position.textContent = '';
    marks.replaceChildren();
    known.replaceChildren();
    truth.replaceChildren();
    fix.hidden = true;
    fix.querySelector('svg')!.replaceChildren();
    fix.querySelector('figcaption')!.replaceChildren();
    lessons.open = false;
    lessons.hidden = true;
    lessons.querySelector('p')!.textContent = '';
    slider.removeAttribute('aria-valuetext');
    slider.max = '0';
  }
  panel.onclose = () => { if (!panel.open) clear(); };
  function show(data: Archive) {
    archive = data;
    index = indexArchive(data);
    incident.textContent = 'ID ' + data.seed;
    scope.value = 'key';
    layer = 'both';
    turn = 0;
    setScope();
    panel.showModal();
    panel.scrollTop = 0;
  }
  return { show, clear };
}
