import { expect, test } from '@playwright/test';

const KEY = 'rose.tutorial.v1';

test.describe('guided tutorial — first visit', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('opens automatically and walks every part of the screen', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.goto('/');

    const tour = page.locator('#tutorial');
    await expect(tour).toBeVisible();
    await expect(page.locator('#tutorial-title')).toHaveText('Welcome to Outpost 31');
    await expect(page.locator('#tutorial-auto')).toBeChecked();
    await expect(page.locator('#tutorial-back')).toBeDisabled();
    const total = Number((await page.locator('#tutorial-step').textContent())!.split('/')[1]);
    expect(total).toBeGreaterThan(10);

    // Game keys are blocked while the tour is open.
    await page.keyboard.press('s');
    await expect(page.locator('#turn')).toHaveText('Turn 00 / 120');

    await page.locator('#tutorial-next').click();
    await expect(page.locator('#tutorial-title')).toHaveText('Orders');
    await expect(page.locator('#bulletin')).toHaveClass(/tutorial-target/);
    await expect(page.locator('#tutorial .spot')).toBeVisible();

    await page.keyboard.press('ArrowRight');
    await expect(page.locator('#tutorial-title')).toHaveText('Station map');
    await page.keyboard.press('ArrowLeft');
    await expect(page.locator('#tutorial-title')).toHaveText('Orders');

    for (let step = 2; step < total; step++) await page.locator('#tutorial-next').click();
    await expect(page.locator('#tutorial-step')).toHaveText(`${total} / ${total}`);
    await expect(page.locator('#tutorial-next')).toHaveText('Done');
    await page.locator('#tutorial-next').click();
    await expect(tour).toBeHidden();
    await expect(page.locator('.tutorial-target')).toHaveCount(0);

    // Leaving the tour with it switched on keeps it on for the next visit.
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBeNull();
    await page.reload();
    await expect(tour).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('can be switched off from the tour and back on from Station', async ({ page }) => {
    await page.goto('/');
    await page.locator('#tutorial-auto').uncheck();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutorial')).toBeHidden();
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('off');

    await page.reload();
    await expect(page.locator('#tutorial')).toBeHidden();
    await page.keyboard.press('s');
    await expect(page.locator('#turn')).toHaveText('Turn 01 / 120');

    await page.locator('#menu').click();
    await expect(page.locator('#tutorial-pref')).not.toBeChecked();
    await page.locator('#tutorial-pref').check();
    expect(await page.evaluate(k => localStorage.getItem(k), KEY)).toBe('on');
    await page.locator('#tutorial-replay').click();
    await expect(page.locator('#station-menu')).toBeHidden();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).toBeChecked();
    await page.locator('#tutorial-skip').click();

    await page.reload();
    await expect(page.locator('#tutorial')).toBeVisible();
  });
});

test.describe('guided tutorial — switched off', () => {
  test('stays closed but can be replayed from the header', async ({ page }) => {
    await page.goto('/');
    await expect(page.locator('#tutorial')).toBeHidden();
    await page.locator('#tutorial-open').click();
    await expect(page.locator('#tutorial')).toBeVisible();
    await expect(page.locator('#tutorial-auto')).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.locator('#tutorial')).toBeHidden();
  });

  test('highlights panels on a phone layout', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 740 });
    await page.goto('/');
    await page.locator('#tutorial-open').click();
    const title = page.locator('#tutorial-title');
    while ((await title.textContent()) !== 'Crew manifest') await page.locator('#tutorial-next').click();
    await expect(page.locator('.roster')).toBeVisible();
    await expect(page.locator('#tutorial .spot')).toBeVisible();
    while ((await title.textContent()) !== 'Event log and timeline') await page.locator('#tutorial-next').click();
    await expect(page.locator('.radio')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('button[data-view="map"]')).toHaveAttribute('aria-pressed', 'true');
  });
});
