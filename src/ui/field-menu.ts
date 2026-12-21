import type { FieldDesk } from './field-data';
import { chapter, stations } from './field-data';
import { button, check, byId, link } from './sheet';
import { pad } from './watch';
import { finalContact } from './encounter';
import { fieldTapes } from './field-tapes';
import { gameKeys } from './keys';

export function fieldMenu(desk: FieldDesk, openCrew: () => void, status: () => void, sightings: () => void) {
  const { read, show, close, leave } = desk;
  const sound = check('sound'), music = check('soundtrack'), volume = check('volume');
  const activate = (id: string) => leave(() => button(id).click());
  const station = activate('menu');
  const tapes = fieldTapes(desk, menu);
  const select = (i: number) => {
    const s = stations[i]!;
    close();
    desk.setup(s.id, s.preset, s.mode);
  };
  function intro() {
    const silent = music.disabled && sound.disabled;
    function begin() {
      close();
      button('field-act').focus({ preventScroll: true });
    }
    function enter() {
      if (!music.checked && !music.disabled) music.click();
      if (!sound.checked && !sound.disabled) sound.click();
      begin();
    }
    show({ kind: 'intro', tag: 'Outpost 31   /   Antarctica   /   1982',
      title: 'The Sick Rose',
      sub: 'First watch',
      message: 'Something here can pass for human. You’re MacReady, in orange. Who can you trust?',
      choices: [
        !silent && link('start', 'Play with sound', enter, 'Music and station cues', 'primary'),
        link('quiet', silent ? 'Play' : 'Play quietly', begin, undefined, silent ? 'primary' : undefined),
      ], tip: 'Drag the circle or hold an arrow to walk. The station waits while you read.' });
  }

  function soundMenu() {
    const slider = document.createElement('label');
    slider.className = 'field-volume';
    const control = document.createElement('input');
    const label = document.createElement('span');
    control.type = 'range';
    control.value = volume.value;
    control.disabled = volume.disabled;
    control.setAttribute('aria-label', 'Volume');
    label.textContent = 'Volume · ' + volume.value + '%';
    control.oninput = () => {
      volume.value = control.value;
      volume.dispatchEvent(new Event('input'));
      label.textContent = 'Volume · ' + volume.value + '%';
    };
    control.onchange = () => volume.dispatchEvent(new Event('change'));
    slider.append(label, control);
    const toggle = (id: string, label: string, source: HTMLInputElement) =>
      !source.disabled && link(id, label + ' · ' + (source.checked ? 'On' : 'Off'), () => {
        source.click();
        soundMenu();
        byId('sheet-options').querySelector<HTMLButtonElement>('[data-pick="' + id + '"]')?.focus();
      }, undefined, source.checked ? 'primary' : undefined);
    show({ kind: 'sound', title: 'Sound', back: menu, extra: slider,
      choices: [toggle('music', 'Music', music), toggle('sound', 'Effects', sound)],
      tip: byId('audio-status').textContent || 'Music changes when a fight breaks out. Sound starts off each time you open the game.' });
  }

  function basics() {
    show({ kind: 'basics', tag: 'Field guide', title: 'Getting started', back: menu,
      message: 'You wear orange. Tap a person to talk, or choose Talk. Ask where they were, then check their story. A contradiction is a lead.',
      sub: 'Find and eliminate the imitations.',
      tip: 'Every step and order lets the crew act. Reading and menus are free.',
      choices: [
        link('walk', 'Movement', () => show({ kind: 'guide', tag: 'Field guide', title: 'Getting around', back: basics,
          message: read().walking
            ? 'Drag the centre of the pad, hold an arrow, or tap lit floor. Choose Go to for longer walks. Sightings and alerts interrupt the walk. Tap anywhere to stop.'
            : 'Tap an arrow to take a step. Turn on Continuous walk in Station to walk to a destination.',
          tip: 'An unlocked door can swing shut behind you. You can choose to stop at every closed door in Station.',
          choices: [link('station', 'Station', station)] })),
        link('sample', 'Testing', () => show({ kind: 'guide', tag: 'Field guide', title: 'The wire', back: basics,
          message: 'Talk to someone. Choose More actions, then Test a sample. Stay close, heat the wire and apply it. A positive reaction exposes an imitation.',
          tip: 'A negative result only clears that person at the time of the test.',
          choices: [] })),
        link('help', 'Full manual', activate('help')),
      ] });
  }

  function choose() {
    const index = chapter(read());
    show({ kind: 'cases', tag: 'Independent incidents', title: 'Three watches',
      message: 'Each watch starts the station over. People and events can change.',
      back: menu, choices: [
        ...stations.map((s, i) => link('chapter-' + i, (i + 1) + ' · ' + s.title, () => {
          show({ kind: 'confirm', tag: 'Replace current watch?', title: s.title, back: choose,
            message: s.brief, choices: [
              link('replace', 'Start watch', () => select(i), 'Replaces the current watch', 'risk'),
              link('save', 'Save options', tapes),
            ] });
        }, i === index ? 'Current' : s.preset)),
        link('new', 'Custom incident', activate('open-setup')),
      ] });
  }
  function records() {
    show({
      kind: 'records', title: 'Casebook', tag: 'Investigation', back: menu,
      choices: [
        link('journal', 'Notebook', activate('journal'), 'Compare accounts'),
        link('log', 'Timeline', activate('ledger'), 'Review events'),
        link('traces', 'Traces', activate('traces'), 'Tracks and evidence'),
        link('map', 'Station plan', leave(() => desk.plan()), 'Rooms and routes'),
        link('sightings', 'Find crew', sightings, 'Last sightings'),
      ], tip: 'Reading takes no time. Use Crew files to write a private note.',
    });
  }
  function menu() {
    const data = read();
    const part = stations[chapter(data)];
    show({ kind: 'menu', tag: 'The Sick Rose', title: part?.title ?? 'On watch',
      sub: 'Incident ' + data.seed + ' · ' + data.preset + ' · T' + pad(data.view.turn),
      choices: [
        link('crew', 'Crew files', openCrew),
        link('records', 'Casebook', records),
        link('status', 'Readings', status),
        link('basics', 'How to play', basics),
        link('sound', 'Sound', soundMenu),
        link('tapes', 'Save & load', tapes),
        link('cases', 'Change watch', choose),
        link('station', 'Settings', station, 'Full terminal'),
      ],
      tip: gameKeys() && matchMedia('(any-hover:hover)').matches ? 'Arrows move between choices. Esc goes back.' : 'Reading and menus take no time.' });
  }

  function explain() {
    if (!read().view.ended) return;
    const moments = desk.playback();
    function page(i: number) {
      const current = moments[i];
      if (!current) return finish();
      const last = i === moments.length - 1;
      const { title, face, turn, known, then, truth } = current;
      const story = document.createElement('div');
      story.className = 'story';
      for (const [label, text] of [
        ['What you knew · T' + pad(then), known],
        ['Full record · T' + pad(turn), truth],
      ] as const) {
        const part = document.createElement('b'), fact = document.createElement('span');
        part.textContent = label;
        fact.textContent = text;
        story.append(part, fact);
      }
      show({
        kind: 'playback', tag: 'Debrief · ' + (i + 1) + ' of ' + moments.length,
        title, face, extra: story, back: i ? () => page(i - 1) : finish,
        choices: [
          link('forward', last ? 'End of watch' : 'Next moment', last ? finish : () => page(i + 1), undefined, 'primary'),
          link('tape', 'Review T' + pad(turn), leave(() => desk.replayAt(turn))),
          !last && link('finish', 'End of watch', finish),
        ],
      });
    }
    page(0);
  }

  function finish() {
    const data = read();
    if (!data.view.ended) return;
    const i = chapter(data);
    const next = i >= 0 ? stations[i + 1] : undefined;
    const final = finalContact(data);
    show({
      kind: 'closing', tag: i < 0 ? 'End of watch' : 'Watch ' + (i + 1) + ' of ' + stations.length,
      title: byId('verdict').textContent!, sub: byId('dispatch').textContent!,
      message: final, alert: data.view.endReason !== 'HUMANS_WIN', close: 'View map',
      choices: [
        link('last', 'What happened?', explain, 'Review key moments'),
        link('report', 'Full report', activate('review')),
        next && link('next', 'Next · ' + next.title, () => select(i + 1), 'New incident', 'primary'),
        link('replay', 'Try again', activate('replay')),
        !next && link('new', 'New watch', activate('new-watch'), undefined, 'primary'),
      ],
    });
  }
  return { intro, menu, finish, basics, soundMenu };
}
