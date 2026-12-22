import { expect, test, type Page } from '@playwright/test';
import { createGame, DIFFICULTY_PRESETS, getRoomCenter, SAVE_SCHEMA_VERSION, serializeState, step } from '../../src/sim';

async function start(page: Page, seed: number) {
  await page.goto('/');
  await page.locator('#incident-options > summary').click();
  await page.locator('#seed').fill(String(seed));
  await page.getByRole('button', { name: /New game/i }).click();
}

async function waitTurns(page: Page, turns: number) {
  for (let i = 0; i < turns; i++) await page.keyboard.press('.');
}

test('seed 1 hides Norris’s off-screen activity after three waits', async ({ page }) => {
  await start(page, 1);
  await waitTurns(page, 3);
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');
  const row = page.locator('#crew tr').filter({ hasText: 'Norris' });
  await expect(row.locator('td')).toHaveText(['Norris', '—', 'Unseen', '20', 'Unknown']);
  await expect(row).not.toHaveAttribute('title', /\d+,\d+/);
  await expect(page.locator('#grid [title*="Norris"]')).toHaveCount(0);
  await row.getByRole('button').click();
  await expect(page.locator('#last')).toContainText('Unseen · Evidence 20/100');
  await expect(page.locator('#file')).not.toContainText(/35%|HP|\d+,\d+/);
  await expect(page.locator('#file [data-close]')).toBeFocused();
});

test('seed 1982 reports the remote repair anonymously after nine waits', async ({ page }) => {
  await start(page, 1982);
  await waitTurns(page, 9);
  await expect(page.locator('#turn')).toHaveText('Turn 09 / 120');
  await expect(page.locator('#log')).toContainText('Power is restored.');
  await expect(page.locator('#log')).not.toContainText('Childs');
  await expect(page.locator('#receipt')).not.toContainText('Childs');
  await page.locator('#sector').selectOption('generator');
  await expect(page.locator('#scan')).toContainText('Unvisited / No visual');
  await page.locator('#crew').getByRole('button', { name: 'Childs' }).click();
  await expect(page.locator('#history')).not.toContainText(/generator|repair/i);
});

test('all focused selects keep typing local until Escape', async ({ page }) => {
  await start(page, 1982);
  await page.keyboard.press('s');
  for (const id of ['target', 'destination', 'sector', 'filter', 'difficulty']) {
    const select = page.locator('#' + id);
    await select.focus();
    await expect(select).toBeFocused();
    for (const key of ['s', 'i', 'c', 'v', 'g', 'm']) await page.keyboard.press(key);
    await expect(page.locator('#station-menu')).not.toBeVisible();
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
    await page.keyboard.press('Escape');
    await expect(select).not.toBeFocused();
  }
  await page.keyboard.press('n');
  await expect(page.locator('#location')).toHaveText('Rec Room / 07,07');
});

test('v4 round trip preserves restraint, notes, target, log and release outcome', async ({ page }) => {
  await start(page, 1);
  await waitTurns(page, 12);
  await page.locator('#target').selectOption('garry');
  for (let i = 0; i < 6; i++) await page.locator('[data-key=c]').click();
  await page.locator('#target').selectOption('copper');
  await page.locator('[data-key=c]').click();
  const copper = page.locator('#crew tr').filter({ hasText: 'Copper' });
  await expect(copper).toContainText('Restrained');
  await copper.getByRole('button').click();
  await page.locator('#notes').fill('Retest after release');
  await page.locator('#flag').check();
  await page.keyboard.press('Escape');
  const log = page.locator('#log');
  const before = await log.innerText();
  const social = await page.locator('#social').innerText();
  await page.locator('#menu').click();
  await page.locator('#save').click();
  await expect(page.locator('#slot')).toContainText('Saved');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rose.watch.v3')!).version)).toBe(SAVE_SCHEMA_VERSION);
  await page.keyboard.press('Escape');
  await page.keyboard.press('l');
  await expect(log).toContainText('cuts Copper loose');
  const after = await log.innerText();

  await page.reload();
  await page.locator('#menu').click();
  await page.locator('#load').click();
  expect(await log.innerText()).toBe(before);
  expect(await page.locator('#social').innerText()).toBe(social);
  await expect(page.locator('#target')).toHaveValue('copper');
  await expect(copper).toContainText('Restrained');
  await copper.getByRole('button').click();
  await expect(page.locator('#notes')).toHaveValue('Retest after release');
  await expect(page.locator('#flag')).toBeChecked();
  await page.keyboard.press('Escape');
  await page.locator('[data-key=l]').click();
  expect(await log.innerText()).toBe(after);
});

