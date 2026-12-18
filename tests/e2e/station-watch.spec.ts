import { expect, test, type Page } from '@playwright/test';
import { createGame, SAVE_SCHEMA_VERSION, serializeState, step } from '../../src/sim';

async function start(page: Page, seed: number) {
  await page.goto('/');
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
  for (const id of ['target', 'destination', 'sector', 'filter']) {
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

test('migrates v1-v3 simulation saves and rejects malformed or legacy action tapes', async ({ page }) => {
  await start(page, 1982);
  await page.keyboard.press('s');
  await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

  const baseState = createGame(42);
  step(baseState, { type: 'MOVE', dir: 'S' });
  step(baseState, { type: 'WAIT' });
  const v4Env = JSON.parse(serializeState(baseState));

  for (const version of [1, 2, 3] as const) {
    const legacy = structuredClone(v4Env);
    legacy.version = version;
    delete legacy.state.adversary;
    if (version < 3) delete legacy.state.social;
    if (version < 2) delete legacy.state.perception;

    await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), JSON.stringify(legacy));
    await page.locator('#menu').click();
    await expect(page.locator('#slot')).toContainText('Seed 42 / Turn 2');
    await expect(page.locator('#load')).toBeEnabled();
    await page.locator('#load').click();
    await expect(page.locator('#session')).toHaveText('Seed 42');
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
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), JSON.stringify(v4Env));
  await page.keyboard.press('Escape');
  await page.locator('#menu').click();
  await expect(page.locator('#load')).toBeEnabled();
  await page.evaluate(() => localStorage.setItem('rose.watch.v3', '{not-json'));
  await page.locator('#load').click();
  await expect(page.locator('#slot')).toContainText('Current watch preserved.');
  await expect(page.locator('#session')).toHaveText('Seed 42');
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

  await expect(page.locator('.views')).toHaveAttribute('role', 'group');
  for (const selector of ['nav button', '.views button', '#controls .row button', '#controls .row select', 'form button[type=submit]']) {
    const items = page.locator(selector);
    const count = await items.count();
    expect(count).toBeGreaterThan(0);
    for (let i = 0; i < count; i++) {
      const box = await items.nth(i).boundingBox();
      expect(box, `${selector}[${i}] boundingBox`).not.toBeNull();
      expect(box!.height, `${selector}[${i}] height`).toBeGreaterThanOrEqual(40);
    }
  }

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
