import type { Sprite } from './cast';

// The station camera stops at a wall. Even in follow mode, a coat can
// end up near any edge. Move only the inert map and its light layer
// while the sheet is open. Leave the walking camera and picking alone.
export function createFraming(canvas: HTMLCanvasElement, read: () => { cast: Sprite[]; focus: string }) {
  const panel = document.getElementById('field-sheet') as HTMLDialogElement;
  const stage = document.getElementById('field-stage')!;
  function compose() {
    if (!panel.open || panel.dataset.page === 'intro') return;
    const map = stage.getBoundingClientRect();
    const sheet = panel.getBoundingClientRect();
    const side = sheet.left > map.left + map.width / 2;
    const span = side ? map.width : map.height;
    const space = side ? sheet.left - map.left : sheet.top - map.top;
    const overlap = span - space;
    if (space < 72 || overlap <= 0) return stage.style.removeProperty('--lift');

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
    const offset = Math.round(lift());
    if (!offset) stage.style.removeProperty('--lift');
    else stage.style.setProperty('--lift', side ? -offset + 'px 0' : '0 ' + -offset + 'px');
  }
  window.addEventListener('resize', compose);
  if (typeof ResizeObserver === 'function') new ResizeObserver(compose).observe(panel);
  return compose;
}