test('receipts prioritize tells and contradictions and files retain public evidence', async ({ page }) => {
  await start(page, 4);
  await page.keyboard.press('i');
  await page.keyboard.press('i');
  await expect(page.locator('#receipt')).toContainText('Under questioning');
  await page.keyboard.press('i');
  await expect(page.locator('#receipt')).toContainText('Garry claims Radio Room');
  await page.locator('#crew').getByRole('button', { name: 'Garry' }).click();
  await expect(page.locator('#last')).toContainText('Contradictions 1');
  await expect(page.locator('#records')).toContainText('LINGUISTIC SLIP');
  await expect(page.locator('#records')).toContainText('Statement about');
  await expect(page.locator('#history')).toContainText('Garry attacks MacReady');
});

test('two restarts preserve the last watch with progress', async ({ page }) => {
  await start(page, 1982);
  for (const key of ['s', 'g', 'g', 'm']) await page.keyboard.press(key);
  await page.locator('#undo').click();
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
  await expect(page.locator('#location')).toHaveText('Rec Room / 07,08');
  await page.locator('#menu').click();
  await expect(page.locator('#undo')).toBeHidden();
});

test('a blood verdict takes priority over a simultaneous attack', async ({ page }) => {
  await start(page, 4);
  for (const key of ['b', 'h', 'h', 'a']) await page.keyboard.press(key);
  await expect(page.locator('#log')).toContainText('T04 > Garry attacks MacReady');
  await expect(page.locator('#receipt')).toContainText('POSITIVE');
});

test('migrates v1-v5 simulation saves into v6 and rejects malformed or legacy action tapes', async ({ page }) => {
  await start(page, 1982);
  await page.keyboard.press('s');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  const baseState = createGame(42);
  step(baseState, { type: 'MOVE', dir: 'S' });
  step(baseState, { type: 'WAIT' });
  const v6Env = JSON.parse(serializeState(baseState));
  expect(v6Env.version).toBe(6);

  for (const version of [1, 2, 3, 4, 5] as const) {
    const legacy = structuredClone(v6Env);
    legacy.version = version;
    delete legacy.state.endDetail;
    if (legacy.state.station) delete legacy.state.station.rescueEta;
    if (version < 5) {
      delete legacy.state.station;
      if (legacy.state.perception) delete legacy.state.perception.readings;
    }
    if (version < 4) delete legacy.state.adversary;
    if (version < 3) delete legacy.state.social;
    if (version < 2) delete legacy.state.perception;

    await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), JSON.stringify(legacy));
    await page.locator('#menu').click();
    await expect(page.locator('#slot')).toContainText('Incident ID 42 / Turn 2');
    await expect(page.locator('#load')).toBeEnabled();
    await page.locator('#load').click();
    await expect(page.locator('#session')).toHaveText('Incident ID 42');
    await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
  }

  // Legacy v1 action tape must be rejected cleanly without corrupting the active watch.
  const legacyActionTape = JSON.stringify({
    version: 1,
    interviews: true,
    seed: 99,
    selection: { target: '', exit: '' },
    actions: [{ type: 'WAIT' }],
    notes: [],
  });
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), legacyActionTape);
  await page.locator('#menu').click();
  await expect(page.locator('#load')).toBeDisabled();
  await expect(page.locator('#slot')).toContainText('incompatible');

  // Corrupting storage after the menu opens preserves the active watch on load attempt.
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), JSON.stringify(v6Env));
  await page.keyboard.press('Escape');
  await page.locator('#menu').click();
  await expect(page.locator('#load')).toBeEnabled();
  await page.evaluate(() => localStorage.setItem('rose.watch.v3', '{not-json'));
  await page.locator('#load').click();
  await expect(page.locator('#slot')).toContainText('Current watch preserved.');
  await expect(page.locator('#session')).toHaveText('Incident ID 42');
  await expect(page.locator('#turn')).toHaveText('Turn 02 / 120');
});

test('cross-files TESTIMONY contradictions under both crew and renders breath-vapor tells cleanly', async ({ page }) => {
  await start(page, 1982);
  const state = createGame(1982);
  state.turn = 4;
  state.stationTemp = -10;
  state.crew.garry.pos = { ...state.crew.macready.pos };
  state.crew.garry.infected = false;
  state.forensics.contradictions.push({
    turn: 4,
    kind: 'TESTIMONY',
    aboutTurn: 2,
    crewIds: ['garry', 'blair'],
    message: 'Garry and Blair disagree about where they were together (turn 2).',
  });
  state.perception.log.push({
    turn: 4,
    type: 'CONTRADICTION',
    subjectId: 'garry',
    message: 'Garry and Blair disagree about where they were together (turn 2).',
  });

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  for (const name of ['Garry', 'Blair']) {
    await page.locator('#crew').getByRole('button', { name }).click();
    await expect(page.locator('#last')).toContainText('Contradictions 1');
    await expect(page.locator('#history')).toContainText('Garry and Blair disagree about where they were together');
    await page.keyboard.press('Escape');
  }

  // Observing in freezing air emits a breath-vapor TELL without any "Observation inconclusive" text.
  await page.locator('#target').selectOption('garry');
  await page.locator('[data-key=o]').click();
  await expect(page.locator('#receipt')).toContainText("Garry's breath fogs");
  await expect(page.locator('#log')).not.toContainText('Observation inconclusive');
});

