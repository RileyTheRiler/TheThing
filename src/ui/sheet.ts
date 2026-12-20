import type { CrewId } from '../sim/types';
import { portrait } from './cast';

export const byId = (id: string) => document.getElementById(id)!;
export const button = (id: string) => byId(id) as HTMLButtonElement;
export const check = (id: string) => byId(id) as HTMLInputElement;

export function write(node: HTMLElement, value = '') {
  if (node.textContent !== value) node.textContent = value;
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
  choices: (Choice | undefined | false)[];
  back?: () => void;
  alert?: boolean;
  close?: string;
}

export function link(key: string, label: string, run: () => void,
  detail?: string, tone?: Choice['tone']): Choice {
  return { key, label, run, detail, tone };
}

// A single, keyboard-contained surface. Replace the entire list when a
// contact changes, so no pending press can carry over to another target.
export function createSheet(attend: (id?: CrewId) => void) {
  const panel = byId('field-sheet') as HTMLDialogElement;
  const back = button('sheet-back');
  const scroller = byId('sheet-scroll');
  const options = byId('sheet-options');
  const photo = byId('sheet-photo');
  let current: Page | undefined;
  let opener: HTMLElement | undefined;

  function close() {
    current = undefined;
    attend();
    if (panel.open) panel.close();
    if (opener?.isConnected && opener.getClientRects().length) opener.focus({ preventScroll: true });
    opener = undefined;
    options.replaceChildren();
    byId('sheet-extra').replaceChildren();
    for (const id of ['sheet-message', 'sheet-title', 'sheet-sub', 'sheet-tip', 'sheet-tag']) write(byId(id));
    photo.style.backgroundPosition = '';
    delete panel.dataset.page;
  }
  function leave() {
    if (current?.kind === 'intro') return;
    if (current?.back) current.back();
    else close();
  }
  panel.oncancel = event => { event.preventDefault(); leave(); };
  back.onclick = leave;

  function show(page: Page) {
    current = page;
    attend(page.kind === 'talk' || page.kind === 'more' || page.kind === 'draw' ? page.face : undefined);
    panel.dataset.page = page.kind;
    panel.classList.toggle('urgent', !!page.alert);
    back.hidden = page.kind === 'intro';
    write(back, page.close ?? (page.back ? '← Back' : 'Close'));
    write(byId('sheet-tag'), page.tag ?? 'Outpost 31');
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
    if (!panel.open) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : undefined;
      panel.showModal();
    }
    (back.hidden ? options.querySelector('button') : back)?.focus({ preventScroll: true });
    panel.scrollTop = scroller.scrollTop = 0;
  }
  return { show, close, get opened() { return panel.open; }, get kind() { return current?.kind; } };
}
