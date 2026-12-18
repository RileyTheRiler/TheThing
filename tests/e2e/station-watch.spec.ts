import { expect, test, type Page } from '@playwright/test';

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

test('v3 round trip preserves restraint, notes, target, log and release outcome', async ({ page }) => {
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
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('rose.watch.v3')!).version)).toBe(3);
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