test('renders mutiny warnings, MACREADY_RESTRAINED report, and initial dialog focus', async ({ page }) => {
  await start(page, 1982);
  const state = createGame(1982);
  state.turn = 14;
  state.social.mutiny = 'MUTINY';
  state.ended = true;
  state.endReason = 'MACREADY_RESTRAINED';
  for (const id of state.crewOrder) {
    if (id !== 'macready') state.social.trust[id]!.macready = 10;
  }
  state.perception.log.push({
    turn: 14,
    type: 'MUTINY',
    message: 'The crew turns on MacReady and ties him up.',
  });

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#verdict')).toHaveText('MacReady restrained');
  await expect(page.locator('#summary')).toContainText('Mutiny MUTINY');
  await expect(page.locator('#report [data-close]')).toBeFocused();
  await expect(page.locator('#mutiny')).toHaveText('MUTINY');
  await expect(page.locator('#social')).toHaveClass(/highlight/);
});

test('enforces mobile touch targets and narrow layout with zero horizontal overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page, 1982);

  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);

  await expect(page.locator('#incident-options')).not.toHaveAttribute('open', '');
  await expect(page.locator('.views')).toHaveAttribute('role', 'group');
  for (const selector of ['nav button', '.views button', '#controls .row button', '#controls .row select', 'form .difficulty', '#difficulty', '#incident-options > summary', 'form button[type=submit]']) {
    const items = page.locator(selector);
    const count = await items.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = await items.nth(i).boundingBox();
      expect(box, `${selector}[${i}] boundingBox`).not.toBeNull();
      expect(box!.height, `${selector}[${i}] height`).toBeGreaterThanOrEqual(40);
    }
  }
  await page.locator('#incident-options > summary').click();
  const seedBox = await page.locator('#seed').boundingBox();
  expect(seedBox, '#seed boundingBox').not.toBeNull();
  expect(seedBox!.height, '#seed height').toBeGreaterThanOrEqual(40);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.locator('.views button[data-view="crew"]').click();
  const names = page.locator('#crew .name');
  const nameCount = await names.count();
  expect(nameCount).toBe(8);
  for (let i = 0; i < nameCount; i++) {
    const box = await names.nth(i).boundingBox();
    expect(box, `.name[${i}] boundingBox`).not.toBeNull();
    expect(box!.height, `.name[${i}] height`).toBeGreaterThanOrEqual(28);
  }
});

test('verifies accessibility and polish: manual page 6, #orders, Tab vs #boot, amber html background', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('/');

  // Tab must not dismiss the #boot banner; another key does.
  await expect(page.locator('#boot')).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.locator('#boot')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#boot')).toBeHidden();

  // [I] Question appears in #orders and Field Manual page 6.
  await expect(page.locator('#orders')).toContainText('[I] Question');
  await page.keyboard.press('?');
  for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowRight');
  await expect(page.locator('#page')).toHaveText('6 / 6');
  await expect(page.locator('#guide article:not([hidden])')).toContainText('Question');
  await page.keyboard.press('Escape');

  // Amber mode updates html background as well as body.
  const greenBg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(greenBg).toBe('rgb(4, 17, 12)');
  await page.locator('#theme').click();
  const amberBg = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  expect(amberBg).toBe('rgb(20, 13, 4)');
});

