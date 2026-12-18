import { expect, test, type Page } from '@playwright/test';
import { createGame, getRoomCenter, serializeState } from '../../src/sim';

async function start(page: Page, seed: number) {
  await page.goto('/');
  await page.locator('#incident-options > summary').click();
  await page.locator('#seed').fill(String(seed));
  await page.getByRole('button', { name: /New game/i }).click();
}

test('seed 4 timeline filters Garry contradictions to T03 Radio Room with same-turn context, nested dossier focus/notes, and zero turn cost', async ({ page }) => {
  await start(page, 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('i');
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

  // Open via Timeline button, close with Escape, then reopen rapidly with T.
  await page.locator('#ledger').click();
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#timeline-turn')).toHaveText('Turn 03');
  await page.keyboard.press('Escape');
  await expect(page.locator('#timeline')).not.toBeVisible();
  await page.keyboard.press('t');
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#timeline-turn')).toHaveText('Turn 03');

  // Combined filter: Garry + Contradictions -> Radio Room at T03.
  await page.locator('#timeline-crew').selectOption('garry');
  await page.locator('#timeline-kind').selectOption('CONTRADICTION');
  await expect(page.locator('#timeline-count')).toHaveText('1 record');
  await expect(page.locator('.timeline-turn')).toHaveCount(1);
  await expect(page.locator('.timeline-turn h3')).toHaveText('T03');
  await expect(page.locator('#timeline-records')).toContainText('Contradiction');
  await expect(page.locator('#timeline-records')).toContainText('Garry claims Radio Room');

  // Same-turn context expands to show non-matching T03 transmissions.
  const details = page.locator('.timeline-turn details');
  const summary = details.locator('summary');
  await expect(summary).toContainText(/Other transmissions this turn \(\d+\)/);
  await expect(details).not.toHaveAttribute('open', '');
  await summary.click();
  await expect(details).toHaveAttribute('open', '');
  await expect(details.locator('.transmission').first()).toBeVisible();

  // Open nested crew dossier from the timeline: #trace stays hidden, notes & flag persist, focus returns on close.
  const garryLink = page.locator('.timeline-turn > div > .transmission button', { hasText: 'Garry' }).first();
  await garryLink.click();
  await expect(page.locator('#file')).toBeVisible();
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#identity')).toHaveText('Garry');
  await expect(page.locator('#trace')).toBeHidden();

  await page.locator('#notes').fill('Radio Room mismatch T03');
  await page.locator('#flag').check();
  await expect(page.locator('#crew-garry')).toHaveText('Garry*');

  await page.keyboard.press('Escape');
  await expect(page.locator('#file')).not.toBeVisible();
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(garryLink).toBeFocused();
  await expect(page.locator('#timeline-crew')).toHaveValue('garry');
  await expect(page.locator('#timeline-kind')).toHaveValue('CONTRADICTION');
  await expect(details).toHaveAttribute('open', '');

  // Reopen nested file to confirm private notes and follow-up flag remained intact.
  await garryLink.click();
  await expect(page.locator('#notes')).toHaveValue('Radio Room mismatch T03');
  await expect(page.locator('#flag')).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(garryLink).toBeFocused();

  // Reset filters restores all turns newest-first, focuses crew select, and spends zero turns.
  await page.locator('#timeline-reset').click();
  await expect(page.locator('#timeline-crew')).toHaveValue('');
  await expect(page.locator('#timeline-kind')).toHaveValue('');
  await expect(page.locator('#timeline-crew')).toBeFocused();
  const headings = await page.locator('.timeline-turn h3').allInnerTexts();
  expect(headings[0]).toBe('T03');
  expect(headings[headings.length - 1]).toBe('T00');

  await page.keyboard.press('Escape');
  await expect(page.locator('#timeline')).not.toBeVisible();
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');
});

test('crew trace, cross-filed contradictions, kind filters, public-only data, and L/U/select isolation', async ({ page }) => {
  await start(page, 1);
  for (let i = 0; i < 3; i++) await page.keyboard.press('.');
  await expect(page.locator('#turn')).toHaveText('Turn 03 / 120');

  // Unseen off-screen activity must never leak into the timeline.
  await page.keyboard.press('t');
  await page.locator('#timeline-crew').selectOption('norris');
  await expect(page.locator('#timeline-count')).toHaveText('0 records');
  await expect(page.locator('#timeline-records')).toContainText('No matching transmissions');
  const timelineText = await page.locator('#timeline').innerText();
  for (const secret of ['infected', 'isThing', 'testsSeen', 'weatherRngState']) {
    expect(timelineText).not.toContain(secret);
  }
  await page.keyboard.press('Escape');

  // Load deterministic state with cross-filed TESTIMONY contradiction, blood test entries, anonymous repair,
  // and restrained Garry so crew trace, kind filters, Select target, and L Release can all be verified.
  const state = createGame(1982);
  state.turn = 4;
  state.crew.garry.pos = { ...state.crew.macready.pos };
  state.social.restrained.garry = 3;
  state.forensics.contradictions.push({
    turn: 4,
    kind: 'TESTIMONY',
    aboutTurn: 2,
    crewIds: ['garry', 'blair'],
    message: 'Garry and Blair disagree about where they were together (turn 2).',
  });
  state.perception.log.push(
    { turn: 2, type: 'REPAIR', message: 'Power is restored.' },
    { turn: 3, type: 'BLOOD_TEST_START', subjectId: 'garry', message: 'MacReady draws blood from Garry.' },
    { turn: 3, type: 'BLOOD_TEST_RESULT', subjectId: 'garry', message: 'Garry blood test NEGATIVE.' },
    {
      turn: 4,
      type: 'CONTRADICTION',
      subjectId: 'garry',
      message: 'Garry and Blair disagree about where they were together (turn 2).',
    },
  );
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(state));
  await page.locator('#menu').click();
  await page.locator('#load').click();

  // Open Blair's dossier and click "View timeline" (#trace) to jump straight to Blair's filtered trace.
  await page.locator('#crew-blair').click();
  await expect(page.locator('#trace')).toBeVisible();
  await page.locator('#trace').click();
  await expect(page.locator('#file')).not.toBeVisible();
  await expect(page.locator('#timeline')).toBeVisible();
  await expect(page.locator('#timeline-crew')).toHaveValue('blair');
  await expect(page.locator('#timeline-count')).toHaveText('1 record');
  await expect(page.locator('#timeline-records')).toContainText('Garry and Blair disagree');
  await expect(page.locator('.transmission button')).toHaveText(['Blair', 'Garry']);

  // Blood tests filter matches Garry's sample + result, not Blair; Station filter keeps anonymous repair anonymous.
  await page.locator('#timeline-kind').selectOption('blood');
  await expect(page.locator('#timeline-count')).toHaveText('0 records');
  await page.locator('#timeline-crew').selectOption('garry');
  await expect(page.locator('#timeline-count')).toHaveText('2 records');
  await expect(page.locator('#timeline-records')).toContainText('Blood sample');
  await expect(page.locator('#timeline-records')).toContainText('Blood result');

  await page.locator('#timeline-crew').selectOption('');
  await page.locator('#timeline-kind').selectOption('Station');
  await expect(page.locator('#timeline-records')).toContainText('Power is restored.');
  await expect(page.locator('#timeline-records')).not.toContainText('Blood sample');
  await expect(page.locator('.timeline-turn .transmission button')).toHaveCount(0);

  // Selecting target from nested dossier closes both dialogs and focuses #target.
  await page.locator('#timeline-reset').click();
  await page.locator('.transmission button', { hasText: 'Garry' }).first().click();
  await expect(page.locator('#pick')).toHaveText('Select Garry');
  await page.locator('#pick').click();
  await expect(page.locator('#file')).not.toBeVisible();
  await expect(page.locator('#timeline')).not.toBeVisible();
  await expect(page.locator('#target')).toHaveValue('garry');
  await expect(page.locator('#target')).toBeFocused();

  // Focused selects keep T local until Escape; L Release remains unaffected.
  await page.keyboard.press('t');
  await expect(page.locator('#timeline')).not.toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('#target')).not.toBeFocused();
  await page.keyboard.press('l');
  await expect(page.locator('#turn')).toHaveText('Turn 05 / 120');
  await expect(page.locator('#log')).toContainText('cuts Garry loose');

  // U Refuel at Generator remains unaffected.
  const gen = createGame(1982);
  gen.turn = 6;
  gen.powerOn = false;
  gen.crew.macready.pos = getRoomCenter('generator');
  gen.station.fuel = 0;
  gen.station.carryingFuel = true;
  gen.perception.readings.fuel = { value: 0, turn: 6 };
  await page.evaluate((payload) => localStorage.setItem('rose.watch.v3', payload), serializeState(gen));
  await page.locator('#menu').click();
  await page.locator('#load').click();
  await page.keyboard.press('u');
  await expect(page.locator('#turn')).toHaveText('Turn 07 / 120');
  await expect(page.locator('#cargo')).toHaveText('Nothing');
  await expect(page.locator('#fuel')).toContainText('40 · T07');
});

