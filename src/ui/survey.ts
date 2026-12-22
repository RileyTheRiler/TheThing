import { directionToward, getVentAt, inBounds, stepCoord, tileIndex } from '../sim/map';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { Coord, CrewId, Direction } from '../sim/types';
import { arrows, discovery, printAge, routeTo, type MapReference } from './field';
import { el, action } from './paper';
import { station } from './station';
import { pad, position, sectorName, type Entry } from './watch';

type Reading = { view: PlayerView; lines: readonly Entry[]; visible: readonly Coord[]; directions: string; walking: boolean };
interface Links {
  file(id: CrewId): void;
  discover(id: number): void;
  locate(mark: MapReference): void;
  walk(mark: MapReference): void;
  symbol(member: CrewDossier): string;
}

const directions = new Map<string, Direction>([
  ['ArrowUp', 'N'], ['ArrowDown', 'S'], ['ArrowLeft', 'W'], ['ArrowRight', 'E'],
]);
const side: Record<Direction, string> = { N: 'top', E: 'right', S: 'bottom', W: 'left' };

// Read just the lit square, including every impression below the newest one.
// A nearby person is never a source for a print, body or other discovery.
function read(view: PlayerView, pos: Coord) {
  const here = (p: Coord) => tileIndex(p) === tileIndex(pos);
  function edge(a: Coord, b: Coord) {
    return here(a) ? directionToward(a, b) : here(b) ? directionToward(b, a) : null;
  }
  const walls = station.walls.flatMap(w => edge(w.a, w.b) ?? []);
  const doors = station.doors.flatMap(d => {
    const dir = edge(d.a, d.b);
    return dir ? [{ dir, name: d.name, state: view.doors[d.id]! }] : [];
  });
  const furniture = station.furniture.find(here)?.label;
  const vent = getVentAt(pos);
  const contacts = view.crew.filter(m => m.alive && m.inSight && m.pos && here(m.pos));
  const items = view.evidence.filter(item => item.visibleNow && here(item));
  const prints = view.tracks.filter(here).reverse();
  return { pos, walls, doors, vent, furniture, contacts, items, prints };
}
type Tile = ReturnType<typeof read>;

function tileFace(button: HTMLButtonElement, tile: Tile, symbol: Links['symbol']) {
  const { pos, walls, doors, vent, furniture, contacts, items, prints } = tile;
  const first = contacts.find(m => m.isPlayer) ?? contacts[0];
  const trace = [vent ? '+' : '', items.length ? '◆' : '', prints.length ? arrows[prints[0]!.dir] : ''].join('');
  if (first) {
    button.dataset.contact = first.isPlayer ? 'you' : 'crew';
    button.append(el('b', symbol(first) + (contacts.length > 1 ? '+' : '')));
  } else if (furniture) button.append(el('b', '#'));
  if (trace) button.append(el('span', trace));
  if (!button.childElementCount) button.textContent = '·';
  for (const dir of walls) button.style.setProperty('border-' + side[dir], '3px solid var(--dim)');
  for (const { dir, state } of doors) {
    button.style.setProperty('border-' + side[dir], '4px double var(--sill-' + state + ')');
  }
  const label = [position(pos), sectorName(pos), furniture, vent && 'Vent',
    ...contacts.map(m => m.name), ...doors.map(d => d.name + ' ' + d.state),
    ...walls.map(dir => dir + ' wall'), items.length && 'Evidence ' + items.length,
    prints.length && 'Prints ' + prints.length].filter(Boolean).join(' / ');
  button.setAttribute('aria-label', label);
  button.title = label;
}

function detail(tile: Tile, lines: readonly Entry[], links: Links) {
  const { walls, doors, vent, furniture, contacts, items, prints } = tile;
  const rows = document.createDocumentFragment();
  if (furniture || vent) rows.append(el('b', furniture || '+ Floor vent'));
  for (const d of doors) rows.append(el('b', arrows[d.dir] + ' ' + d.name + ' / ' + d.state));
  if (walls.length) rows.append(el('span', 'Wall / ' + walls.map(w => arrows[w] + ' ' + w).join(' · ')));
  for (const m of contacts) {
    const label = m.isPlayer ? 'You' : m.exposed ? 'Exposed' : m.restrained ? 'Restrained'
      : m.inReach ? 'In reach' : 'Out of reach';
    const button = action(m.name + ' · ' + label, () => links.file(m.id), 'file');
    button.dataset.contact = m.id;
    rows.append(button);
  }
  for (const item of items) {
    const clue = el('div', '', 'survey-clue');
    const { stamp, link } = discovery(lines, item, links.discover);
    clue.append(el('strong', '◆ ' + item.kind.replaceAll('_', ' ') + ' · ' + stamp), el('p', item.detail));
    if (link) clue.append(link);
    rows.append(clue);
  }
  for (const t of prints) {
    const p = el('p', '', 'survey-print');
    p.append(el('strong', arrows[t.dir] + ' ' + t.tread + ' / ' + (t.mine ? 'Yours' : 'Unknown')), ' · ' + printAge(t.age));
    rows.append(p);
  }
  if (!rows.childElementCount) rows.append(el('span', 'Clear floor'));
  return rows;
}