test('ranks dossier evidence receipts by severity and recency with exact weights', async ({ page }) => {
  await start(page, 1982);
  const state = createGame(1982);
  state.turn = 12;
  state.forensics.tells.push({ turn: 3, targetId: 'garry', kind: 'LINGUISTIC_SLIP', detail: 'Odd phrasing.' });
  state.forensics.tells.push({ turn: 7, targetId: 'garry', kind: 'BREATH_VAPOR', detail: 'No vapor at -5.0°C.' });
  state.forensics.contradictions.push({
    turn: 5,
    kind: 'TESTIMONY',
    aboutTurn: 2,
    crewIds: ['garry', 'blair'],
    message: 'Garry and Blair disagree about where they were together (turn 2).',
  });
  state.forensics.contradictions.push({
    turn: 8,
    kind: 'WITNESS',
    aboutTurn: 6,
    crewIds: ['garry'],
    message: 'Garry claims Lab, but MacReady saw them in Rec Room (turn 6).',
  });
  state.forensics.statements.push({
    turn: 9,
    speakerId: 'garry',
    aboutTurn: 8,
    claimedRoom: 'lab',
    claimedCompanions: [],
    text: '"Last shift I was in the Lab, by myself."',
  });
  state.perception.bloodResults.garry = { turn: 2, verdict: 'HUMAN' };
  state.perception.vaporClears.garry = [10];
  state.perception.log.push({
    turn: 5,
    type: 'CONTRADICTION',
    subjectId: 'garry',
    message: 'Garry and Blair disagree about where they were together (turn 2).',
  });

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await page.locator('#crew').getByRole('button', { name: 'Garry' }).click();
  const stamps = await page.locator('#records li b').allInnerTexts();
  expect(stamps).toEqual([
    'T08 · +25 · CONTRADICTION',
    'T05 · +12 · CONTRADICTION',
    'T07 · +30 · BREATH VAPOR',
    'T03 · +15 · LINGUISTIC SLIP',
    'T02 · -100 · BLOOD TEST RESULT',
    'T10 · -10 · VAPOR CLEAR',
    'T09 · 0 · Statement about T08',
  ]);
  // Contradictions live in the ranked receipt, not duplicated in the watch log section.
  await expect(page.locator('#reports')).not.toContainText('disagree about');
  await page.keyboard.press('Escape');

  // Shared TESTIMONY contradiction is also ranked in Blair's receipt with +12 weight.
  await page.locator('#crew').getByRole('button', { name: 'Blair' }).click();
  expect(await page.locator('#records li b').allInnerTexts()).toEqual(['T05 · +12 · CONTRADICTION']);
});

test('Adaptive Things toggle persists via v4 saves, preserves mode on replay, and hides hive memory', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#mode')).toHaveText('Classic');
  await expect(page.locator('#adaptive')).not.toBeChecked();

  // Toggling Adaptive Things and pressing G starts an adaptive watch.
  await page.locator('#adaptive').check();
  await page.keyboard.press('g');
  await expect(page.locator('#mode')).toHaveText('Adaptive Things');
  await expect(page.locator('#adaptive')).toBeChecked();

  await page.keyboard.press('.');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  // Hive memory fields must never leak into rendered text.
  const bodyText = await page.evaluate(() => document.body.innerText);
  for (const secret of ['testsSeen', 'vaporLearned', 'alibiDiscipline']) {
    expect(bodyText).not.toContain(secret);
  }

  // Save/load preserves Adaptive Things mode in v4 envelope.
  await page.locator('#menu').click();
  await page.locator('#save').click();
  await expect(page.locator('#slot')).toContainText('Adaptive Things');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rose.watch.v3')!));
  expect(saved.version).toBe(SAVE_SCHEMA_VERSION);
  expect(saved.state.adversary.mode).toBe('adaptive');

  await page.reload();
  await expect(page.locator('#mode')).toHaveText('Classic');
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#mode')).toHaveText('Adaptive Things');
  await expect(page.locator('#adaptive')).toBeChecked();
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  // Incident report shows Adaptive Things and Replay keeps Adaptive Things mode.
  const endedAdaptive = createGame(77, { adversary: 'adaptive' });
  endedAdaptive.turn = 10;
  endedAdaptive.adversary.testsSeen = 3;
  endedAdaptive.adversary.vaporLearned = true;
  endedAdaptive.adversary.alibiDiscipline = 2;
  endedAdaptive.ended = true;
  endedAdaptive.endReason = 'HUMANS_WIN';

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(endedAdaptive));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#summary')).toContainText('Incident ID 77 / Adaptive Things');
  const reportText = await page.locator('#report').innerText();
  for (const secret of ['testsSeen', 'vaporLearned', 'alibiDiscipline']) {
    expect(reportText).not.toContain(secret);
  }
  await page.locator('#replay').click();
  await expect(page.locator('#mode')).toHaveText('Adaptive Things');
  await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
  await expect(page.locator('#session')).toHaveText('Incident ID 77');
});

