import type { CrewId } from '../sim/types';
import { portrait } from './cast';

export const byId = (id: string) => document.getElementById(id)!;
export const button = (id: string) => byId(id) as HTMLButtonElement;
export const check = (id: string) => byId(id) as HTMLInputElement;

export function write(node: HTMLElement, value = '') {
  if (node.textContent !== value) node.textContent = value;
}

export function story() {
  const details = document.createElement('div');
  details.className = 'story';
  function row(label: string, value: string) {
    const dt = document.createElement('b'), dd = document.createElement('span');
    dt.textContent = label;
    dd.textContent = value;
    details.append(dt, dd);
  }
  return { details, row };
}

export type Choice = {
  label: string;
  key: string;
  run: () => void;
  detail?: string;
  tone?: 'primary' | 'risk' | 'quiet';
  face?: CrewId;
};

export interface Page {
  kind: string;
  title: string;
  tag?: string;
  sub?: string;
  message?: string;
  tip?: string;
  face?: CrewId;
  extra?: Node;
  opponent?: CrewId;
  arrange?(menu: HTMLElement): void;
  choices: (Choice | undefined | false)[];
  back?: () => void;
  alert?: boolean;
  close?: string;
}

export function link(key: string, label: string, run: () => void,
  detail?: string, tone?: Choice['tone']): Choice {
  return { key, label, run, detail, tone };
}

function closestButton(list: HTMLButtonElement[], from: HTMLButtonElement, key: string) {
  const horizontal = key === 'ArrowLeft' || key === 'ArrowRight';
  const sign = key === 'ArrowUp' || key === 'ArrowLeft' ? -1 : 1;
  const rect = from.getBoundingClientRect();
  let best: HTMLButtonElement | undefined;
  let distance = Infinity;
  for (const option of list) {
    const to = option.getBoundingClientRect();
    const x = to.left - rect.left + (to.width - rect.width) / 2;
    const y = to.top - rect.top + (to.height - rect.height) / 2;
    const ahead = sign * (horizontal ? x : y);
    const across = Math.abs(horizontal ? y : x);
    if (ahead <= 0 || ahead < across / 2) continue;
    const score = ahead + across * 2;
    if (score < distance) { distance = score; best = option; }
  }
  return best;
}