export function createSurvey(snapshot: () => Reading, links: Links) {
  const get = (id: string) => document.getElementById('survey-' + id)!;
  const panel = document.querySelector<HTMLDialogElement>('#survey')!;
  const field = document.querySelector<HTMLDialogElement>('#field-report')!;
  const chart = get('chart');
  const paper = get('details');
  const walk = get('walk') as HTMLButtonElement;

  function show(point?: Coord) {
    const { view, lines, visible, directions: steps, walking } = snapshot();
    const lit = new Set(visible.map(tileIndex));
    const shown = (pos: Coord) => inBounds(pos) && lit.has(tileIndex(pos));
    let selected = point ?? view.player.pos;
    if (!shown(selected)) return;
    walk.hidden = !walking || view.ended;
    get('turn').textContent = 'T' + pad(view.turn) + (walk.hidden ? ' / No turn' : ' / Walk · 1 turn per step');

    function range(pos: Coord) {
      walk.disabled = true;
      const from = view.player.pos;
      if (tileIndex(from) === tileIndex(pos)) return 'Current position';
      const route = routeTo({ lit, doors: view.doors, ended: view.ended }, from, pos);
      if (!route) return 'In sight';
      if (!route.dir) return route.reason;
      walk.disabled = false;
      return route.path.length + (route.path.length === 1 ? ' step' : ' steps') +
        ' / First ' + arrows[route.dir] + ' ' + route.dir;
    }

    function select(pos: Coord) {
      if (!shown(pos)) return;
      selected = pos;
      const grid = document.createDocumentFragment();
      for (let dy = -2; dy <= 2; dy++) {
        const row = el('div');
        row.setAttribute('role', 'row');
        for (let dx = -2; dx <= 2; dx++) {
          const at = { x: pos.x + dx, y: pos.y + dy };
          const cell = el('div');
          cell.setAttribute('role', 'gridcell');
          row.append(cell);
          if (!shown(at)) {
            cell.setAttribute('aria-disabled', 'true');
            cell.setAttribute('aria-label', 'Outside sight');
            continue;
          }
          const tile = read(view, at);
          const button = action('', () => select(at));
          button.dataset.tile = position(at);
          tileFace(button, tile, links.symbol);
          button.tabIndex = dx || dy ? -1 : 0;
          cell.append(button);
          if (!dx && !dy) {
            cell.setAttribute('aria-selected', 'true');
            get('title').textContent = sectorName(at) + ' / ' + position(at);
            const count = tile.items.length;
            get('range').textContent = range(at) + (count > 1 ? ' · ' + count + ' clues' : '');
            const local = steps && tileIndex(at) === tileIndex(view.player.pos);
            button.setAttribute('aria-describedby', local ? 'survey-range survey-steps' : 'survey-range');
            paper.replaceChildren(detail(tile, lines, links));
            if (local) {
              const bearings = el('p', steps);
              bearings.id = 'survey-steps';
              paper.prepend(bearings);
            }
            paper.scrollTop = 0;
          }
        }
        grid.append(row);
      }
      chart.replaceChildren(grid);
      if (!panel.open) panel.showModal();
      chart.querySelector<HTMLButtonElement>('[tabindex="0"]')!.focus({ preventScroll: true });
    }
    chart.onkeydown = e => {
      const dir = directions.get(e.key);
      if (e.altKey || e.ctrlKey || e.metaKey || !dir) return;
      e.preventDefault();
      select(stepCoord(selected, dir));
    };
    get('home').onclick = () => select(view.player.pos);
    const mark = () => ({ pos: selected, label: 'Tile T' + pad(view.turn) });
    get('map').onclick = () => links.locate(mark());
    walk.onclick = () => { if (!walk.hidden && !walk.disabled) links.walk(mark()); };
    select(selected);
  }
  panel.onclose = () => {
    if (panel.open) return;
    for (const node of [chart, paper, get('title'), get('range'), get('turn')]) node.replaceChildren();
    walk.hidden = true;
    walk.onclick = null;
    chart.onkeydown = get('home').onclick = get('map').onclick = null;
  };
  get('open').onclick = () => show();
  return { show, leave() { panel.close(); field.close(); } };
}