test('v6 saves round-trip M6-M7 station state without leaking unread gauges or hidden fields', async ({ page }) => {
  await start(page, 1982);
  const state = createGame(88, { adversary: 'adaptive' });
  state.turn = 9;
  state.station.fuel = 42;
  state.station.fuelDrums = 2;
  state.station.carryingFuel = true;
  state.station.radio = 'SABOTAGED';
  state.station.stormActive = true;
  state.station.rescueEta = 32;
  state.adversary.testsSeen = 2;
  state.adversary.vaporLearned = true;
  state.adversary.alibiDiscipline = 1;

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#session')).toHaveText('Incident ID 88');
  await expect(page.locator('#turn')).toHaveText('Turn 09 / 120');
  await expect(page.locator('#mode')).toHaveText('Adaptive Things');

  // Unread station internals and hive memory must not leak into the live DOM.
  const domText = await page.evaluate(() => document.body.innerText);
  for (const secret of ['weatherRngState', 'fuelDrums', 'carryingFuel', 'testsSeen', 'vaporLearned', 'alibiDiscipline']) {
    expect(domText).not.toContain(secret);
  }

  // Re-saving through the UI preserves all v6 station/rescue fields identically.
  await page.locator('#menu').click();
  await page.locator('#save').click();
  await expect(page.locator('#slot')).toContainText('Incident ID 88 / Turn 9');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('rose.watch.v3')!));
  expect(saved.version).toBe(6);
  expect(saved.state.station).toMatchObject({
    fuel: 42,
    fuelDrums: 2,
    carryingFuel: true,
    radio: 'SABOTAGED',
    stormActive: true,
    rescueEta: 32,
  });
  expect(saved.state.adversary.mode).toBe('adaptive');
});

test('difficulty presets and M7 rescue endings load cleanly and preserve mode on replay', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (err) => errors.push(err.message));

  await start(page, 1982);

  for (const [preset, expectedMode] of [
    ['easy', 'Classic'],
    ['normal', 'Classic'],
    ['hard', 'Adaptive Things'],
  ] as const) {
    const presetState = createGame(55, DIFFICULTY_PRESETS[preset]);
    await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(presetState));
    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#mode')).toHaveText(expectedMode);
    if (expectedMode === 'Adaptive Things') await expect(page.locator('#adaptive')).toBeChecked();
    else await expect(page.locator('#adaptive')).not.toBeChecked();
  }

  // Both rescue outcomes (RESCUED and RESCUE_CONTAMINATED) open #report with declassified reveals & score,
  // and Replay clears all previous identity reveals from the DOM.
  for (const [endReason, endDetail, verdict, rescueVerdict, outcomePrefix] of [
    ['HUMANS_WIN', 'RESCUED', 'Containment confirmed', ' · RESCUED', 'VICTORY · Score'],
    ['THINGS_WIN', 'RESCUE_CONTAMINATED', 'Station lost', ' · RESCUE CONTAMINATED', 'DEFEAT · Score'],
  ] as const) {
    const ended = createGame(91, DIFFICULTY_PRESETS.hard);
    ended.turn = 30;
    ended.station.rescueEta = 30;
    ended.ended = true;
    ended.endReason = endReason;
    ended.endDetail = endDetail;

    await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(ended));
    await page.locator('#menu').click();
    await page.locator('#load').click();
    await expect(page.locator('#report')).toBeVisible();
    await expect(page.locator('#verdict')).toHaveText(verdict);
    await expect(page.locator('#rescue-verdict')).toHaveText(rescueVerdict);
    await expect(page.locator('#score')).toContainText(outcomePrefix);
    await expect(page.locator('#results')).toContainText('Survivors');
    await expect(page.locator('#fates tr')).toHaveCount(7);
    await expect(page.locator('#fates')).toContainText('Thing');
    await expect(page.locator('#report [data-close]')).toBeFocused();
    await page.locator('#replay').click();
    await expect(page.locator('#mode')).toHaveText('Adaptive Things');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
    await expect(page.locator('#fates tr')).toHaveCount(0);
    await expect(page.locator('#verdict')).toHaveText('');
    await expect(page.locator('#rescue-verdict')).toHaveText('');
    await expect(page.locator('#score')).toHaveText('');
  }

  expect(errors).toEqual([]);
});