test('timeline fits mobile portrait and landscape viewports with touch targets and zero overflow', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 812 });
  await start(page, 4);
  for (let i = 0; i < 3; i++) await page.keyboard.press('i');

  await page.locator('.views button[data-view="radio"]').click();
  const ledgerBox = await page.locator('#ledger').boundingBox();
  expect(ledgerBox).not.toBeNull();
  expect(ledgerBox!.height).toBeGreaterThanOrEqual(44);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.locator('#ledger').click();
  await expect(page.locator('#timeline')).toBeVisible();
  const portraitBox = await page.locator('#timeline').boundingBox();
  expect(portraitBox).not.toBeNull();
  expect(portraitBox!.width).toBeLessThanOrEqual(375);
  expect(portraitBox!.height).toBeLessThanOrEqual(812);

  for (const selector of ['#timeline-crew', '#timeline-kind', '#timeline-reset', '#timeline footer [data-close]']) {
    const box = await page.locator(selector).boundingBox();
    expect(box, `${selector} box`).not.toBeNull();
    expect(box!.height, `${selector} height`).toBeGreaterThanOrEqual(44);
  }

  await page.locator('#timeline-crew').selectOption('garry');
  await page.locator('#timeline-kind').selectOption('CONTRADICTION');
  const summaryBox = await page.locator('.timeline-turn summary').boundingBox();
  expect(summaryBox).not.toBeNull();
  expect(summaryBox!.height).toBeGreaterThanOrEqual(44);
  const recordsBox = await page.locator('#timeline-records').boundingBox();
  expect(recordsBox).not.toBeNull();
  expect(recordsBox!.height).toBeGreaterThanOrEqual(80);
  expect(
    await page.locator('#timeline-records').evaluate(el => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);

  await page.keyboard.press('Escape');
  await page.locator('.views button[data-view="crew"]').click();
  await page.locator('#crew-garry').click();
  const traceBox = await page.locator('#trace').boundingBox();
  expect(traceBox).not.toBeNull();
  expect(traceBox!.height).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');

  // Landscape phone (<=460px height, >=480px width) switches to two-column layout with visible records pane.
  await page.setViewportSize({ width: 667, height: 375 });
  await page.keyboard.press('t');
  await expect(page.locator('#timeline')).toBeVisible();
  const landscapeBox = await page.locator('#timeline').boundingBox();
  expect(landscapeBox).not.toBeNull();
  expect(landscapeBox!.width).toBeLessThanOrEqual(667);
  expect(landscapeBox!.height).toBeLessThanOrEqual(375);
  const landscapeRecords = await page.locator('#timeline-records').boundingBox();
  expect(landscapeRecords).not.toBeNull();
  expect(landscapeRecords!.height).toBeGreaterThanOrEqual(120);
  expect(landscapeRecords!.width).toBeGreaterThanOrEqual(200);
  expect(
    await page.locator('#timeline-records').evaluate(el => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(0);
});
