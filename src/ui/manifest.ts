import { getRoomNameAt } from '../sim/map';
import type { CrewDossier, PlayerView } from '../sim/perception';
import type { CrewId } from '../sim/types';
import { portrait } from './cast';
import { action, el } from './paper';
import { pad, position } from './watch';

export function status(m: CrewDossier) {
  if (!m.alive) return 'Dead';
  if (m.exposed) return m.restrained ? '! Thing · Restrained' : '! Thing';
  if (m.restrained) return 'Restrained';
  if (m.isPlayer) return 'You';
  return m.bloodTest ? `${m.bloodTest.verdict} T${pad(m.bloodTest.turn)}` : 'Unknown';
}

// A death report is a separate source from the reader's last direct sighting.
function contact(view: PlayerView, m: CrewDossier) {
  const report = view.deathReports.find(r => r.victimId === m.id);
  if (report) return { place: getRoomNameAt(report.location.pos), mark: 'Report T' + pad(report.turn) };
  if (m.inSight && m.pos) {
    return { place: getRoomNameAt(m.pos), mark: m.isPlayer ? '' : m.inReach ? 'In reach' : 'Sight only' };
  }
  const fix = m.lastSeen;
  if (!fix) return { place: 'Unseen', mark: '' };
  return { place: getRoomNameAt(fix.pos), mark: 'Last T' + pad(fix.turn), searched: fix.searched };
}

export function createManifest(open: (id: CrewId) => void) {
  const body = document.getElementById('crew') as HTMLTableSectionElement;
  const count = document.getElementById('count')!;

  function makeRow(id: CrewId) {
    const row = body.insertRow();
    const name = action('', () => open(id), 'file');
    name.id = 'crew-' + id;
    name.className = 'name';
    const photo = el('span', '', 'photo');
    photo.setAttribute('aria-hidden', 'true');
    portrait(photo, id);
    const label = el('span');
    name.append(photo, label);
    row.insertCell().append(name);
    const hp = row.insertCell(), location = row.insertCell(), points = row.insertCell(), state = row.insertCell();
    location.id = 'where-' + id;
    state.id = 'status-' + id;
    name.setAttribute('aria-describedby', location.id + ' ' + state.id);
    return { id, row, label, hp, location, points, state };
  }

  // Keep the file buttons mounted when the reader advances with the keyboard.
  let rows: ReturnType<typeof makeRow>[] = [];
  function draw(view: PlayerView, labelFor: (m: CrewDossier) => string) {
    const { crew } = view;
    count.textContent = `${crew.filter(m => m.alive).length} / ${crew.length} alive`;
    if (rows.length !== crew.length || crew.some((m, i) => m.id !== rows[i]!.id)) {
      body.replaceChildren();
      rows = crew.map(m => makeRow(m.id));
    }
    crew.forEach((m, i) => {
      const { row, label, hp, location, points, state } = rows[i]!;
      const { place, mark, searched } = contact(view, m);
      row.className = !m.alive ? 'dead' : m.isPlayer || m.exposed || m.restrained ? 'highlight' : '';
      row.title = [m.role, place, mark, searched && 'Trail searched', m.pos && position(m.pos)].filter(Boolean).join(' / ');
      row.toggleAttribute('data-exposed', m.alive && m.exposed);
      label.textContent = labelFor(m);
      hp.textContent = m.hp === null ? '—' : `${m.hp}/${m.maxHp}`;
      location.textContent = place;
      if (mark) location.append(' ', el('small', mark));
      if (searched) location.append(' ', el('small', 'Searched'));
      points.textContent = m.isPlayer ? '—' : String(m.evidenceScore);
      state.textContent = status(m);
      const test = m.bloodTest;
      if (test && (m.restrained || m.exposed || !m.alive)) {
        state.append(' ', el('small', test.verdict + ' T' + pad(test.turn)));
      }
    });
  }
  function rename(id: CrewId, text: string) {
    const entry = rows.find(r => r.id === id);
    if (entry) entry.label.textContent = text;
  }
  return { draw, rename };
}