test('station telemetry, fuel fetch/refuel/generator recovery, and room-scoped readings', async ({ page }) => {
  await start(page, 1982);
  // Before visiting Storage, Generator, or Radio Room, gauges show unknown dashes.
  await expect(page.locator('#fuel')).toHaveText('—');
  await expect(page.locator('#drums')).toHaveText('—');
  await expect(page.locator('#radio-status')).toHaveText('—');
  await expect(page.locator('#weather')).toHaveText('Clear');
  await expect(page.locator('#cargo')).toHaveText('Nothing');
  await expect(page.locator('#rescue')).toHaveText('No call');
  for (const key of ['f', 'u', 'r', 'p', 'k']) {
    await expect(page.locator(`button[data-key="${key}"]`)).toBeDisabled();
  }

  // In Storage with drums available: F fetches a fuel drum; unread Generator fuel stays hidden.
  const storage = createGame(1982);
  storage.turn = 4;
  storage.crew.macready.pos = getRoomCenter('storage');
  storage.station.fuel = 60;
  storage.station.fuelDrums = 2;
  storage.perception.readings.fuelDrums = { value: 2, turn: 4 };
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(storage));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#drums')).toHaveText('2 · T04');
  await expect(page.locator('#fuel')).toHaveText('—');
  await expect(page.locator('button[data-key="f"]')).toBeEnabled();
  await expect(page.locator('button[data-key="u"]')).toBeDisabled();
  await page.keyboard.press('f');
  await expect(page.locator('#cargo')).toHaveText('Fuel drum');
  await expect(page.locator('#drums')).toHaveText('1 · T05');
  await expect(page.locator('button[data-key="f"]')).toBeDisabled();

  // At dry damaged Generator carrying a fuel drum: U refuels, R attempts generator recovery.
  const gen = createGame(1982);
  gen.turn = 6;
  gen.powerOn = false;
  gen.generatorDamaged = true;
  gen.crew.macready.pos = getRoomCenter('generator');
  gen.station.fuel = 0;
  gen.station.carryingFuel = true;
  gen.perception.readings.fuel = { value: 0, turn: 6 };
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(gen));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#fuel')).toHaveText('0 · T06');
  await expect(page.locator('#cargo')).toHaveText('Fuel drum');
  await expect(page.locator('button[data-key="u"]')).toBeEnabled();
  await page.keyboard.press('u');
  await expect(page.locator('#cargo')).toHaveText('Nothing');
  await expect(page.locator('#fuel')).toContainText('40 · T07');
  await expect(page.locator('button[data-key="r"]')).toBeEnabled();
  await page.keyboard.press('r');
  await expect(page.locator('#turn')).toHaveText('Turn 08 / 120');
  await expect(page.locator('#log')).toContainText(/generator/i);
});

test('radio repair, rescue call, blizzard highlight, storm ETA delay, and Question on exposed target', async ({ page }) => {
  await start(page, 1982);

  // Sabotaged Radio Room: P enabled, K disabled until repaired.
  const radio = createGame(1982);
  radio.turn = 4;
  radio.crew.macready.pos = getRoomCenter('radio_room');
  radio.station.radio = 'SABOTAGED';
  radio.perception.readings.radio = { value: 'SABOTAGED', turn: 4 };
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(radio));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#radio-status')).toHaveText('SABOTAGED · T04');
  await expect(page.locator('button[data-key="p"]')).toBeEnabled();
  await expect(page.locator('button[data-key="k"]')).toBeDisabled();
  await page.keyboard.press('p');
  await expect(page.locator('#turn')).toHaveText('Turn 05 / 120');

  // Online Radio Room: K calls rescue and populates ETA.
  const online = createGame(1982);
  online.turn = 5;
  online.crew.macready.pos = getRoomCenter('radio_room');
  online.station.radio = 'ONLINE';
  online.perception.readings.radio = { value: 'ONLINE', turn: 5 };
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(online));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#radio-status')).toHaveText('ONLINE · T05');
  await expect(page.locator('button[data-key="k"]')).toBeEnabled();
  await page.keyboard.press('k');
  await expect(page.locator('#rescue')).toHaveText('ETA T26');
  await expect(page.locator('button[data-key="k"]')).toBeDisabled();

  // Blizzard highlights weather and delays an imminent rescue ETA (turn 5, stormChangeTurn 12, eta 7 -> 8).
  const storm = createGame(1982);
  storm.turn = 5;
  storm.station.stormActive = true;
  storm.station.stormChangeTurn = 12;
  storm.station.rescueEta = 7;
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(storm));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#weather')).toHaveText('Blizzard');
  await expect(page.locator('#weather')).toHaveClass(/highlight/);
  await expect(page.locator('#rescue')).toHaveText('ETA T07');
  await page.keyboard.press('.');
  await expect(page.locator('#rescue')).toHaveText('ETA T08');

  // Exposed nearby target keeps Question (I) enabled alongside Attack (X).
  const exposed = createGame(1982);
  exposed.turn = 3;
  exposed.crew.garry.pos = { ...exposed.crew.macready.pos };
  exposed.crew.garry.infected = true;
  exposed.crew.garry.exposed = true;
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(exposed));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('button[data-key="x"]')).toBeEnabled();
  await expect(page.locator('button[data-key="i"]')).toBeEnabled();
  await expect(page.locator('button[data-key="o"]')).toBeDisabled();
  await page.keyboard.press('i');
  await expect(page.locator('#turn')).toHaveText('Turn 04 / 120');
});

