import type { Sprite } from './cast';
import type { Box } from './nameplates';

// The station camera stops at a wall. Even in follow mode, a coat can
// end up near any edge. Move only the inert map and its light layer
// while the sheet is open. Leave the walking camera and picking alone.
export function createFraming(canvas: HTMLCanvasElement, read: () => { cast: Sprite[]; focus: string },
  repaintTags: () => void) {
  const panel = document.getElementById('field-sheet') as HTMLDialogElement;
  const stage = document.getElementById('field-stage')!;
  let covered: Box[] = [];
  function compose() {
    if (!panel.open || panel.dataset.page === 'intro') return;
    const map = stage.getBoundingClientRect();
    const sheet = panel.getBoundingClientRect();
    const side = sheet.left > map.left + map.width / 2;
    const span = side ? map.width : map.height;
    const space = side ? sheet.left - map.left : sheet.top - map.top;
    const overlap = span - space;

    const { cast, focus } = read();
    const me = cast.find(s => s.actor.isPlayer);
    const scale = span / (side ? canvas.width : canvas.height);
    function fit(group: Sprite[]) {
      const start = Math.min(...group.map(s => side ? s.x - 45*s.size : s.y - 80*s.size)) * scale;
      const end = Math.max(...group.map(s => side ? s.x + 45*s.size : s.y + 48*s.size)) * scale;
      return { start, end };
    }
    function lift() {
      if (canvas.hidden) {
        const cell = stage.querySelector('#grid .player')?.getBoundingClientRect();
        const grid = stage.querySelector('#grid')?.getBoundingClientRect();
        if (!cell || !grid) return 0;
        // Measure from the grid itself so a previous lift cancels out.
        const end = side ? (span - grid.width)/2 + cell.right - grid.left
          : (span - grid.height)/2 + cell.bottom - grid.top;
        return Math.max(0, Math.min(overlap, end + 30 - space));
      }
      if (!me) return 0;
      const person = cast.find(s => s.actor.id === focus && s.actor.inReach);
      const group = cast.filter(s => s === me || s.actor.inReach);
      for (const shot of [group, person ? [me, person] : [me], [me]]) {
        const { start, end } = fit(shot);
        if (end - start > space - 8 && shot.length > 1) continue;
        // Leave room for a label and keep a little scenery behind it.
        const margin = Math.min(side ? 28 : 64, (space - end + start) / 2);
        return Math.max(0, Math.min(overlap, start - 4, end + margin - space));
      }
      return 0;
    }
    const offset = space < 72 || overlap <= 0 ? 0 : Math.round(lift());
    if (!offset) stage.style.removeProperty('--lift');
    else stage.style.setProperty('--lift', side ? -offset + 'px 0' : '0 ' + -offset + 'px');
    // Names and temporary tags live on the canvas. Moving it under a dialog
    // also hides a strip along the opposite edge. Reserve both before
    // choosing a side for a tag, without changing the map's hit areas.
    if (canvas.hidden || !map.width || !map.height) return;
    const dx = side ? offset : 0, dy = side ? 0 : offset;
    const x = canvas.width/map.width, y = canvas.height/map.height;
    covered = [{
      left: (sheet.left-map.left+dx-3)*x, top: (sheet.top-map.top+dy-3)*y,
      right: (sheet.right-map.left+dx+3)*x, bottom: (sheet.bottom-map.top+dy+3)*y,
    }];
    if (offset) covered.push({ left: 0, top: 0,
      right: side ? (dx+3)*x : canvas.width, bottom: side ? canvas.height : (dy+3)*y });
    repaintTags();
  }
  panel.addEventListener('close', () => { if (!panel.open) repaintTags(); });
  window.addEventListener('resize', compose);
  if (typeof ResizeObserver === 'function') new ResizeObserver(compose).observe(panel);
  return { compose, covers: () => panel.open && panel.dataset.page !== 'intro' ? covered : [] };
}