// A single, keyboard-contained surface. Replace the entire list when a
// contact changes, so no pending press can carry over to another target.
export function createSheet(attend: (id?: CrewId, listening?: boolean) => void, frame: () => void) {
  const panel = byId('field-sheet') as HTMLDialogElement;
  const back = button('sheet-back');
  const exit = button('sheet-exit');
  const scroller = byId('sheet-scroll');
  const options = byId('sheet-options');
  const photo = byId('sheet-photo');
  const stage = byId('field-stage');
  let current: Page | undefined;
  let opener: HTMLElement | undefined;

  function close() {
    current = undefined;
    attend();
    if (panel.open) panel.close();
    stage.style.removeProperty('--lift');
    if (opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
    opener = undefined;
    options.replaceChildren();
    byId('sheet-extra').replaceChildren();
    for (const id of ['sheet-message', 'sheet-title', 'sheet-sub', 'sheet-tip', 'sheet-tag', 'sheet-outlook']) write(byId(id));
    photo.style.backgroundPosition = '';
    exit.hidden = true;
    delete panel.dataset.page;
  }
  function leave() {
    if (current?.kind === 'intro') return;
    if (current?.back) current.back();
    else close();
  }
  panel.oncancel = event => { event.preventDefault(); leave(); };
  back.onclick = leave;
  exit.onclick = close;

  // Match the visible choice grid, including a full-width primary action.
  // Leave range controls, browser shortcuts and the normal Tab order alone.
  panel.addEventListener('keydown', e => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || e.isComposing ||
        !(e.target instanceof HTMLButtonElement)) return;
    if (!['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const list = [...options.querySelectorAll<HTMLButtonElement>('button:enabled')];
    if (!list.length) return;
    e.preventDefault();
    const index = list.indexOf(e.target);
    let next: HTMLButtonElement | undefined;
    if (e.key === 'Home') next = list[0];
    else if (e.key === 'End') next = list.at(-1);
    else if (index < 0) next = e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? list.at(-1) : list[0];
    else if (current?.kind === 'travel') {
      // A room is a footprint, not a row number. Use the actual layout,
      // including a side column when the phone is rotated.
      next = closestButton(list, e.target, e.key);
      if (!next && e.key === 'ArrowUp') next = back;
    } else if (e.key === 'ArrowRight') next = list[index + 1];
    else if (e.key === 'ArrowLeft') next = list[index - 1];
    else {
      const row = list[index]!.offsetTop;
      const column = list[index]!.offsetLeft;
      const down = e.key === 'ArrowDown';
      const other = list.filter(b => down ? b.offsetTop > row : b.offsetTop < row);
      const nearest = down ? other[0] : other.at(-1);
      const choices = other.filter(b => b.offsetTop === nearest?.offsetTop);
      // A compact row of two can sit above three. When the edges
      // don't match, follow the current button's centre into that row.
      const centre = column + e.target.offsetWidth / 2;
      next = choices.find(b => b.offsetLeft === column)
        ?? choices.find(b => b.offsetLeft <= centre && b.offsetLeft + b.offsetWidth >= centre)
        ?? nearest;
      if (!down && !next && !back.hidden) next = back;
    }
    next?.focus();
  });

  function show(page: Page) {
    current = page;
    const speaking = page.kind === 'talk' || page.kind === 'more' || page.kind === 'draw';
    const speaker = speaking ? page.face : undefined;
    attend(speaker ?? page.opponent, !!speaker || page.kind === 'pair');
    panel.dataset.page = page.kind;
    panel.classList.toggle('urgent', !!page.alert);
    back.hidden = page.kind === 'intro';
    // A report can be several files deep. Keep Escape and Back
    // local and provide a direct exit unless the page has one.
    exit.hidden = !page.back || page.choices.some(item => item && item.run === close);
    write(back, page.close ?? (page.back ? '← Back' : 'Close'));
    write(byId('sheet-tag'), page.tag ?? 'Outpost 31');
    // The header goes inert while the sheet is open. Keep the current
    // warning beside the choice, even on a short phone display.
    const alert = byId('field-alert');
    write(byId('sheet-outlook'), alert.hidden || page.kind === 'intro' ? '' : alert.textContent ?? '');
    write(byId('sheet-title'), page.title);
    write(byId('sheet-sub'), page.sub);
    write(byId('sheet-message'), page.message);
    write(byId('sheet-tip'), page.tip);
    photo.hidden = !page.face;
    if (page.face) portrait(photo, page.face);
    byId('sheet-extra').replaceChildren(...page.extra ? [page.extra] : []);
    options.replaceChildren();
    for (const item of page.choices) {
      if (!item) continue;
      const option = document.createElement('button');
      option.dataset.pick = item.key;
      if (item.tone) option.dataset.tone = item.tone;
      if (item.face) {
        const image = document.createElement('span');
        image.className = 'photo';
        portrait(image, item.face);
        option.append(image);
      }
      const words = document.createElement('span');
      words.textContent = item.label;
      if (item.detail) {
        const detail = document.createElement('small');
        detail.textContent = item.detail;
        words.append(detail);
      }
      option.append(words);
      option.onclick = () => {
        if (panel.open && page === current && option.isConnected) item.run();
      };
      options.append(option);
    }
    page.arrange?.(options);
    if (!panel.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      panel.showModal();
    }
    (back.hidden ? options.querySelector('button') : back)?.focus({ preventScroll: true });
    panel.scrollTop = scroller.scrollTop = 0;
    frame();
  }
  return { show, close, get opened() { return panel.open; }, get kind() { return current?.kind; } };
}