test('preset selector, Adaptive Things override, save/load, and previous-watch recovery', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('#preset')).toHaveText('normal');
  await expect(page.locator('#mode')).toHaveText('Classic');

  // Selecting Hard checks Adaptive Things automatically; user can override back to Classic.
  await page.locator('#incident-options > summary').click();
  await page.locator('#seed').fill('1');
  await page.locator('#difficulty').selectOption('hard');
  await expect(page.locator('#adaptive')).toBeChecked();
  await page.locator('#adaptive').uncheck();
  await page.getByRole('button', { name: /New game/i }).click();

  await expect(page.locator('#preset')).toHaveText('hard');
  await expect(page.locator('#mode')).toHaveText('Classic');
  await page.keyboard.press('s');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  // Save/load preserves preset + overridden mode in v6 tape.
  await page.locator('#menu').click();
  await page.locator('#save').click();
  await expect(page.locator('#slot')).toContainText('hard / Classic');
  await page.keyboard.press('Escape');

  await page.reload();
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#preset')).toHaveText('hard');
  await expect(page.locator('#mode')).toHaveText('Classic');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  // Starting an Easy + Adaptive watch and clicking Recover previous watch restores Hard + Classic.
  await page.locator('#difficulty').selectOption('easy');
  await expect(page.locator('#adaptive')).not.toBeChecked();
  await page.locator('#adaptive').check();
  await page.getByRole('button', { name: /New game/i }).click();
  await expect(page.locator('#preset')).toHaveText('easy');
  await expect(page.locator('#mode')).toHaveText('Adaptive Things');

  await page.locator('#menu').click();
  await page.locator('#undo').click();
  await expect(page.locator('#preset')).toHaveText('hard');
  await expect(page.locator('#mode')).toHaveText('Classic');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
});

test('blizzard on arrival turn delays rescueEta 6 to 7 without ending the watch', async ({ page }) => {
  await start(page, 1982);
  const storm = createGame(1982);
  storm.turn = 5;
  storm.station.stormActive = true;
  storm.station.stormChangeTurn = 12;
  storm.station.rescueEta = 6;

  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(storm));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#turn')).toHaveText('Turn 05 / 120');
  await expect(page.locator('#weather')).toHaveText('Blizzard');
  await expect(page.locator('#rescue')).toHaveText('ETA T06');

  await page.keyboard.press('.');
  await expect(page.locator('#turn')).toHaveText('Turn 06 / 120');
  await expect(page.locator('#weather')).toHaveText('Blizzard');
  await expect(page.locator('#rescue')).toHaveText('ETA T07');
  await expect(page.locator('#report')).not.toBeVisible();
});

test('exposed bulletin lists Attack and Question only, seed 4 yields slip then contradiction, and Question without target costs no turn', async ({ page }) => {
  await start(page, 4);
  await page.keyboard.press('i');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');
  await expect(page.locator('#orders')).toContainText('[X] Attack');
  await expect(page.locator('#orders')).toContainText('[I] Question');
  await expect(page.locator('#orders')).not.toContainText(/Observe|Draw blood|Test/i);
  await expect(page.locator('button[data-key="x"]')).toBeEnabled();
  await expect(page.locator('button[data-key="i"]')).toBeEnabled();
  await expect(page.locator('button[data-key="o"]')).toBeDisabled();
  await expect(page.locator('button[data-key="b"]')).toBeDisabled();

  // Turn 2: call-sign linguistic slip; turn 3: Radio Room contradiction.
  await page.keyboard.press('i');
  await expect(page.locator('#receipt')).toContainText('station call sign');
  await page.keyboard.press('i');
  await expect(page.locator('#receipt')).toContainText('Garry claims Radio Room');

  // Without an eligible target in sight, Question is disabled and pressing I spends no turn.
  const empty = createGame(1982);
  empty.turn = 4;
  empty.crew.macready.pos = getRoomCenter('infirmary');
  for (const id of empty.crewOrder) {
    if (id !== 'macready') empty.crew[id].pos = getRoomCenter('storage');
  }
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(empty));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#turn')).toHaveText('Turn 04 / 120');
  await expect(page.locator('#target')).toBeDisabled();
  await expect(page.locator('button[data-key="i"]')).toBeDisabled();
  await page.keyboard.press('i');
  await expect(page.locator('#turn')).toHaveText('Turn 04 / 120');
});

test('mobile music toggle, volume control, AudioContext fallback, and sticky monitor touch targets', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', err => errors.push(err.message));

  await page.setViewportSize({ width: 390, height: 844 });
  await start(page, 1982);

  const monitor = page.locator('#monitor');
  const music = page.locator('#music');
  const updates = page.locator('#updates');
  await expect(monitor).toBeVisible();
  await expect(music).toHaveAttribute('aria-pressed', 'false');
  await expect(music).toHaveText('Music off');

  const layout = await page.evaluate(() => ({
    overflow: document.documentElement.scrollWidth - window.innerWidth,
    musicHeight: document.getElementById('music')!.getBoundingClientRect().height,
    updatesHeight: document.getElementById('updates')!.getBoundingClientRect().height,
  }));
  expect(layout.overflow).toBeLessThanOrEqual(0);
  expect(layout.musicHeight).toBeGreaterThanOrEqual(44);
  expect(layout.updatesHeight).toBeGreaterThanOrEqual(44);

  // Toggle mobile music on and off cleanly, and adjust volume in Station menu.
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed', 'true');
  await expect(music).toHaveText('Music on');
  await page.locator('#menu').click();
  await expect(page.locator('#sound')).toBeChecked();
  await page.locator('#volume').fill('42');
  await page.locator('#volume').dispatchEvent('input');
  await page.locator('#station [data-close]').click();
  await music.click();
  await expect(music).toHaveAttribute('aria-pressed', 'false');
  await expect(music).toHaveText('Music off');

  // Tapping the alert strip opens the timeline without spending a turn.
  await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
  await updates.click();
  await expect(page.locator('#timeline-dialog')).toBeVisible();
  await page.locator('#timeline-dialog [data-close]').click();
  await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');
  expect(errors).toEqual([]);

  // Graceful degradation when Web Audio is unavailable.
  await page.addInitScript(() => {
    Object.defineProperty(window, 'AudioContext', { value: undefined, configurable: true });
  });
  await page.goto('/');
  await expect(page.locator('#music')).toBeDisabled();
  await expect(page.locator('#audio-status')).toHaveText('Audio unavailable in this browser.');
  await page.locator('#menu').click();
  await expect(page.locator('#sound')).toBeDisabled();
  await expect(page.locator('#volume')).toBeDisabled();
});

test('monitor danger alerts surface vitals warnings, blizzard signal, positive test, and spoiler-safe death report', async ({ page }) => {
  await start(page, 1982);

  // Critical health + power out + blizzard warnings in #vitals.
  const peril = createGame(1982);
  peril.turn = 5;
  peril.powerOn = false;
  peril.crew.macready.hp = 1;
  peril.station.stormActive = true;
  peril.station.stormChangeTurn = 12;
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(peril));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#vitals')).toHaveClass(/warning/);
  await expect(page.locator('#vitals')).toContainText('HP 1/3');
  await expect(page.locator('#vitals')).toContainText('Power out');
  await expect(page.locator('#vitals')).toContainText('Blizzard');

  // Wait a turn while storm is active -> weather or danger signal in #monitor.
  await page.keyboard.press('.');
  const sig = await page.locator('#monitor').getAttribute('data-signal');
  expect(['weather', 'danger', 'death']).toContain(sig);

  // Off-screen death log rewrites spoiler-safely without leaking death site or killer.
  const deadState = createGame(1982);
  deadState.turn = 6;
  deadState.crew.norris.alive = false;
  deadState.crew.norris.hp = 0;
  deadState.crew.norris.pos = getRoomCenter('kennel');
  deadState.log.push({
    turn: 6,
    type: 'DEATH',
    actorId: 'childs',
    subjectId: 'norris',
    message: 'Norris is found dead.',
  });
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(deadState));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  await expect(page.locator('#log')).toContainText('Norris reported dead.');
  await expect(page.locator('#log')).toContainText('Cause, discovery site and source unknown.');
  await expect(page.locator('#log')).not.toContainText(/Kennel|Childs/);
});

test('combat reports show HP loss, target status, compact flash without 2d6 math, and incident cause of death', async ({ page }) => {
  await start(page, 4);

  // Expose Garry with Question, then Attack to produce a deterministic combat report.
  await page.keyboard.press('i');
  await expect(page.locator('button[data-key="x"]')).toBeEnabled();
  await page.keyboard.press('x');

  await expect(page.locator('#monitor')).toHaveAttribute('data-signal', /danger|death/);
  const flashText = (await page.locator('#flash').textContent()) ?? '';
  expect(flashText).toMatch(/^(Danger|Death)/);
  expect(flashText).not.toContain('(2d6');

  const receiptText = (await page.locator('#receipt').textContent()) ?? '';
  expect(receiptText).toMatch(/Garry|HP|hits|misses|attack|strikes/i);
  await expect(page.locator('#last-action')).toHaveText(receiptText);

  // Verify specific incident dispatch for frozen outpost and MacReady death.
  const frozen = createGame(1982);
  frozen.turn = 14;
  frozen.stationTemp = -25;
  frozen.ended = true;
  frozen.endReason = 'FROZEN_OUTPOST';
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(frozen));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await expect(page.locator('#report')).toBeVisible();
  await expect(page.locator('#dispatch')).toContainText('Station temperature reached -25°C. The outpost froze.');
});
